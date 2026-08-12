"use client";

import { Moon, Sun, LogOut } from "lucide-react";
import { Button } from "@autiva/ui/components";
import { useTheme } from "@/components/theme-provider";

import { logoutAction } from "@/app/(auth)/login/actions";

export function Header({ dealerName, userName, role, logoUrl }: { dealerName?: string; userName: string; role: string; logoUrl?: string | null }) {
  const { theme, setTheme } = useTheme();

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b bg-card px-4">
      <div className="flex items-center gap-3">
        {logoUrl ? (
          <img src={logoUrl} alt="Logo" className="h-7 max-w-[120px] object-contain md:hidden" />
        ) : null}
        <div>
          <p className="text-sm font-semibold">{dealerName ?? "Sin concesionario"}</p>
          <p className="text-xs text-muted-foreground capitalize">{role}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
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
