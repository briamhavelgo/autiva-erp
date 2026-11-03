import { createSupabaseServerClient } from "@autiva/database";
import { Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { Building2, Car, Inbox, Users, BadgeCheck, Activity } from "lucide-react";
import { fmtDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const supabase = await createSupabaseServerClient();

  const monthAgo = new Date(new Date().setMonth(new Date().getMonth() - 1)).toISOString();

  const [{ count: dealersTotal }, { count: dealersActive }, { count: usersTotal }, { count: vehiclesTotal }, { count: monthSales }, { count: demosNew }] =
    await Promise.all([
      supabase.from("dealers").select("*", { count: "exact", head: true }),
      supabase.from("dealers").select("*", { count: "exact", head: true }).eq("status", "active"),
      supabase.from("profiles").select("*", { count: "exact", head: true }),
      supabase.from("vehicles").select("id", { count: "exact", head: true }),
      supabase.from("sale_orders").select("*", { count: "exact", head: true }).eq("status", "confirmed").gte("created_at", monthAgo),
      supabase.from("demo_requests").select("*", { count: "exact", head: true }).eq("status", "new")
    ]);

  const { data: planCounts } = await supabase.from("dealers").select("plan, status");
  const byPlan = { starter: 0, pro: 0 };
  const byStatus = { trial: 0, active: 0, suspended: 0 };
  for (const d of planCounts ?? []) {
    const p = d.plan as keyof typeof byPlan;
    const s = d.status as keyof typeof byStatus;
    if (p in byPlan) byPlan[p]++;
    if (s in byStatus) byStatus[s]++;
  }

  const { data: recentAudit } = await supabase
    .from("audit_logs")
    .select("id, action, entity, entity_id, meta, created_at, dealers(name)")
    .order("created_at", { ascending: false })
    .limit(10);

  const cards = [
    { title: "Concesionarios", value: String(dealersTotal ?? 0), icon: Building2 },
    { title: "Activos", value: String(dealersActive ?? 0), icon: BadgeCheck },
    { title: "Usuarios", value: String(usersTotal ?? 0), icon: Users },
    { title: "Vehículos", value: String(vehiclesTotal ?? 0), icon: Car },
    { title: "Ventas (30 días)", value: String(monthSales ?? 0), icon: Activity },
    { title: "Solicitudes nuevas", value: String(demosNew ?? 0), icon: Inbox }
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Estado general de la plataforma.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <Card key={c.title}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">{c.title}</CardTitle>
              <c.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-bold">{c.value}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Distribución por plan</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              <li className="flex justify-between text-sm">
                <span>Starter</span>
                <span className="font-medium">{byPlan.starter}</span>
              </li>
              <li className="flex justify-between text-sm">
                <span>Pro</span>
                <span className="font-medium">{byPlan.pro}</span>
              </li>
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Concesionarios por estado</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              <li className="flex justify-between text-sm">
                <span>Prueba</span>
                <span className="font-medium">{byStatus.trial}</span>
              </li>
              <li className="flex justify-between text-sm">
                <span>Activo</span>
                <span className="font-medium">{byStatus.active}</span>
              </li>
              <li className="flex justify-between text-sm">
                <span>Suspendido</span>
                <span className="font-medium">{byStatus.suspended}</span>
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Actividad reciente</CardTitle>
        </CardHeader>
        <CardContent>
          {!recentAudit?.length ? (
            <p className="text-sm text-muted-foreground">Sin actividad registrada.</p>
          ) : (
            <ul className="space-y-2">
              {recentAudit.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-4 text-sm">
                  <span className="truncate">
                    <span className="font-medium capitalize">{l.action}</span>
                    <span className="text-muted-foreground"> · {l.entity ?? "-"}</span>
                    <span className="text-muted-foreground"> · {l.dealers?.name ?? "Plataforma"}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{fmtDateTime(l.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
