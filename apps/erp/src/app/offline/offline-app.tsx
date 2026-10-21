"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { BadgeDollarSign, Car, Users, Wallet } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle
} from "@autiva/ui/components";
import { DashboardShell } from "@/components/dashboard-shell";
import { fmtDate, fmtMoney } from "@/lib/format";
import { isOfflineSnapshotFresh, readOfflineSnapshot, type OfflineSection, type OfflineSnapshot } from "@/lib/offline-snapshot";
import { OfflineSectionTable } from "./offline-section-table";

type OfflineState =
  | { status: "loading" }
  | { status: "empty" }
  | { status: "expired"; snapshot: OfflineSnapshot }
  | { status: "ready"; snapshot: OfflineSnapshot };

function CenteredCard({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="text-xl">{title}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">{description}</p>
          {action}
        </CardContent>
      </Card>
    </main>
  );
}

function OfflineShell({
  snapshot,
  activeSection,
  children
}: {
  snapshot: OfflineSnapshot;
  activeSection: string;
  children: ReactNode;
}) {
  const offlineKeys = ["resumen", ...snapshot.sections.map((section) => section.key)];
  return (
    <DashboardShell
      offline
      plan={snapshot.plan ?? "starter"}
      role={snapshot.role ?? "viewer"}
      dealerName={snapshot.dealer_name}
      userName=""
      userEmail={null}
      logoUrl={null}
      avatarUrl={null}
      offlineKeys={offlineKeys}
      activeSection={activeSection}
    >
      {children}
    </DashboardShell>
  );
}

function OfflineBanner({ snapshot }: { snapshot: OfflineSnapshot }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="warning">Sin conexión</Badge>
        <p className="text-sm font-medium">Datos del {fmtDate(snapshot.generated_at)} · solo lectura</p>
      </div>
      <Button asChild size="sm" variant="outline" className="w-full sm:w-auto">
        <Link href="/">Reintentar</Link>
      </Button>
    </div>
  );
}

function SummaryContent({ snapshot }: { snapshot: OfflineSnapshot }) {
  const inventoryValue =
    snapshot.summary.inventory_value_usd > 0
      ? `${fmtMoney(snapshot.summary.inventory_value_dop, "DOP")} + ${fmtMoney(snapshot.summary.inventory_value_usd, "USD")}`
      : fmtMoney(snapshot.summary.inventory_value_dop, "DOP");

  const cards = [
    { title: "Vehículos disponibles", value: String(snapshot.summary.available), icon: Car, accent: "text-brand", bg: "bg-brand/10" },
    { title: "Leads activos", value: String(snapshot.summary.leads_active), icon: Users, accent: "text-chart-4", bg: "bg-chart-4/10" },
    {
      title: "Ventas (6 meses)",
      value: String(snapshot.summary.sales_six_months),
      detail: fmtMoney(snapshot.summary.sales_amount_dop),
      icon: BadgeDollarSign,
      accent: "text-chart-2",
      bg: "bg-chart-2/10"
    },
    { title: "Valor en inventario", value: inventoryValue, icon: Wallet, accent: "text-chart-3", bg: "bg-chart-3/10" }
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        {cards.map((card) => (
          <Card key={card.title}>
            <CardContent className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-6">
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:h-11 sm:w-11 ${card.bg}`}>
                <card.icon className={`h-4 w-4 sm:h-5 sm:w-5 ${card.accent}`} />
              </div>
              <div className="min-w-0">
                <p className="text-xs leading-tight text-muted-foreground sm:text-sm">{card.title}</p>
                <p className="mt-0.5 text-lg font-bold leading-tight sm:text-2xl">{card.value}</p>
                {card.detail ? <p className="mt-0.5 text-xs text-muted-foreground">{card.detail}</p> : null}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Inventario por estado</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {snapshot.inventory_status.length === 0 ? (
            <p className="text-sm text-muted-foreground">Sin vehículos en inventario.</p>
          ) : (
            snapshot.inventory_status.map((item) => (
              <Badge key={item.status} variant="secondary" className="text-sm">
                {item.label}: {item.count}
              </Badge>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SectionContent({ section }: { section: OfflineSection }) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">{section.label}</h1>
        <p className="text-sm text-muted-foreground">
          {section.rows.length < section.total
            ? `Mostrando ${section.rows.length} de ${section.total} registro(s).`
            : `${section.total} registro(s).`}
        </p>
      </div>
      <Suspense fallback={<div className="rounded-lg border p-8 text-center text-sm text-muted-foreground">Cargando…</div>}>
        <OfflineSectionTable key={section.key} section={section} />
      </Suspense>
    </div>
  );
}

function OfflineContent({ snapshot, activeSection }: { snapshot: OfflineSnapshot; activeSection: string }) {
  const section = snapshot.sections.find((item) => item.key === activeSection);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5">
      <OfflineBanner snapshot={snapshot} />
      {section ? (
        <SectionContent section={section} />
      ) : (
        <>
          <div>
            <h1 className="text-2xl font-semibold">Panel</h1>
            <p className="text-sm text-muted-foreground">{snapshot.dealer_name}</p>
          </div>
          <SummaryContent snapshot={snapshot} />
        </>
      )}
    </div>
  );
}

export function OfflineApp() {
  const [state, setState] = useState<OfflineState>({ status: "loading" });
  const [activeSection, setActiveSection] = useState("resumen");

  useEffect(() => {
    const syncHash = () => setActiveSection(window.location.hash.replace("#", "") || "resumen");
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, []);

  useEffect(() => {
    let active = true;
    void readOfflineSnapshot()
      .then((snapshot) => {
        if (!active) return;
        if (!snapshot) {
          setState({ status: "empty" });
          return;
        }
        setState(isOfflineSnapshotFresh(snapshot) ? { status: "ready", snapshot } : { status: "expired", snapshot });
      })
      .catch(() => {
        if (active) setState({ status: "empty" });
      });
    return () => {
      active = false;
    };
  }, []);

  if (state.status === "loading") {
    return <CenteredCard title="Autiva ERP" description="Cargando datos offline…" />;
  }

  if (state.status === "empty") {
    return (
      <CenteredCard
        title="Sin datos offline"
        description="Conéctate y abre el panel; el resumen, el inventario y los módulos se guardan automáticamente para consultarlos sin conexión."
        action={
          <Button asChild className="w-full">
            <Link href="/">Reintentar</Link>
          </Button>
        }
      />
    );
  }

  const resolvedSection =
    activeSection === "resumen" || state.snapshot.sections.some((section) => section.key === activeSection)
      ? activeSection
      : "resumen";

  if (state.status === "expired") {
    return (
      <OfflineShell snapshot={state.snapshot} activeSection="resumen">
        <div className="mx-auto w-full max-w-5xl">
          <div className="flex flex-col gap-3 rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="warning">Sin conexión</Badge>
              <p className="text-sm font-medium">El paquete offline venció (más de 24 h).</p>
            </div>
            <Button asChild size="sm" variant="outline" className="w-full sm:w-auto">
              <Link href="/">Reintentar</Link>
            </Button>
          </div>
          <Card className="mt-4">
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Conéctate para actualizar los datos antes de volver a usarlos sin conexión.
            </CardContent>
          </Card>
        </div>
      </OfflineShell>
    );
  }

  return (
    <OfflineShell snapshot={state.snapshot} activeSection={resolvedSection}>
      <OfflineContent snapshot={state.snapshot} activeSection={resolvedSection} />
    </OfflineShell>
  );
}
