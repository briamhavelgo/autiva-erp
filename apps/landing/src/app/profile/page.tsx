import { redirect } from "next/navigation";
import Link from "next/link";
import {
  Car,
  ArrowLeft,
  LayoutDashboard,
  Target,
  Gauge
} from "lucide-react";
import { Button } from "@autiva/ui/components";
import { getLandingUserSession } from "@/lib/session";
import { UserMenu } from "@/components/user-menu";
import { ProfileTabsClient } from "./profile-tabs-client";

export const metadata = {
  title: "Mi Perfil | Autiva",
  description: "Administra tus datos personales, seguridad, contraseña y preferencias de cuenta en Autiva SaaS."
};

export default async function ProfilePage() {
  const session = await getLandingUserSession();

  if (!session) {
    redirect("/login");
  }

  const erpUrl = process.env.NEXT_PUBLIC_ERP_URL ?? "http://localhost:3002";
  const crmUrl = process.env.NEXT_PUBLIC_CRM_URL ?? "http://localhost:3001";

  // Determine back button destination
  let backDestination = {
    label: "Volver al Inicio",
    href: "/",
    icon: ArrowLeft
  };

  const CRM_ROLES = ["owner", "admin", "manager", "sales"];
  const isCrmEligible =
    session.dealer?.plan === "pro" && CRM_ROLES.includes(session.profile?.role ?? "");

  if (session.isSuperadmin) {
    backDestination = {
      label: "Volver al Panel Admin",
      href: "/admin",
      icon: LayoutDashboard
    };
  } else if (isCrmEligible) {
    backDestination = {
      label: "Volver al ERP",
      href: erpUrl,
      icon: Gauge
    };
  } else if (session.dealer) {
    backDestination = {
      label: "Volver al ERP",
      href: erpUrl,
      icon: Gauge
    };
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Dedicated Global Profile Header */}
      <header className="sticky top-0 z-40 border-b bg-card/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3 sm:gap-4">
            <Link href="/" className="flex items-center gap-2" aria-label="Autiva">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-brand-foreground shadow-xs">
                <Car className="h-5 w-5" />
              </div>
              <span className="font-display text-lg tracking-wide uppercase">Autiva</span>
            </Link>

            <div className="h-4 w-px bg-border" />

            <Button asChild variant="ghost" size="sm" className="gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground">
              <a href={backDestination.href}>
                <backDestination.icon className="h-4 w-4" />
                <span className="hidden sm:inline">{backDestination.label}</span>
                <span className="sm:hidden">Volver</span>
              </a>
            </Button>

            {isCrmEligible ? (
              <Button asChild variant="ghost" size="sm" className="hidden gap-1.5 text-xs text-muted-foreground hover:text-foreground md:inline-flex">
                <a href={crmUrl}>
                  <Target className="h-3.5 w-3.5" />
                  Ir al CRM
                </a>
              </Button>
            ) : null}
          </div>

          <div className="flex items-center gap-3">
            <UserMenu
              userName={session.profile?.full_name || "Usuario"}
              userEmail={session.user.email}
              role={session.profile?.role}
              dealerName={session.dealer?.name}
              avatarUrl={session.profile?.avatar_url}
              isSuperAdmin={session.isSuperadmin}
            />
          </div>
        </div>
      </header>

      {/* Main Profile Content */}
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <ProfileTabsClient
          user={{
            id: session.user.id,
            email: session.user.email ?? null,
            created_at: session.user.created_at
          }}
          profile={session.profile}
          dealer={session.dealer}
          branch={session.branch}
          isSuperAdmin={session.isSuperadmin}
        />
      </main>
    </div>
  );
}
