"use client";

import Image from "next/image";
import { Menu } from "lucide-react";
import { Button } from "@autiva/ui/components";
import { NotificationBell } from "@/components/notification-bell";
import { UserMenu } from "@/components/user-menu";

interface HeaderProps {
  dealerName?: string;
  userName: string;
  userEmail?: string | null;
  role: string;
  logoUrl?: string | null;
  avatarUrl?: string | null;
  onMenuClick: () => void;
}

export function Header({
  dealerName,
  userName,
  userEmail,
  role,
  logoUrl,
  avatarUrl,
  onMenuClick
}: HeaderProps) {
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
          <p className="text-xs text-muted-foreground capitalize">{role}</p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {role === "owner" ? <NotificationBell /> : null}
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
