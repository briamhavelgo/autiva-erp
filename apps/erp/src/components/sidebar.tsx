"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Car, ShoppingCart, BadgeDollarSign, Users, Wrench, Wallet, BookOpenCheck,
  FileText, Files, Building2, ShieldCheck, LayoutDashboard, Target, Settings,
  ClipboardList, ShieldAlert, Truck, ChevronsLeft, ChevronsRight, Landmark, BarChart3, Package, Receipt, PiggyBank, Banknote, type LucideIcon
} from "lucide-react";
import { cn } from "@autiva/ui/lib/utils";
import { Button, Sheet, SheetContent, SheetTitle } from "@autiva/ui/components";
import { canAccessCRMForPlan } from "@/lib/permissions";
import type { PermissionKey } from "@/lib/permission-catalog";
import { usePermissions } from "@/components/permissions-context";
import { canViewAnyReport } from "@/lib/reports-catalog";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  permission?: PermissionKey;
  /** Rutas más específicas que tienen su propia entrada: no marcan esta como activa. */
  exclude?: string[];
  canView?: (permissions: ReadonlySet<string>) => boolean;
}

const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: "General",
    items: [{ href: "/", label: "Panel", icon: LayoutDashboard }]
  },
  {
    section: "Operaciones",
    items: [
      { href: "/inventory", label: "Inventario", icon: Car, permission: "inventory.view" },
      { href: "/conduces", label: "Conduces", icon: Truck, permission: "inventory.view" },
      { href: "/purchases", label: "Compras y subastas", icon: ShoppingCart, permission: "purchases.view" },
      { href: "/sales", label: "Ventas", icon: BadgeDollarSign, permission: "sales.view" },
      { href: "/customers", label: "Clientes", icon: Users, permission: "customers.view" },
      { href: "/claims", label: "Reclamaciones", icon: ClipboardList, permission: "claims.view" },
      { href: "/workshop", label: "Taller", icon: Wrench, permission: "workshop.view" },
      { href: "/warehouse", label: "Almacén de piezas", icon: Package, permission: "warehouse.view" }
    ]
  },
  {
    section: "Administración",
    items: [
      { href: "/finance", label: "Finanzas", icon: Wallet, permission: "finance.view" },
      { href: "/accounting", label: "Contabilidad", icon: Landmark, permission: "accounting.view", exclude: ["/accounting/petty-cash", "/accounting/bank-reconciliation"] },
      { href: "/accounting/petty-cash", label: "Caja chica", icon: PiggyBank, permission: "finance.view" },
      { href: "/accounting/bank-reconciliation", label: "Conciliación bancaria", icon: Banknote, permission: "finance.view" },
      { href: "/facturacion", label: "Facturación", icon: Receipt, permission: "ncf.view" },
      { href: "/impuestos", label: "Impuestos", icon: FileText, permission: "ncf.view" },
      { href: "/compliance", label: "Cumplimiento", icon: ShieldAlert, permission: "compliance.view" }
    ]
  },
  {
    section: "Reportes",
    items: [{ href: "/reports", label: "Reportes", icon: BarChart3, canView: canViewAnyReport }]
  },
  {
    section: "Organización",
    items: [
      { href: "/branches", label: "Oficinas y SOP", icon: Building2, permission: "branches.view" },
      { href: "/users", label: "Usuarios y roles", icon: ShieldCheck, permission: "users.view" },
      { href: "/audit", label: "Auditoría", icon: BookOpenCheck, permission: "audit.view" },
      { href: "/settings/documents", label: "Plantillas documentales", icon: Files, permission: "settings.view" },
      { href: "/settings", label: "Configuración", icon: Settings, permission: "settings.view" }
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
}

function SidebarNav({ plan, role, collapsed, onMobileClose }: { plan?: string; role?: string | null; collapsed: boolean; onMobileClose: () => void }) {
  const pathname = usePathname();
  const permissions = usePermissions();

  return (
    <nav className="flex-1 space-y-4 overflow-y-auto p-3 scrollbar-none">
      {canAccessCRMForPlan(role, plan) ? (
        <div>
          {!collapsed && <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Apps</p>}
          <div className="space-y-0.5">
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
          </div>
        </div>
      ) : null}
      {NAV.map((group) => {
        const visibleItems = group.items.filter((item) =>
          item.canView ? item.canView(permissions) : !item.permission || permissions.has(item.permission)
        );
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
                const active = item.href === "/settings"
                  ? pathname === "/settings"
                  : (pathname === item.href || pathname.startsWith(item.href + "/")) && !item.exclude?.some((p) => pathname === p || pathname.startsWith(p + "/"));
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onMobileClose}
                    className={cn(
                      "flex items-center gap-2 rounded-md px-2 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground md:py-1.5",
                      active && "bg-brand-muted font-medium text-brand",
                      collapsed && "justify-center px-0"
                    )}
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
        <span className={cn("block h-8 shrink-0", collapsed ? "max-w-[32px]" : "max-w-[128px]")}>
          <Image
            src={logoUrl}
            alt="Logo concesionario"
            width={0}
            height={0}
            sizes="128px"
            style={{ height: "100%", width: "auto" }}
            className="max-w-full object-contain object-left"
          />
        </span>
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

export function Sidebar({ plan, role, logoUrl, dealerName, collapsed, onToggle, mobileOpen, onMobileClose }: SidebarProps) {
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
        <SidebarNav plan={plan} role={role} collapsed={collapsed} onMobileClose={() => {}} />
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
          <SidebarNav plan={plan} role={role} collapsed={false} onMobileClose={onMobileClose} />
        </SheetContent>
      </Sheet>
    </>
  );
}
