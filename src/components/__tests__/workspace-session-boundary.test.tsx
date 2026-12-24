import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { WorkspaceSessionBoundary } from "../workspace-session-boundary";

const session = vi.hoisted(() => vi.fn());
vi.mock("next-auth/react", () => ({ useSession: session }));

function render(state: unknown) {
  session.mockReturnValue(state);
  return renderToStaticMarkup(
    <WorkspaceSessionBoundary viewerId="owner">
      <main>Private client list</main>
    </WorkspaceSessionBoundary>,
  );
}

it("retains the server-authenticated page on initial load and for its owner", () => {
  expect(render({ status: "loading", data: null })).toContain("Private client list");
  expect(render({ status: "authenticated", data: { user: { id: "owner" } } }))
    .toContain("Private client list");
});

it.each([
  { status: "unauthenticated", data: null },
  { status: "authenticated", data: { user: { id: "another" } } },
  { status: "authenticated", data: { user: {} } },
])("removes the old workspace when the session changes to %j", state => {
  const html = render(state);
  expect(html).not.toContain("Private client list");
  expect(html).toContain("Reopen My Clients");
  expect(html).toMatch(/<button[^>]*bg-blue-700[^>]*text-\[#fff\][^>]*>Reopen My Clients/);
  expect(html.match(/<main\b/g)).toHaveLength(1);
});
