"use client";

import { useState, type ReactNode } from "react";
import { Header } from "@/components/header";
import { PermissionsProvider } from "@/components/permissions-context";
import { Sidebar } from "@/components/sidebar";

export function DashboardShell({
  children,
  plan,
  role,
  showNotifications,
  permissions,
  logoUrl,
  dealerName,
  userName,
  userEmail,
  avatarUrl
}: {
  children: ReactNode;
  plan?: string;
  role?: string | null;
  showNotifications?: boolean;
  /** Permisos efectivos del usuario (rol + ajustes), calculados en el servidor. */
  permissions: readonly string[];
  logoUrl?: string | null;
  dealerName?: string;
  userName?: string;
  userEmail?: string | null;
  avatarUrl?: string | null;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <PermissionsProvider permissions={permissions}>
      <div className="fixed inset-0 flex min-h-0 flex-col overflow-hidden md:flex-row">
        <Sidebar
          plan={plan}
          role={role}
          logoUrl={logoUrl}
          dealerName={dealerName}
          collapsed={collapsed}
          onToggle={() => setCollapsed((c) => !c)}
          mobileOpen={mobileOpen}
          onMobileClose={() => setMobileOpen(false)}
        />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <Header
            dealerName={dealerName}
            userName={userName ?? ""}
            userEmail={userEmail}
            role={role ?? "viewer"}
            showNotifications={showNotifications ?? false}
            logoUrl={logoUrl}
            avatarUrl={avatarUrl}
            onMenuClick={() => setMobileOpen(true)}
          />
          <main className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain scrollbar-none p-4 md:p-6">{children}</main>
        </div>
      </div>
    </PermissionsProvider>
  );
}
