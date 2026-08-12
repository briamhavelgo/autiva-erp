"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Car, ShoppingCart, BadgeDollarSign, Users, Wrench, Wallet, BookOpenCheck,
  FileText, Building2, ShieldCheck, LayoutDashboard, Target, Settings, type LucideIcon
} from "lucide-react";
import { cn } from "@autiva/ui/lib/utils";
import { canViewModule, canAccessCRM, type Module } from "@/lib/permissions";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  module?: Module;
}

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: "General",
    items: [{ href: "/", label: "Panel", icon: LayoutDashboard }]
  },
  {
    section: "Operaciones",
    items: [
      { href: "/inventory", label: "Inventario", icon: Car, module: "inventory" },
      { href: "/purchases", label: "Compras y subastas", icon: ShoppingCart, module: "purchases" },
      { href: "/sales", label: "Ventas", icon: BadgeDollarSign, module: "sales" },
      { href: "/customers", label: "Clientes", icon: Users, module: "customers" },
      { href: "/workshop", label: "Taller", icon: Wrench, module: "workshop" }
    ]
  },
  {
    section: "Administración",
    items: [
      { href: "/finance", label: "Finanzas", icon: Wallet, module: "finance" },
      { href: "/ncf", label: "NCF / Facturación", icon: FileText, module: "ncf" }
    ]
  },
  {
    section: "Organización",
    items: [
      { href: "/branches", label: "Oficinas y SOP", icon: Building2, module: "branches" },
      { href: "/users", label: "Usuarios y roles", icon: ShieldCheck, module: "users" },
      { href: "/audit", label: "Auditoría", icon: BookOpenCheck, module: "audit" },
      { href: "/settings", label: "Configuración", icon: Settings, module: "settings" }
    ]
  }
];

export function Sidebar({ plan, role, logoUrl }: { plan?: string; role?: string | null; logoUrl?: string | null }) {
  const pathname = usePathname();

  return (
    <aside className="hidden w-64 shrink-0 flex-col border-r bg-card md:flex">
      <div className="flex h-14 items-center gap-2 border-b px-4">
        {logoUrl ? (
          <img src={logoUrl} alt="Logo concesionario" className="h-8 max-w-[150px] object-contain" />
        ) : (
          <>
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-brand text-brand-foreground">
              <Car className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold leading-none">Autiva</p>
              <p className="text-[11px] text-muted-foreground">Autiva SaaS</p>
            </div>
          </>
        )}
      </div>
      <nav className="flex-1 space-y-4 overflow-y-auto p-3">
        {plan === "pro" && canAccessCRM(role) ? (
          <div>
            <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Apps</p>
            <div className="space-y-0.5">
              <a
                href={process.env.NEXT_PUBLIC_CRM_URL ?? "/"}
                className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
              >
                <Target className="h-4 w-4 shrink-0" />
                <span className="flex-1 truncate">CRM</span>
              </a>
            </div>
          </div>
        ) : null}
        {NAV.map((group) => {
          const visibleItems = group.items.filter(item => !item.module || canViewModule(role, item.module));
          if (visibleItems.length === 0) return null;

          return (
            <div key={group.section}>
              <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {group.section}
              </p>
              <div className="space-y-0.5">
                {visibleItems.map((item) => {
                  const active = pathname === item.href || pathname.startsWith(item.href + "/");
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={cn(
                        "flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground",
                        active && "bg-brand-muted font-medium text-brand"
                      )}
                    >
                      <item.icon className="h-4 w-4 shrink-0" />
                      <span className="flex-1 truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}
