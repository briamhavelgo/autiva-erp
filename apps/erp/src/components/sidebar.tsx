"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Car, ShoppingCart, BadgeDollarSign, Users, Wrench, Wallet, BookOpenCheck,
  FileText, Building2, ShieldCheck, LayoutDashboard, Target, Settings,
  ChevronsLeft, ChevronsRight, type LucideIcon
} from "lucide-react";
import { cn } from "@autiva/ui/lib/utils";
import { Button, Sheet, SheetContent, SheetTitle } from "@autiva/ui/components";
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

interface SidebarProps {
  plan?: string;
  role?: string | null;
  logoUrl?: string | null;
  dealerName?: string;
  collapsed: boolean;
  onToggle: () => void;
  mobileOpen: boolean;
  onMobileClose: () => void;
  offline?: boolean;
  offlineKeys?: string[];
  activeSection?: string;
}

function SidebarNav({
  plan,
  role,
  collapsed,
  onMobileClose,
  offline,
  offlineKeys,
  activeSection
}: {
  plan?: string;
  role?: string | null;
  collapsed: boolean;
  onMobileClose: () => void;
  offline?: boolean;
  offlineKeys?: string[];
  activeSection?: string;
}) {
  const pathname = usePathname();

  return (
    <nav className="flex-1 space-y-4 overflow-y-auto p-3">
      {!offline && plan === "pro" && canAccessCRM(role) ? (
        <div>
          {!collapsed && <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Apps</p>}
          <div className="space-y-0.5">
            {offline ? (
              <span
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-2.5 text-sm text-muted-foreground md:py-1.5",
                  collapsed && "justify-center px-0"
                )}
                title={collapsed ? "CRM" : undefined}
              >
                <Target className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="flex-1 truncate">CRM</span>}
              </span>
            ) : (
              <a
                href={process.env.NEXT_PUBLIC_CRM_URL ?? "/"}
                onClick={onMobileClose}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground md:py-1.5",
                  collapsed && "justify-center px-0"
                )}
                title={collapsed ? "CRM" : undefined}
              >
                <Target className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="flex-1 truncate">CRM</span>}
              </a>
            )}
          </div>
        </div>
      ) : null}
      {NAV.map((group) => {
        const visibleItems = group.items.filter((item) => {
          if (item.module && !canViewModule(role, item.module)) return false;
          const key = item.href === "/" ? "resumen" : item.href.slice(1);
          return !offline || !offlineKeys || offlineKeys.includes(key);
        });
        if (visibleItems.length === 0) return null;

        return (
          <div key={group.section}>
            {!collapsed && (
              <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {group.section}
              </p>
            )}
            <div className="space-y-0.5">
              {visibleItems.map((item) => {
                const itemKey = item.href === "/" ? "resumen" : item.href.slice(1);
                const active = offline
                  ? activeSection === itemKey
                  : pathname === item.href || pathname.startsWith(item.href + "/");
                const itemClass = cn(
                  "flex items-center gap-2 rounded-md px-2 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground md:py-1.5",
                  active && "bg-brand-muted font-medium text-brand",
                  collapsed && "justify-center px-0"
                );
                return offline ? (
                  <a
                    key={item.href}
                    href={`#${itemKey}`}
                    onClick={onMobileClose}
                    className={itemClass}
                    title={collapsed ? item.label : undefined}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                  </a>
                ) : (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onMobileClose}
                    className={itemClass}
                    title={collapsed ? item.label : undefined}
                  >
                    <item.icon className="h-4 w-4 shrink-0" />
                    {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        );
      })}
    </nav>
  );
}

function SidebarLogo({ logoUrl, dealerName, collapsed }: { logoUrl?: string | null; dealerName?: string; collapsed: boolean }) {
  return (
    <div className={cn("flex h-14 shrink-0 items-center gap-2 border-b", collapsed ? "justify-center px-2" : "px-4")}>
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- el logo puede ser SVG; next/image no lo sirve sin dangerouslyAllowSVG
        <img src={logoUrl} alt="Logo concesionario" className="h-8 shrink-0 object-contain" />
      ) : (
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-brand text-brand-foreground">
          <Car className="h-4 w-4" />
        </div>
      )}
      {!collapsed && (
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-none">{dealerName || "Autiva"}</p>
          <p className="text-[11px] text-muted-foreground">Autiva SaaS</p>
        </div>
      )}
    </div>
  );
}

export function Sidebar({ plan, role, logoUrl, dealerName, collapsed, onToggle, mobileOpen, onMobileClose, offline, offlineKeys, activeSection }: SidebarProps) {
  return (
    <>
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "hidden h-full shrink-0 flex-col border-r bg-card transition-[width] duration-200 md:flex",
          collapsed ? "w-[68px]" : "w-64"
        )}
      >
        <SidebarLogo logoUrl={logoUrl} dealerName={dealerName} collapsed={collapsed} />
        <SidebarNav
          plan={plan}
          role={role}
          collapsed={collapsed}
          onMobileClose={() => {}}
          offline={offline}
          offlineKeys={offlineKeys}
          activeSection={activeSection}
        />
        <div className="border-t p-2">
          <Button
            variant="ghost"
            size={collapsed ? "iconSm" : "sm"}
            onClick={onToggle}
            className={cn("w-full gap-2 text-muted-foreground", collapsed && "px-0")}
            aria-label={collapsed ? "Expandir sidebar" : "Colapsar sidebar"}
          >
            {collapsed ? <ChevronsRight className="h-4 w-4" /> : <><ChevronsLeft className="h-4 w-4" /><span className="text-xs">Colapsar</span></>}
          </Button>
        </div>
      </aside>

      {/* Mobile sidebar */}
      <Sheet open={mobileOpen} onOpenChange={(open) => { if (!open) onMobileClose(); }}>
        <SheetContent side="left" className="w-64 p-0">
          <SheetTitle className="sr-only">Menú de navegación</SheetTitle>
          <SidebarLogo logoUrl={logoUrl} dealerName={dealerName} collapsed={false} />
          <SidebarNav
            plan={plan}
            role={role}
            collapsed={false}
            onMobileClose={onMobileClose}
            offline={offline}
            offlineKeys={offlineKeys}
            activeSection={activeSection}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
