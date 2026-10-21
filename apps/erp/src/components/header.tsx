"use client";

import { Menu } from "lucide-react";
import { Badge, Button } from "@autiva/ui/components";
import { NotificationBell } from "@/components/notification-bell";
import { UserMenu } from "@/components/user-menu";

interface HeaderProps {
  dealerName?: string;
  dealerId?: string;
  userName: string;
  userEmail?: string | null;
  role: string;
  logoUrl?: string | null;
  avatarUrl?: string | null;
  onMenuClick: () => void;
  offline?: boolean;
}

export function Header({
  dealerName,
  dealerId,
  userName,
  userEmail,
  role,
  logoUrl,
  avatarUrl,
  onMenuClick,
  offline
}: HeaderProps) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b bg-card px-4">
      <div className="flex min-w-0 items-center gap-3">
        <Button variant="ghost" size="iconSm" onClick={onMenuClick} className="md:hidden" aria-label="Abrir menú">
          <Menu className="h-4 w-4" />
        </Button>
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- el logo puede ser SVG; next/image no lo sirve sin dangerouslyAllowSVG
          <img src={logoUrl} alt="Logo" className="h-7 max-w-[120px] object-contain md:hidden" />
        ) : null}
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{dealerName ?? "Sin concesionario"}</p>
          <p className="text-xs text-muted-foreground capitalize">{role}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {offline ? <Badge variant="warning">Sin conexión</Badge> : null}
        {!offline && role === "owner" ? <NotificationBell dealerId={dealerId} /> : null}
        {!offline ? (
          <UserMenu
            userName={userName}
            userEmail={userEmail}
            role={role}
            dealerName={dealerName}
            avatarUrl={avatarUrl}
          />
        ) : null}
      </div>
    </header>
  );
}
