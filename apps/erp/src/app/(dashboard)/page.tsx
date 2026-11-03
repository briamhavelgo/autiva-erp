import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Card, CardContent } from "@autiva/ui/components";
import { Car, Users, BadgeDollarSign, Wallet, TrendingUp, Wrench } from "lucide-react";
import { fmtMoney } from "@/lib/format";
import { saleTotalDop } from "@/lib/sale-amounts";
import { inventoryValueByCurrency } from "@/lib/inventory-value";
import { SalesChart, RevenueChart, InventoryPie, WorkshopChart } from "@/components/dashboard-charts";
import { VEHICLE_STATUS_LABELS } from "@/lib/format";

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
  const supabase = await createSupabaseServerClient();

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
    { data: repairs }
  ] = await Promise.all([
    supabase.from("vehicles").select("id", { count: "exact", head: true }).eq("status", "available"),
    supabase.from("dealer_lead_stages").select("stage_key").eq("category", "open"),
    supabase
      .from("sale_orders")
      .select("*", { count: "exact", head: true })
      .gte("sale_date", since.toISOString().slice(0, 10))
      .in("status", ["confirmed", "invoiced", "delivered"]),
    supabase
      .from("sale_orders")
      .select("sale_date, total, sale_currency, exchange_rate, status")
      .gte("sale_date", since.toISOString().slice(0, 10))
      .in("status", ["confirmed", "invoiced", "delivered"]),
    supabase
      .from("vehicles")
      .select("status")
      .in("status", ["in_stock", "available", "reserved", "in_repair", "in_transit"]),
    supabase.from("repair_orders").select("status")
  ]);

  if (leadStagesError) throw leadStagesError;
  const { count: leadsOpen, error: leadsOpenError } = openLeadStages?.length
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

  const { data: inventoryValue } = await supabase
    .from("vehicles")
    .select("list_price, list_currency")
    .in("status", ["in_stock", "available", "reserved"]);
  const stockByCurrency = inventoryValueByCurrency(inventoryValue ?? []);
  const stockValueLabel = stockByCurrency.USD > 0
    ? `${fmtMoney(stockByCurrency.DOP, "DOP")} + ${fmtMoney(stockByCurrency.USD, "USD")}`
    : fmtMoney(stockByCurrency.DOP, "DOP");

  const cards = [
    { title: "Vehículos disponibles", value: String(available ?? 0), icon: Car, accent: "text-brand", bg: "bg-brand/10" },
    { title: "Leads activos", value: String(leadsOpen ?? 0), icon: Users, accent: "text-chart-4", bg: "bg-chart-4/10" },
    { title: "Ventas (6 meses)", value: String(monthSales ?? 0), icon: BadgeDollarSign, accent: "text-chart-2", bg: "bg-chart-2/10" },
    { title: "Valor en inventario", value: stockValueLabel, icon: Wallet, accent: "text-chart-3", bg: "bg-chart-3/10" }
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
        <Card className="flex w-full items-center gap-3 px-4 py-2 sm:w-auto">
          <TrendingUp className="h-4 w-4 text-chart-2" />
          <div className="text-sm">
            <p className="font-medium">Ventas confirmadas (6 meses)</p>
            <p className="text-muted-foreground">{fmtMoney(salesByMonth.reduce((a, m) => a + m.ingresos, 0))}</p>
          </div>
        </Card>
      </div>
      {salesMissingExchangeRate > 0 ? (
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

      <div className="grid min-w-0 gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <SalesChart data={salesByMonth.map(({ month, ventas }) => ({ month, ventas }))} />
        <RevenueChart data={salesByMonth.map(({ month, ingresos }) => ({ month, ingresos }))} />
      </div>

      <div className="grid min-w-0 gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <InventoryPie data={inventoryPie} />
        <WorkshopChart data={workshopData} />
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
      </div>
    </div>
  );
}
