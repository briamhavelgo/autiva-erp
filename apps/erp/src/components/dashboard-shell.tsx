"use client";

import { useState, type ReactNode } from "react";
import { Header } from "@/components/header";
import { Sidebar } from "@/components/sidebar";

export function DashboardShell({
  children,
  plan,
  dealerId,
  role,
  logoUrl,
  dealerName,
  userName,
  userEmail,
  avatarUrl,
  offline,
  offlineKeys,
  activeSection
}: {
  children: ReactNode;
  plan?: string;
  dealerId?: string;
  role?: string | null;
  logoUrl?: string | null;
  dealerName?: string;
  userName?: string;
  userEmail?: string | null;
  avatarUrl?: string | null;
  offline?: boolean;
  offlineKeys?: string[];
  activeSection?: string;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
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
        offline={offline}
        offlineKeys={offlineKeys}
        activeSection={activeSection}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <Header
          dealerName={dealerName}
          dealerId={dealerId}
          userName={userName ?? ""}
          userEmail={userEmail}
          role={role ?? "viewer"}
          logoUrl={logoUrl}
          avatarUrl={avatarUrl}
          onMenuClick={() => setMobileOpen(true)}
          offline={offline}
        />
        <main className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain scrollbar-none p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
