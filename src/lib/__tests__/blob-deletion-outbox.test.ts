import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/prisma",()=>({prisma:{report:{findMany:vi.fn().mockResolvedValue([])},reportArchive:{findMany:vi.fn().mockResolvedValue([])},blobDeletion:{findMany:vi.fn(),deleteMany:vi.fn()}}}));
vi.mock("@vercel/blob",()=>({del:vi.fn()}));
import { prisma } from "../prisma";
import { del } from "@vercel/blob";
import { drainBlobDeletionQueue } from "../blob-deletion-outbox";
describe("durable storage deletion",()=>{
  beforeEach(()=>{vi.clearAllMocks();vi.mocked(prisma.blobDeletion.findMany).mockResolvedValue([{url:"https://private.example/report.pptx",createdAt:new Date()}]);});
  it("retains cleanup intent if storage deletion fails",async()=>{vi.mocked(del).mockRejectedValueOnce(new Error("Synthetic storage outage"));expect(await drainBlobDeletionQueue()).toBe(0);expect(prisma.blobDeletion.deleteMany).not.toHaveBeenCalled();});
  it("does not remove a file that still belongs to a live report",async()=>{vi.mocked(prisma.report.findMany).mockResolvedValueOnce([{filePath:"https://private.example/report.pptx",pdfPath:null}] as never);expect(await drainBlobDeletionQueue()).toBe(0);expect(del).not.toHaveBeenCalled();});
  it("holds source files while a report copy is still being preserved",async()=>{vi.mocked(prisma.reportArchive.findMany).mockResolvedValueOnce([{sourceFilePath:"https://private.example/report.pptx"}] as never);expect(await drainBlobDeletionQueue()).toBe(0);expect(del).not.toHaveBeenCalled();expect(prisma.blobDeletion.deleteMany).not.toHaveBeenCalled();});
  it("removes intent only after successful storage deletion",async()=>{vi.mocked(del).mockResolvedValueOnce(undefined);expect(await drainBlobDeletionQueue()).toBe(1);expect(prisma.blobDeletion.deleteMany).toHaveBeenCalledOnce();});
});
