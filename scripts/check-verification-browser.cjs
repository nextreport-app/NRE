// Exercise the actual verification page with synthetic replies. No live account or delivery.
// Supply Playwright via NODE_PATH if installed separately. Set CHROMIUM_EXECUTABLE_PATH if needed.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { build } = require("esbuild");

async function check() {
  const bundle = await build({
    stdin: {
      loader: "tsx", resolveDir: process.cwd(),
      contents: `import { createRoot } from "react-dom/client";
        import Verification from "./src/app/verify-email/page";
        createRoot(document.getElementById("root")).render(<Verification />);`,
    },
    bundle: true, write: false, jsx: "automatic", platform: "browser",
    plugins: [{
      name: "test-routing",
      setup(b) {
        const mocks = {
          "next/navigation": "export const useSearchParams = () => new URLSearchParams(location.search)",
          "next/link": "export default function Link({href,children}){return <a href={href}>{children}</a>}",
          "next-auth/react": "export function signOut(){throw Error('Unexpected sign out')}",
          "@/components/brand-wordmark": "export const BrandWordmark=()=>null",
        };
        b.onResolve({ filter: /^(next\/|next-auth\/|@\/components\/brand-wordmark)/ }, ({ path }) =>
          Object.hasOwn(mocks, path) ? { path, namespace: "test" } : undefined);
        b.onLoad({ filter: /.*/, namespace: "test" }, ({ path }) => ({
          contents: mocks[path], loader: "tsx", resolveDir: process.cwd(),
        }));
      },
    }],
  });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    for (const mode of ["invalid", "missing", "retry", "throttled", "different", "matching", "signed-out"]) {
      const recovers = mode === "retry" || mode === "throttled";
      const page = await browser.newPage();
      page.setDefaultTimeout(4000);
      let attempts = 0;
      const unexpected = [];
      await page.route("**/*", route => {
        const req = route.request();
        const url = new URL(req.url());
        if (url.origin === "https://verification.test") {
          if (url.pathname === "/" && req.method() === "GET") {
            return route.fulfill({ contentType: "text/html", body: '<div id="root"></div>' });
          }
          if (url.pathname === "/api/auth/verify-email" && req.method() === "POST") {
            attempts++;
            if (mode === "invalid") return route.fulfill({ status: 400, json: { error: "Invalid link" } });
            if (mode === "retry" && attempts === 1) return route.abort();
            if (mode === "throttled" && attempts === 1) {
              return route.fulfill({ status: 429, json: { error: "Try again later" } });
            }
            return route.fulfill({ json: { ok: true, session: recovers ? "matching" : mode } });
          }
        }
        unexpected.push(req.method());
        return route.abort();
      });
      await page.goto("https://verification.test/" + (mode === "missing" ? "" : "?token=fixture"));
      await page.addScriptTag({ content: bundle.outputFiles[0].text });
      const verify = page.getByRole("button", { name: "Verify email", exact: true });
      await page.locator("main").waitFor();
      assert.equal(attempts, 0);
      if (mode !== "missing") await verify.click();
      if (mode === "invalid" || mode === "missing") {
        await page.getByText(/already verified/i).waitFor();
        assert.equal(await verify.count(), 0);
        assert.equal(await page.locator('main a[href="/login?from=verification"]').count(), 1);
      } else {
        if (recovers) {
          await page.getByText(mode === "retry" ? /could not reach/i : /try again later/i).waitFor();
          assert.equal(attempts, 1);
          await verify.click();
        }
        await page.getByRole("heading", { name: "Email verified" }).waitFor();
        assert.equal(await page.getByText(/signed in to a different account/i).count(), Number(mode === "different"));
        assert.equal(await page.getByRole("button", { name: /sign out/i }).count(), Number(mode === "different"));
      }
      assert.equal(await page.locator('main a[href="/clients"]').count(), Number(mode === "matching" || recovers));
      assert.equal(attempts, mode === "missing" ? 0 : recovers ? 2 : 1);
      assert.deepEqual(unexpected, []);
      console.log("PASS", mode);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

check().catch(error => { console.error(error); process.exitCode = 1; });
