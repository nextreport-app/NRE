import { AdminSectionNav } from "@/components/admin-section-nav";
export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <AdminSectionNav />
      {children}
    </>
  );
}
