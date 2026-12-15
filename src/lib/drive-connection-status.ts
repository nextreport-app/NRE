/** Safe UI metadata; provider tokens must never be returned to the browser. */
export interface DriveConnectionStatus {
  connected: boolean;
  source: "shared" | "client";
  email: string | null;
  sharedAvailable: boolean;
  sharedEmail: string | null;
}
type DriveGrant = { googleRefreshToken?: string | null; googleConnectedEmail?: string | null };
export function driveConnectionStatus(shared: DriveGrant, effective: DriveGrant, scoped: boolean): DriveConnectionStatus {
  return {
    connected: !!effective.googleRefreshToken,
    source: scoped ? "client" : "shared",
    email: effective.googleConnectedEmail ?? null,
    sharedAvailable: !!shared.googleRefreshToken,
    sharedEmail: shared.googleConnectedEmail ?? null,
  };
}
