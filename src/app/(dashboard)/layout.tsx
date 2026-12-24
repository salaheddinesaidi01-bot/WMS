import { requireSession } from "@/lib/auth";
import { getCodShellData } from "@/lib/queries/cod-shell";
import { Sidebar } from "@/components/layout/sidebar";
import { ErpToaster } from "@/components/ui/erp-toast";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireSession();
  const shell = await getCodShellData(session.sub, session.workspaceId);

  return (
    <div className="min-h-screen bg-background">
      <Sidebar shell={shell} userName={session.name} userRole={session.role} />
      <main className="min-h-screen lg:pl-64">
        <div className="min-h-screen">{children}</div>
      </main>
      <ErpToaster />
    </div>
  );
}
