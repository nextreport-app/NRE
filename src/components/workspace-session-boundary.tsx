"use client";

import { useSession } from "next-auth/react";
import type { ReactNode } from "react";

// The layout authenticated the initial server render. Auth.js can then announce a
// sign-out or a different viewer from another tab without refreshing that layout.
export function WorkspaceSessionBoundary({
  viewerId,
  children,
}: {
  viewerId: string;
  children: ReactNode;
}) {
  const { data, status } = useSession();
  if (status === "loading") return children;
  if (status === "authenticated" && data.user?.id === viewerId) return children;

  // Remove the old workspace, including open dialogs. Start from a neutral route
  // with a full request so the previous viewer's cached routes cannot reappear.
  return (
    <main className="mx-auto max-w-lg px-6 py-16">
      <h1 className="text-2xl font-bold">Workspace hidden</h1>
      <p className="my-4" role="status">
        Your sign-in changed or could not be verified. Reopen My Clients to continue.
      </p>
      <button
        type="button"
        className="min-h-11 rounded-lg bg-blue-700 px-5 py-2 text-[#fff]"
        onClick={() => window.location.replace("/clients")}
      >
        Reopen My Clients
      </button>
    </main>
  );
}
