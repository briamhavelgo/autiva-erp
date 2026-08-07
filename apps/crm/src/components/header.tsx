"use client";

import Link from "next/link";
import { Moon, Sun, LogOut, Gauge, Target } from "lucide-react";
import { Button } from "@eltanque/ui/components";
import { useTheme } from "@/components/theme-provider";
import { logoutAction } from "@/app/login/actions";

export function Header({ dealerName, userName, role }: { dealerName?: string; userName: string; role: string }) {
  const { theme, setTheme } = useTheme();

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b bg-card px-4">
      <div>
        <p className="text-sm font-semibold">{dealerName ?? "Sin concesionario"}</p>
        <p className="text-xs text-muted-foreground capitalize">{role}</p>
      </div>
      <div className="flex items-center gap-2">
        <nav className="mr-2 flex items-center gap-1">
          <Button asChild variant="ghost" size="sm">
            <Link href="/leads"><Target className="h-4 w-4" /> Leads</Link>
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link href="http://erp.localhost:3002" target="_blank"><Gauge className="h-4 w-4" /> ERP</Link>
          </Button>
        </nav>
        <span className="hidden text-sm text-muted-foreground sm:block">{userName}</span>
        <Button variant="ghost" size="iconSm" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label="Cambiar tema">
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </Button>
        <form action={logoutAction}>
          <Button type="submit" variant="ghost" size="iconSm" aria-label="Cerrar sesión">
            <LogOut className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </header>
  );
}
