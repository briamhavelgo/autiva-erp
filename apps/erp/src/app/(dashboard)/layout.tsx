import { requireActiveDealer } from "@autiva/auth";
import { DashboardShell } from "@/components/dashboard-shell";
import { OfflineSnapshotAuto } from "@/components/offline-snapshot-auto";
import { ThemeProvider } from "@/components/theme-provider";
import { canViewModule } from "@/lib/permissions";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireActiveDealer();

  const customColor = session.dealer?.theme_color || "#0ea5e9";
  const canCacheOffline = canViewModule(session.profile.role, "inventory");

  return (
    <ThemeProvider initialCustomColor={customColor}>
      <DashboardShell
        plan={session.dealer?.plan}
        dealerId={session.dealer?.id}
        role={session.profile.role}
        logoUrl={session.dealer?.logo_url}
        dealerName={session.dealer?.name}
        userName={session.user.full_name}
        userEmail={session.user.email}
        avatarUrl={session.profile.avatar_url}
      >
        {canCacheOffline ? <OfflineSnapshotAuto /> : null}
        {children}
      </DashboardShell>
    </ThemeProvider>
  );
}
