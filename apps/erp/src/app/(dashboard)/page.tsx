import { requireActiveDealer } from "@autiva/auth";
import { getPermissions } from "@/lib/user-permissions";
import { createSupabaseServerClient } from "@autiva/database";
import { Card, CardContent } from "@autiva/ui/components";
import { Car, Users, BadgeDollarSign, Wallet, TrendingUp, Wrench } from "lucide-react";
import { fmtMoney } from "@/lib/format";
import { saleTotalDop } from "@/lib/sale-amounts";
import { ownInventoryValueByCurrency } from "@/lib/inventory-value";
import { SalesChart, RevenueChart, InventoryPie, WorkshopChart } from "@/components/dashboard-charts";
import { VEHICLE_STATUS_LABELS } from "@/lib/format";
import { canAccessCRMForPlan } from "@/lib/permissions";

function lastMonths(n: number) {
  const out: { key: string; label: string }[] = [];
  const d = new Date();
  d.setDate(1);
  for (let i = n - 1; i >= 0; i--) {
    const m = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push({
      key: `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, "0")}`,
      label: m.toLocaleDateString("es-DO", { month: "short" })
    });
  }
  return out;
}

export default async function DashboardPage() {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const supabase = await createSupabaseServerClient();
  const canInventory = permissions.has("inventory.view");
  const canSales = permissions.has("sales.view");
  const canWorkshop = permissions.has("workshop.view");
  const canCRM = canAccessCRMForPlan(session.profile.role, session.dealer?.plan);

  const months = lastMonths(6);
  const first = months[0];
  if (!first) throw new Error("no months");
  const since = new Date(`${first.key}-01`);

  const [
    { count: available },
    { data: openLeadStages, error: leadStagesError },
    { count: monthSales },
    { data: recentOrders },
    { data: vehicles },
    { data: repairs },
    { data: inventoryValue },
    { data: consignedUnits }
  ] = await Promise.all([
    canInventory ? supabase.from("vehicles").select("id", { count: "exact", head: true }).eq("status", "available") : Promise.resolve({ count: 0, error: null }),
    canCRM ? supabase.from("dealer_lead_stages").select("stage_key").eq("category", "open") : Promise.resolve({ data: [], error: null }),
    canSales ? supabase
      .from("sale_orders")
      .select("*", { count: "exact", head: true })
      .gte("sale_date", since.toISOString().slice(0, 10))
      .in("status", ["confirmed", "invoiced", "delivered"]) : Promise.resolve({ count: 0, error: null }),
    canSales ? supabase
      .from("sale_orders")
      .select("sale_date, total, sale_currency, exchange_rate, status")
      .gte("sale_date", since.toISOString().slice(0, 10))
      .in("status", ["confirmed", "invoiced", "delivered"]) : Promise.resolve({ data: [] }),
    canInventory ? supabase
      .from("vehicles")
      .select("status")
      .in("status", ["in_stock", "available", "reserved", "in_repair", "in_transit"]) : Promise.resolve({ data: [] }),
    canWorkshop ? supabase.from("repair_orders").select("status") : Promise.resolve({ data: [] }),
    canInventory ? supabase
      .from("vehicles")
      .select("id, list_price, list_currency")
      .in("status", ["in_stock", "available", "reserved"]) : Promise.resolve({ data: [] }),
    // Unidades de terceros: una consignada y reservada por una orden abierta no es inventario propio.
    canInventory ? supabase.from("consignments").select("vehicle_id").eq("status", "in") : Promise.resolve({ data: [] })
  ]);

  if (leadStagesError) throw leadStagesError;
  const { count: leadsOpen, error: leadsOpenError } = canCRM && openLeadStages?.length
    ? await supabase.from("leads").select("*", { count: "exact", head: true }).in("stage", openLeadStages.map(({ stage_key }) => stage_key))
    : { count: 0, error: null };
  if (leadsOpenError) throw leadsOpenError;

  const salesByMonth = months.map((m) => {
    const orders = (recentOrders ?? []).filter((o) => (o.sale_date ?? "").slice(0, 7) === m.key);
    return {
      month: m.label,
      ventas: orders.length,
      ingresos: Math.round(
        orders.reduce((acc, o) => acc + (saleTotalDop(o) ?? 0), 0)
      )
    };
  });
  const salesMissingExchangeRate = (recentOrders ?? []).filter((order) => saleTotalDop(order) === null).length;

  const invCounts: Record<string, number> = {};
  for (const v of vehicles ?? []) invCounts[v.status] = (invCounts[v.status] ?? 0) + 1;

  const statusOrder = ["in_stock", "available", "reserved", "in_repair", "in_transit"];
  const inventoryPie = statusOrder
    .filter((s) => invCounts[s])
    .map((s) => ({ status: s, label: VEHICLE_STATUS_LABELS[s] ?? s, value: invCounts[s] ?? 0 }));

  const repairLabels = ["received", "in_progress", "done"];
  const workshopData = repairLabels
    .map((s) => ({
      label:
        s === "received" ? "Recibidas" : s === "in_progress" ? "En proceso" : "Terminadas",
      ordenes: (repairs ?? []).filter((r) => r.status === s).length
    }))
    .filter((r) => r.ordenes > 0);

  const consignedIds = new Set((consignedUnits ?? []).map((c) => c.vehicle_id));
  const stockByCurrency = ownInventoryValueByCurrency(inventoryValue ?? [], consignedIds);
  const stockValueLabel = stockByCurrency.USD > 0
    ? `${fmtMoney(stockByCurrency.DOP, "DOP")} + ${fmtMoney(stockByCurrency.USD, "USD")}`
    : fmtMoney(stockByCurrency.DOP, "DOP");

  const cards = [
    ...(canInventory ? [
      { title: "Vehículos disponibles", value: String(available ?? 0), icon: Car, accent: "text-brand", bg: "bg-brand/10" },
      { title: "Valor en inventario", value: stockValueLabel, icon: Wallet, accent: "text-chart-3", bg: "bg-chart-3/10" }
    ] : []),
    ...(canCRM ? [{ title: "Leads activos", value: String(leadsOpen ?? 0), icon: Users, accent: "text-chart-4", bg: "bg-chart-4/10" }] : []),
    ...(canSales ? [{ title: "Ventas (6 meses)", value: String(monthSales ?? 0), icon: BadgeDollarSign, accent: "text-chart-2", bg: "bg-chart-2/10" }] : [])
  ];

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Panel</h1>
          <p className="text-sm text-muted-foreground">
            Bienvenido, {session.user.full_name} · {session.dealer?.name}
          </p>
        </div>
        {canSales ? (
          <Card className="flex w-full items-center gap-3 px-4 py-2 sm:w-auto">
            <TrendingUp className="h-4 w-4 text-chart-2" />
            <div className="text-sm">
              <p className="font-medium">Ventas confirmadas (6 meses)</p>
              <p className="text-muted-foreground">{fmtMoney(salesByMonth.reduce((a, m) => a + m.ingresos, 0))}</p>
            </div>
          </Card>
        ) : null}
      </div>
      {canSales && salesMissingExchangeRate > 0 ? (
        <p className="text-sm text-warning">Se excluyeron {salesMissingExchangeRate} venta(s) en USD sin tasa de cambio.</p>
      ) : null}

      <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        {cards.map((c) => (
          <Card key={c.title}>
            <CardContent className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-6">
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:h-11 sm:w-11 ${c.bg}`}>
                <c.icon className={`h-4 w-4 sm:h-5 sm:w-5 ${c.accent}`} />
              </div>
              <div className="min-w-0">
                <p className="text-xs leading-tight text-muted-foreground sm:text-sm">{c.title}</p>
                <p className="mt-0.5 text-lg font-bold leading-tight sm:text-2xl">{c.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {canSales ? (
        <div className="grid min-w-0 gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <SalesChart data={salesByMonth.map(({ month, ventas }) => ({ month, ventas }))} />
          <RevenueChart data={salesByMonth.map(({ month, ingresos }) => ({ month, ingresos }))} />
        </div>
      ) : null}

      {canInventory || canWorkshop ? (
        <div className="grid min-w-0 gap-6 lg:grid-cols-3 [&>*]:min-w-0">
          {canInventory ? <InventoryPie data={inventoryPie} /> : null}
          {canWorkshop ? <WorkshopChart data={workshopData} /> : null}
          {canWorkshop ? (
            <Card>
              <CardContent className="pt-6">
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-chart-5/10">
                    <Wrench className="h-5 w-5 text-chart-5" />
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Órdenes de taller totales</p>
                    <p className="text-2xl font-bold">{(repairs ?? []).length}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
