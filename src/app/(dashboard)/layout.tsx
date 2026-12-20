import { requireSession } from "@/lib/auth";
import { getLocalNetworkInfo } from "@/lib/network";
import { getShellData } from "@/lib/queries/shell";
import { Sidebar } from "@/components/layout/sidebar";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [session, shellData] = await Promise.all([
    requireSession(),
    getShellData(),
  ]);
  const networkInfo = getLocalNetworkInfo();

  return (
    <div className="min-h-screen bg-background">
      <Sidebar
        companyName={shellData.companyName}
        username={session.username}
        lowStockCount={shellData.lowStockCount}
        networkInfo={networkInfo}
      />
      <main className="min-h-screen lg:pl-64">
        <div className="min-h-screen">{children}</div>
      </main>
    </div>
  );
}
