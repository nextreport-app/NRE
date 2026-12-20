import { readFileSync } from "node:fs";
import { join } from "node:path";

const FULL_REVISION = /^[a-f0-9]{40}$/;

/** A detached, pinned Hostinger checkout takes precedence over legacy platform variables. */
function hostingerRevision(): { pinned: boolean; revision: string | null } {
  const cwd = process.cwd();
  const release = cwd.match(/^\/opt\/nextreport\/releases\/([a-f0-9]{40})$/)?.[1];
  if (!release) return { pinned: false, revision: null };
  try {
    const head = readFileSync(join(cwd, ".git/HEAD"), "utf8").trim();
    const configured = process.env.NEXTREPORT_DEPLOYMENT_SHA;
    return { pinned: true, revision: head === release && (configured === undefined || configured === release) ? release : null };
  } catch {
    return { pinned: true, revision: null };
  }
}

export function isPreviewDeployment(): boolean {
  return !hostingerRevision().pinned && process.env.VERCEL_ENV === "preview";
}

/** Never infer deployed identity from remote main or browser-supplied headers. */
export function currentDeployment(): { revision: string | null; production: boolean } {
  const local = hostingerRevision();
  if (local.pinned) return { revision: local.revision, production: !!local.revision && process.env.NODE_ENV === "production" };
  const configured = process.env.NEXTREPORT_DEPLOYMENT_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA;
  const revision = configured && FULL_REVISION.test(configured) ? configured : null;
  const production = !!revision && (process.env.VERCEL_ENV !== undefined
    ? process.env.VERCEL_ENV === "production"
    : process.env.NODE_ENV === "production");
  return { revision, production };
}
