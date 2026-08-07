import { requireActiveDealer } from "@autiva/auth";
import { Header } from "@/components/header";
import { Sidebar } from "@/components/sidebar";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireActiveDealer();

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar plan={session.dealer?.plan} role={session.profile.role} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header dealerName={session.dealer?.name} userName={session.user.full_name} role={session.profile.role} />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
    </div>
  );
}
