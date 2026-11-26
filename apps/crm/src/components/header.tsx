"use client";

import Link from "next/link";
import { CalendarDays, CalendarRange, Car, ClipboardList, Gauge, LayoutDashboard, Settings2, Target } from "lucide-react";
import { Button } from "@autiva/ui/components";
import { NotificationBell } from "@/components/notification-bell";
import { UserMenu } from "@/components/user-menu";

interface HeaderProps {
  dealerName?: string;
  userName: string;
  userEmail?: string | null;
  role: string;
  avatarUrl?: string | null;
}

export function Header({ dealerName, userName, userEmail, role, avatarUrl }: HeaderProps) {
  return (
    <header className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b bg-card px-2 sm:px-4">
      <div className="hidden min-w-0 sm:block">
        <p className="text-sm font-semibold">{dealerName ?? "Sin concesionario"}</p>
        <p className="text-xs text-muted-foreground capitalize">{role}</p>
      </div>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1 sm:flex-initial sm:gap-3">
        <nav aria-label="Navegación comercial" className="mr-1 flex min-w-0 items-center gap-0.5 overflow-x-auto sm:flex-initial sm:gap-1">
          <Button asChild variant="ghost" size="sm" className="min-h-11 min-w-11 shrink-0 px-2 sm:min-h-9 sm:min-w-0">
            <Link href="/" aria-label="Resumen comercial"><LayoutDashboard className="h-4 w-4" /><span className="hidden sm:inline">Resumen</span></Link>
          </Button>
          <Button asChild variant="ghost" size="sm" className="min-h-11 min-w-11 shrink-0 px-2 sm:min-h-9 sm:min-w-0">
            <Link href="/leads" aria-label="Pipeline de prospectos"><Target className="h-4 w-4" /><span className="hidden sm:inline">Leads</span></Link>
          </Button>
          <Button asChild variant="ghost" size="sm" className="min-h-11 min-w-11 shrink-0 px-2 sm:min-h-9 sm:min-w-0">
            <Link href="/agenda" aria-label="Agenda"><CalendarDays className="h-4 w-4" /><span className="hidden sm:inline">Agenda</span></Link>
          </Button>
          <Button asChild variant="ghost" size="sm" className="min-h-11 min-w-11 shrink-0 px-2 sm:min-h-9 sm:min-w-0">
            <Link href="/calendar" aria-label="Calendario de entregas y acuerdos"><CalendarRange className="h-4 w-4" /><span className="hidden sm:inline">Calendario</span></Link>
          </Button>
          <Button asChild variant="ghost" size="sm" className="min-h-11 min-w-11 shrink-0 px-2 sm:min-h-9 sm:min-w-0">
            <Link href="/agreements" aria-label="Acuerdos de venta"><ClipboardList className="h-4 w-4" /><span className="hidden sm:inline">Acuerdos</span></Link>
          </Button>
          <Button asChild variant="ghost" size="sm" className="min-h-11 min-w-11 shrink-0 px-2 sm:min-h-9 sm:min-w-0">
            <Link href="/inventory" aria-label="Inventario comercial"><Car className="h-4 w-4" /><span className="hidden sm:inline">Inventario</span></Link>
          </Button>
          {["owner", "admin", "manager"].includes(role) ? (
            <Button asChild variant="ghost" size="sm" className="min-h-11 min-w-11 shrink-0 px-2 sm:min-h-9 sm:min-w-0">
              <Link href="/settings/pipeline" aria-label="Configurar pipeline"><Settings2 className="h-4 w-4" /><span className="hidden sm:inline">Pipeline</span></Link>
            </Button>
          ) : null}
          <Button asChild variant="ghost" size="sm" className="min-h-11 min-w-11 shrink-0 px-2 sm:min-h-9 sm:min-w-0">
            <Link href={process.env.NEXT_PUBLIC_ERP_URL ?? "/"} aria-label="Abrir ERP"><Gauge className="h-4 w-4" /><span className="hidden sm:inline">ERP</span></Link>
          </Button>
        </nav>
        <NotificationBell />
        <UserMenu
          userName={userName}
          userEmail={userEmail}
          role={role}
          dealerName={dealerName}
          avatarUrl={avatarUrl}
        />
      </div>
    </header>
  );
}
