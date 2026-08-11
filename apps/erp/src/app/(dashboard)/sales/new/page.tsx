import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { OrderForm } from "./order-form";

export default async function NewOrderPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const [{ data: customers }, { data: vehicles }, { data: salespeople }] = await Promise.all([
    supabase.from("customers").select("id, full_name").order("full_name"),
    supabase
      .from("vehicles")
      .select("id, stock_no, make, model, year, cif_usd, co2_g_km, list_price")
      .in("status", ["available", "in_stock", "reserved"]),
    supabase.from("profiles").select("id, full_name").in("role", ["owner", "admin", "manager", "sales"])
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="Nueva orden de venta" description="Se crea en borrador; el vehículo queda reservado" />
      <section className="w-full rounded-lg border bg-card p-6 shadow-sm">
        <OrderForm
          customers={customers ?? []}
          vehicles={(vehicles ?? []).map((v) => ({
            id: v.id,
            label: `${v.stock_no} · ${v.make} ${v.model} ${v.year ?? ""}`,
            cif_usd: v.cif_usd,
            co2_g_km: v.co2_g_km,
            year: v.year,
            list_price: v.list_price
          }))}
          salespeople={salespeople ?? []}
        />
      </section>
    </div>
  );
}
