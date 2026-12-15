import { readFileSync } from "node:fs";
import { join } from "node:path";

const FULL_REVISION = /^[a-f0-9]{40}$/;

/** Identify the configured platform revision or the actual pinned Hostinger
 * checkout, never remote main or browser-supplied headers. */
export function currentDeployment(): { revision: string | null; production: boolean } {
  const configured = process.env.NEXTREPORT_DEPLOYMENT_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA;
  let revision: string | null = null;
  if (configured !== undefined) {
    revision = FULL_REVISION.test(configured) ? configured : null;
  } else {
    const cwd = process.cwd();
    const release = cwd.match(/^\/opt\/nextreport\/releases\/([a-f0-9]{40})$/)?.[1];
    if (release) {
      try {
        const head = readFileSync(join(cwd, ".git/HEAD"), "utf8").trim();
        if (head === release) revision = head;
      } catch { /* No verified revision: keep recovery checks fail-closed. */ }
    }
  }
  const production = !!revision && (process.env.VERCEL_ENV !== undefined
    ? process.env.VERCEL_ENV === "production"
    : process.env.NODE_ENV === "production");
  return { revision, production };
}
