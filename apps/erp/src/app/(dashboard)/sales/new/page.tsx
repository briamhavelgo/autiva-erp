import { requireActiveDealer } from "@eltanque/auth";
import { createSupabaseServerClient } from "@eltanque/database";
import { PageHeader } from "@/components/page-header";
import { OrderForm } from "./order-form";

export default async function NewOrderPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const [{ data: customers }, { data: vehicles }, { data: salespeople }] = await Promise.all([
    supabase.from("customers").select("id, full_name").order("full_name"),
    supabase
      .from("vehicles")
      .select("id, stock_no, make, model, year, list_price, list_currency")
      .in("status", ["available", "in_stock", "reserved"]),
    supabase.from("profiles").select("id, full_name").in("role", ["owner", "admin", "manager", "sales"])
  ]);

  return (
    <div className="max-w-3xl">
      <PageHeader title="Nueva orden de venta" description="Se crea en borrador; el vehículo queda reservado" />
      <OrderForm
        customers={customers ?? []}
        vehicles={(vehicles ?? []).map((v) => ({
          id: v.id,
          label: `${v.stock_no} · ${v.make} ${v.model} ${v.year ?? ""}`
        }))}
        salespeople={salespeople ?? []}
      />
    </div>
  );
}
