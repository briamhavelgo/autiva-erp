import { requireActiveDealer } from "@autiva/auth";
import { Header } from "@/components/header";
import { Sidebar } from "@/components/sidebar";
import { ThemeProvider, type ColorTheme } from "@/components/theme-provider";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await requireActiveDealer();

  const colorTheme = (session.dealer?.theme_color as ColorTheme) || "sky";
  const logoUrl = session.dealer?.logo_url;

  return (
    <ThemeProvider initialColorTheme={colorTheme}>
      <div className="flex h-screen overflow-hidden">
        <Sidebar plan={session.dealer?.plan} role={session.profile.role} logoUrl={logoUrl} />
        <div className="flex min-w-0 flex-1 flex-col">
          <Header
            dealerName={session.dealer?.name}
            userName={session.user.full_name}
            role={session.profile.role}
            logoUrl={logoUrl}
          />
          <main className="flex-1 overflow-y-auto p-6">{children}</main>
        </div>
      </div>
    </ThemeProvider>
  );
}
