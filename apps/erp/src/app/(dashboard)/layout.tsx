import { redirect } from "next/navigation";
import { dealerSetupRedirect, requireActiveDealer } from "@autiva/auth";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { canReceiveNotifications } from "@/lib/compliance-officer-data";
import { DashboardShell } from "@/components/dashboard-shell";
import { ThemeProvider } from "@/components/theme-provider";
import { getPermissionList } from "@/lib/user-permissions";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireActiveDealer();
  const setupPath = dealerSetupRedirect(session.profile.role, session.dealer);
  if (setupPath) redirect(setupPath);

  // La campana es del dueño y del oficial de cumplimiento designado.
  const showNotifications = session.dealer
    ? await canReceiveNotifications(createSupabaseAdminClient(), session.dealer.id, session.profile.id, session.profile.role)
    : false;
  const customColor = session.dealer?.theme_color || "#0ea5e9";
  const permissions = await getPermissionList();

  return (
    <ThemeProvider initialCustomColor={customColor}>
      <DashboardShell
        plan={session.dealer?.plan}
        role={session.profile.role}
        showNotifications={showNotifications}
        permissions={permissions}
        logoUrl={session.dealer?.logo_url}
        dealerName={session.dealer?.name}
        userName={session.user.full_name}
        userEmail={session.user.email}
        avatarUrl={session.profile.avatar_url}
      >
        {children}
      </DashboardShell>
    </ThemeProvider>
  );
}
