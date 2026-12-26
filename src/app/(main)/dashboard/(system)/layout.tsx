import { AdminSidebar } from "@/components/layout/admin-sidebar";

export default function SystemLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-col md:flex-row">
      <AdminSidebar />
      <div className="min-h-0 min-w-0 flex-1">{children}</div>
    </div>
  );
}
