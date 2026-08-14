"use client";

import Link from "next/link";
import { Gauge, Target } from "lucide-react";
import { Button } from "@autiva/ui/components";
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
    <header className="flex h-14 shrink-0 items-center justify-between border-b bg-card px-4">
      <div>
        <p className="text-sm font-semibold">{dealerName ?? "Sin concesionario"}</p>
        <p className="text-xs text-muted-foreground capitalize">{role}</p>
      </div>
      <div className="flex items-center gap-3">
        <nav className="mr-2 flex items-center gap-1">
          <Button asChild variant="ghost" size="sm">
            <Link href="/leads"><Target className="h-4 w-4" /> Leads</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href={process.env.NEXT_PUBLIC_ERP_URL ?? "/"}><Gauge className="h-4 w-4" /> ERP</Link>
          </Button>
        </nav>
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
