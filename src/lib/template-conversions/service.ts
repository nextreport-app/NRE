import { randomUUID } from "node:crypto";
import JSZip from "jszip";
import { put } from "@vercel/blob";
import { prisma } from "../prisma";
import { ServiceError } from "../service-error";
import { getSubscriptionStatus, isAdminEmail } from "../subscription";
import { assertWorkbookUploadBudget } from "../nre/workbook-upload-budget";
import { uploadAgencyTemplate } from "../agency-templates/upload";
import { removeAgencyTemplate } from "../agency-templates/service";
import { queueBlobDeletions } from "../blob-deletion-outbox";
import { queueTemplateSubmission } from "./notifications";
import { CONVERSION_CHECKS } from "./policy";
export const SOURCE_LIMIT = 4 * 1024 * 1024;
export function requireTemplateReviewer(email: string | null | undefined) {
  if (!email || !isAdminEmail(email)) throw new ServiceError("Not found", 404);
}
export async function validateConversionSource(bytes: Buffer) {
  if (!bytes.length || bytes.length > SOURCE_LIMIT)
    throw new ServiceError("Upload a PowerPoint under 4 MB.", 413);
  try {
    assertWorkbookUploadBudget(bytes);
  } catch (error) {
    throw new ServiceError(
      "This PowerPoint package is malformed or expands beyond the upload limit. Use a smaller deck.",
      error instanceof ServiceError ? error.status : 400,
    );
  }
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  } catch {
    throw new ServiceError("Upload a valid .pptx file.", 400);
  }
  const paths = Object.keys(zip.files);
  if (
    !zip.file("ppt/presentation.xml") ||
    !paths.some((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
  )
    throw new ServiceError("This is not a PowerPoint presentation.", 400);
  if (
    paths.some(
      (p) =>
        p.includes("..") ||
        p.startsWith("/") ||
        /vba|activeX|oleObject/i.test(p) ||
        (p.startsWith("ppt/embeddings/") &&
          !zip.files[p].dir &&
          !p.toLowerCase().endsWith(".xlsx")),
    ) ||
    Object.values(zip.files).some(
      (e) =>
        "unsafeOriginalName" in e &&
        String(e.unsafeOriginalName).includes(".."),
    )
  )
    throw new ServiceError(
      "Remove macros or embedded files before uploading.",
      400,
    );
  for (const path of paths.filter(
    (p) => p.startsWith("ppt/embeddings/") && p.toLowerCase().endsWith(".xlsx"),
  )) {
    const embedded = await zip.file(path)!.async("nodebuffer");
    assertWorkbookUploadBudget(embedded);
    const workbook = await JSZip.loadAsync(embedded, { checkCRC32: true });
    if (
      Object.keys(workbook.files).some((p) =>
        /vba|activeX|oleObject|embeddings/i.test(p),
      )
    )
      throw new ServiceError(
        "Remove active content from embedded chart workbooks.",
        400,
      );
  }
}
export async function submitTemplateConversion(
  userId: string,
  input: {
    name: string;
    clientId: string | null;
    requirements: string;
    fileName: string;
    bytes: Buffer;
  },
) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!user.emailVerified || getSubscriptionStatus(user).isBlocked)
    throw new ServiceError("An active, verified account is required.", 403);
  const client = input.clientId
    ? await prisma.client.findFirst({
        where: { id: input.clientId, userId },
        select: { id: true, accountName: true },
      })
    : null;
  if (input.clientId && !client) throw new ServiceError("Not found", 404);
  await validateConversionSource(input.bytes);
  const id = randomUUID(),
    path = `template-conversions/${userId}/${id}/source.pptx`;
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(734014)`;
    if (
      (await tx.templateConversionRequest.count({ where: { userId } })) >= 200
    )
      throw new ServiceError(
        "Contact support before submitting more template versions.",
        409,
      );
    await tx.templateConversionRequest.create({
      data: {
        id,
        userId,
        clientId: input.clientId,
        name: input.name,
        requirements: input.requirements,
        originalFileName: input.fileName,
        sourcePath: path,
        status: "UPLOADING",
      },
    });
  });
  try {
    const file = await put(path, input.bytes, {
      access: "private",
      addRandomSuffix: false,
      contentType:
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    });
    await prisma.$transaction(async (tx) => {
      await tx.templateConversionRequest.update({
        where: { id },
        data: { sourcePath: file.url, status: "SUBMITTED" },
      });
      await queueTemplateSubmission(tx, {
        id,
        userId,
        email: user.email,
        name: input.name,
        requirements: input.requirements,
        clientId: input.clientId,
        clientName: client?.accountName,
      });
    });
    return id;
  } catch (error) {
    await prisma.$transaction(async (tx) => {
      await tx.templateConversionRequest.deleteMany({
        where: { id, userId, status: "UPLOADING" },
      });
      await queueBlobDeletions(tx, [path]);
    });
    throw error;
  }
}
export async function stageConvertedTemplate(
  id: string,
  email: string,
  input: {
    name: string;
    variant: "DARK" | "LIGHT";
    bytes: Buffer;
    expectedVersion: string;
  },
) {
  requireTemplateReviewer(email);
  const request = await prisma.templateConversionRequest.findUnique({
    where: { id },
  });
  if (
    !request ||
    !["IN_PROGRESS", "READY_FOR_REVIEW"].includes(request.status) ||
    request.updatedAt.toISOString() !== input.expectedVersion
  )
    throw new ServiceError(
      "Reload this request before uploading a conversion.",
      409,
    );
  const assetId = await uploadAgencyTemplate(
    request.userId,
    input.name,
    input.variant,
    input.bytes,
    { staffReview: true },
  );
  try {
    const saved = await prisma.templateConversionRequest.updateMany({
      where: { id, updatedAt: request.updatedAt, status: request.status },
      data: {
        mappedTemplateId: assetId,
        status: "READY_FOR_REVIEW",
        reviewNotes: "",
        approvedBy: null,
      },
    });
    if (!saved.count)
      throw new ServiceError(
        "This request changed. Reload and try again.",
        409,
      );
  } catch (error) {
    await removeAgencyTemplate(assetId, request.userId);
    throw error;
  }
  if (request.mappedTemplateId) {
    try {
      await removeAgencyTemplate(request.mappedTemplateId, request.userId);
    } catch (error) {
      console.error(
        "[template-conversions] previous staged asset cleanup failed",
        error,
      );
    }
  }
  return assetId;
}
export async function publishConvertedTemplate(
  id: string,
  email: string,
  input: {
    expectedVersion: string;
    reviewNotes: string;
    checks: Record<string, boolean>;
  },
) {
  requireTemplateReviewer(email);
  if (
    !CONVERSION_CHECKS.every((key) => input.checks[key] === true) ||
    input.reviewNotes.trim().length < 20
  )
    throw new ServiceError(
      "Complete every quality check and record the sample reports reviewed.",
      400,
    );
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(734013)`;
    const request = await tx.templateConversionRequest.findUnique({
      where: { id },
    });
    if (
      !request ||
      request.status !== "READY_FOR_REVIEW" ||
      !request.mappedTemplateId ||
      request.updatedAt.toISOString() !== input.expectedVersion
    )
      throw new ServiceError(
        "Reload and review the latest converted template.",
        409,
      );
    const asset = await tx.agencyTemplate.updateMany({
      where: {
        id: request.mappedTemplateId,
        userId: request.userId,
        status: "STAFF_REVIEW",
        archivedAt: null,
      },
      data: { status: "READY", approvedAt: new Date() },
    });
    if (!asset.count)
      throw new ServiceError("The converted template is unavailable.", 409);
    const saved = await tx.templateConversionRequest.updateMany({
      where: { id, updatedAt: request.updatedAt, status: "READY_FOR_REVIEW" },
      data: {
        status: "APPROVED",
        approvedBy: email,
        reviewNotes: JSON.stringify({
          notes: input.reviewNotes,
          checks: input.checks,
        }),
        customerMessage:
          "Your converted template is ready. Preview it, then select it in Review & generate when creating a report.",
      },
    });
    if (!saved.count)
      throw new ServiceError("This request changed. Reload it.", 409);
    return request.userId;
  });
}
