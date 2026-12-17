import { PerformanceScrollReset } from "@/components/performance-scroll-reset";
export default function PerformanceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <PerformanceScrollReset />
      {children}
    </>
  );
}
