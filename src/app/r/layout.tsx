import type { ReactNode } from "react";

// The authenticated dashboard already supplies this landmark for embedded previews.
export default function SharedReportLayout({ children }: { children: ReactNode }) {
  return <main>{children}</main>;
}
