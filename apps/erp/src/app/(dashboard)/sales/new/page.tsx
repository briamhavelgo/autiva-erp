import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { requireModuleEdit } from "@/lib/module-access";
import { OrderForm } from "./order-form";

export default async function NewOrderPage() {
  await requireModuleEdit("sales");
  const supabase = await createSupabaseServerClient();

  const [{ data: customers }, { data: vehicles }, { data: salespeople }, { data: entities }] = await Promise.all([
    supabase.from("customers").select("id, full_name").order("full_name"),
    supabase
      .from("vehicles")
      .select("id, stock_no, make, model, year, source, cif_usd, cif_exchange_rate, co2_g_km, placa_amount, placa_currency, marbete_amount, co2_amount, co2_currency, list_price, list_currency")
      .in("status", ["available", "in_stock", "reserved"]),
    supabase.from("profiles").select("id, full_name").in("role", ["owner", "admin", "manager", "sales"]),
    supabase.from("dealer_financial_entities").select("id, kind, name").eq("is_active", true).order("name")
  ]);

  const financingEntities = (entities ?? []).filter((entity) => entity.kind === "financing").map(({ id, name }) => ({ id, name }));
  const banks = (entities ?? []).filter((entity) => entity.kind === "bank").map(({ id, name }) => ({ id, name }));

  return (
    <div className="space-y-6">
      <PageHeader title="Nueva orden de venta" description="Se crea en borrador; el vehículo queda reservado" />
      <OrderForm
        customers={customers ?? []}
        vehicles={(vehicles ?? []).map((v) => ({
           id: v.id,
           label: `${v.stock_no} · ${v.make} ${v.model} ${v.year ?? ""}`,
           source: v.source,
           cif_usd: v.cif_usd,
          cif_exchange_rate: v.cif_exchange_rate,
          co2_g_km: v.co2_g_km,
           placa_amount: v.placa_amount,
           placa_currency: v.placa_currency,
           marbete_amount: v.marbete_amount,
           co2_amount: v.co2_amount,
           co2_currency: v.co2_currency,
          year: v.year,
          list_price: v.list_price,
          list_currency: v.list_currency
        }))}
        salespeople={salespeople ?? []}
        financingEntities={financingEntities}
        banks={banks}
      />
    </div>
  );
}
