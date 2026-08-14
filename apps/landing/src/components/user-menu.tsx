"use client";

import { useMemo } from "react";
import Link from "next/link";
import { User, ShieldCheck, Moon, Sun, LogOut, LayoutDashboard } from "lucide-react";
import {
  Avatar,
  AvatarImage,
  AvatarFallback,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  Badge
} from "@autiva/ui/components";
import { useTheme } from "@/components/theme-provider";
import { logoutAction } from "@/app/login/actions";

const ROLE_LABELS: Record<string, string> = {
  owner: "Propietario",
  admin: "Administrador",
  manager: "Gerente",
  sales: "Ventas",
  finance: "Finanzas",
  service: "Servicio",
  mechanic: "Mecánico",
  viewer: "Visor"
};

interface UserMenuProps {
  userName: string;
  userEmail?: string | null;
  role?: string | null;
  dealerName?: string | null;
  avatarUrl?: string | null;
  isSuperAdmin?: boolean;
}

export function UserMenu({
  userName,
  userEmail,
  role,
  dealerName,
  avatarUrl,
  isSuperAdmin
}: UserMenuProps) {
  const { theme, setTheme } = useTheme();

  const initials = useMemo(() => {
    if (!userName) return "U";
    const parts = userName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "U";
    if (parts.length === 1) return (parts[0] ?? "").slice(0, 2).toUpperCase();
    const first = parts[0] ?? "";
    const last = parts[parts.length - 1] ?? "";
    return `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase() || "U";
  }, [userName]);

  const roleLabel = isSuperAdmin
    ? "SuperAdmin"
    : role
    ? ROLE_LABELS[role.toLowerCase()] ?? role
    : "Usuario";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="group flex items-center gap-2 rounded-full p-0.5 outline-none ring-offset-background transition-all hover:ring-2 hover:ring-brand/40 focus-visible:ring-2 focus-visible:ring-brand"
          aria-label="Abrir menú de usuario"
        >
          <Avatar className="h-8 w-8 border border-border/80 shadow-xs transition-transform group-hover:scale-105">
            {avatarUrl ? (
              <AvatarImage src={avatarUrl} alt={userName} className="object-cover" />
            ) : null}
            <AvatarFallback className="bg-brand/10 font-semibold text-brand text-xs">
              {initials}
            </AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-64" align="end" sideOffset={8}>
        <DropdownMenuLabel className="font-normal p-3">
          <div className="flex items-center gap-3">
            <Avatar className="h-10 w-10 border border-border/60">
              {avatarUrl ? (
                <AvatarImage src={avatarUrl} alt={userName} className="object-cover" />
              ) : null}
              <AvatarFallback className="bg-brand/10 font-bold text-brand text-sm">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="flex flex-col space-y-1 overflow-hidden">
              <p className="truncate text-sm font-semibold leading-none">{userName || "Usuario"}</p>
              {userEmail ? (
                <p className="truncate text-xs text-muted-foreground">{userEmail}</p>
              ) : null}
              <div className="flex items-center gap-1.5 pt-0.5">
                <Badge
                  variant={isSuperAdmin ? "brand" : "secondary"}
                  className="px-1.5 py-0 text-[10px] font-medium capitalize"
                >
                  {roleLabel}
                </Badge>
                {dealerName ? (
                  <span className="truncate text-[11px] text-muted-foreground">· {dealerName}</span>
                ) : null}
              </div>
            </div>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild className="cursor-pointer gap-2 py-2">
          <Link href="/profile">
            <User className="h-4 w-4 text-muted-foreground" />
            <span>Mi Perfil</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="cursor-pointer gap-2 py-2">
          <Link href="/profile?tab=security">
            <ShieldCheck className="h-4 w-4 text-muted-foreground" />
            <span>Seguridad & Contraseña</span>
          </Link>
        </DropdownMenuItem>
        {isSuperAdmin ? (
          <DropdownMenuItem asChild className="cursor-pointer gap-2 py-2">
            <Link href="/admin">
              <LayoutDashboard className="h-4 w-4 text-muted-foreground" />
              <span>Panel SuperAdmin</span>
            </Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          className="cursor-pointer gap-2 py-2"
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        >
          {theme === "dark" ? (
            <>
              <Sun className="h-4 w-4 text-amber-400" />
              <span>Modo Claro</span>
            </>
          ) : (
            <>
              <Moon className="h-4 w-4 text-muted-foreground" />
              <span>Modo Oscuro</span>
            </>
          )}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <form action={logoutAction} className="w-full">
          <button
            type="submit"
            className="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-2 text-sm text-destructive outline-none transition-colors hover:bg-destructive/10 focus:bg-destructive/10"
          >
            <LogOut className="h-4 w-4" />
            <span>Cerrar sesión</span>
          </button>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
