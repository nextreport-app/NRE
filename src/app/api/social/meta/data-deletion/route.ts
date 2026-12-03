import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { socialSignedUser, socialDeletionReceipt } from "@/lib/social/oauth";
import { socialApp } from "@/lib/social/graph";
export async function POST(req: Request) {
  const type = req.headers.get("content-type") ?? "",
    body = type.includes("application/json")
      ? await req.json().catch(() => null)
      : await req.formData().catch(() => null),
    signed =
      body instanceof FormData
        ? body.get("signed_request")
        : body?.signed_request,
    userId = socialSignedUser(signed);
  if (!userId)
    return NextResponse.json(
      { error: "Invalid signed request" },
      { status: 400 },
    );
  await prisma.socialConnection.deleteMany({
    where: { externalUserId: userId },
  });
  const code = createHmac("sha256", socialApp().secret)
      .update(`social-deletion:${userId}`)
      .digest("hex")
      .slice(0, 32),
    base = process.env.NEXTAUTH_URL ?? new URL(req.url).origin;
  return NextResponse.json({
    url: new URL(
      `/data-deletion?receipt=${encodeURIComponent(socialDeletionReceipt(code))}`,
      base,
    ).toString(),
    confirmation_code: code,
  });
}
