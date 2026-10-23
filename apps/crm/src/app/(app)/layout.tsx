import { dealerSetupRedirect, requireActiveDealer } from "@autiva/auth";
import { redirect } from "next/navigation";
import { Header } from "@/components/header";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireActiveDealer();
  const setupPath = dealerSetupRedirect(session.profile.role, session.dealer);
  if (setupPath) redirect(`${process.env.NEXT_PUBLIC_ERP_URL ?? "http://localhost:3002"}${setupPath}`);
  if (session.dealer?.plan !== "pro") redirect(process.env.NEXT_PUBLIC_ERP_URL ?? "/");
  
  const CRM_ROLES = ["owner", "admin", "manager", "sales"];
  if (!CRM_ROLES.includes(session.profile.role as string)) {
    redirect(process.env.NEXT_PUBLIC_ERP_URL ?? "/");
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        dealerName={session.dealer?.name}
        userName={session.user.full_name}
        userEmail={session.user.email}
        role={session.profile.role}
        avatarUrl={session.profile.avatar_url}
      />
      <main className="flex-1 p-6">{children}</main>
    </div>
  );
}
