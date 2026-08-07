import { requireActiveDealer } from "@eltanque/auth";
import { createSupabaseServerClient } from "@eltanque/database";
import { Card, CardContent, CardHeader, CardTitle } from "@eltanque/ui/components";
import { Car, Users, BadgeDollarSign, Wallet } from "lucide-react";
import { fmtMoney } from "@/lib/format";

export default async function DashboardPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const [{ count: available }, { count: leadsOpen }, { count: monthSales }] = await Promise.all([
    supabase.from("vehicles").select("*", { count: "exact", head: true }).eq("status", "available"),
    supabase.from("leads").select("*", { count: "exact", head: true }).in("stage", ["new", "contacted", "qualified", "proposal", "negotiation"]),
    supabase
      .from("sale_orders")
      .select("*", { count: "exact", head: true })
      .eq("status", "confirmed")
      .gte("created_at", new Date(new Date().setMonth(new Date().getMonth() - 1)).toISOString())
  ]);

  const { data: inventoryValue } = await supabase
    .from("vehicles")
    .select("list_price, list_currency")
    .in("status", ["in_stock", "available", "reserved"]);

  const stockValue = (inventoryValue ?? []).reduce(
    (acc, v) => acc + Number(v.list_price ?? 0),
    0
  );

  const cards = [
    { title: "Vehículos disponibles", value: String(available ?? 0), icon: Car },
    { title: "Leads activos", value: String(leadsOpen ?? 0), icon: Users },
    { title: "Ventas (30 días)", value: String(monthSales ?? 0), icon: BadgeDollarSign },
    { title: "Valor en inventario", value: fmtMoney(stockValue), icon: Wallet }
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Panel</h1>
        <p className="text-sm text-muted-foreground">Bienvenido, {session.user.full_name} · {session.dealer?.name}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
    </div>
  );
}
