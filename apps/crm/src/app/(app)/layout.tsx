import { requireActiveDealer } from "@eltanque/auth";
import { Header } from "@/components/header";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireActiveDealer();

  return (
    <div className="flex min-h-screen flex-col">
      <Header dealerName={session.dealer?.name} userName={session.user.full_name} role={session.profile.role} />
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}
