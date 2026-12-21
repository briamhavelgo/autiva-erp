"use client";

import Image from "next/image";
import Link from "next/link";
import { Menu, Plus } from "lucide-react";
import { Button } from "@autiva/ui/components";
import { NotificationBell } from "@/components/notification-bell";
import { UserMenu } from "@/components/user-menu";
import { ROLE_LABELS } from "@/lib/permissions";
import { useCan } from "@/components/permissions-context";

interface HeaderProps {
  dealerName?: string;
  userName: string;
  userEmail?: string | null;
  role: string;
  showNotifications?: boolean;
  logoUrl?: string | null;
  avatarUrl?: string | null;
  onMenuClick: () => void;
}

export function Header({
  dealerName,
  userName,
  userEmail,
  role,
  showNotifications = role === "owner",
  logoUrl,
  avatarUrl,
  onMenuClick
}: HeaderProps) {
  const canCreateSale = useCan("sales.create");

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b bg-card px-4">
      <div className="flex min-w-0 items-center gap-3">
        <Button variant="ghost" size="iconSm" onClick={onMenuClick} className="md:hidden" aria-label="Abrir menú">
          <Menu className="h-4 w-4" />
        </Button>
        {logoUrl ? (
          <span className="block h-7 max-w-[120px] shrink-0 md:hidden">
            <Image
              src={logoUrl}
              alt="Logo"
              width={0}
              height={0}
              sizes="120px"
              style={{ height: "100%", width: "auto" }}
              className="max-w-full object-contain object-left"
            />
          </span>
        ) : null}
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{dealerName ?? "Sin concesionario"}</p>
          <p className="text-xs text-muted-foreground">{ROLE_LABELS[role] ?? role}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        {canCreateSale ? (
          <Button asChild size="sm" variant="outline" className="hidden sm:inline-flex">
            <Link href="/sales/new">
              <Plus className="h-3.5 w-3.5" />
              Nueva venta
            </Link>
          </Button>
        ) : null}
        {showNotifications ? <NotificationBell /> : null}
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
