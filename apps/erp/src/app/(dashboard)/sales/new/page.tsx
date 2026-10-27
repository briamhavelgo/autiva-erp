import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { requireModuleEdit } from "@/lib/module-access";
import { canViewModule } from "@/lib/permissions";
import { buildEcfReadinessWarnings, certificateValidTo } from "@/lib/ecf-readiness";
import { santoDomingoDate } from "@/lib/time-alerts";
import { OrderForm } from "./order-form";

export default async function NewOrderPage() {
  const session = await requireModuleEdit("sales");
  const supabase = await createSupabaseServerClient();

  const [
    { data: customers },
    { data: vehicles },
    { data: salespeople },
    { data: entities },
    { data: dealer },
    { data: ecfSequences },
    { data: b17Sequence },
    { data: cashBoxes },
    { data: bankAccounts }
  ] = await Promise.all([
    supabase.from("customers").select("id, full_name").order("full_name"),
    supabase
      .from("vehicles")
      .select("id, stock_no, make, model, year, source, cif_usd, cif_exchange_rate, co2_g_km, placa_amount, placa_currency, marbete_amount, co2_amount, co2_currency, list_price, list_currency")
      .in("status", ["available", "in_stock", "reserved"]),
    supabase.from("profiles").select("id, full_name").in("role", ["owner", "admin", "manager", "sales"]),
    supabase.from("dealer_financial_entities").select("id, kind, name").eq("is_active", true).order("name"),
    supabase.from("dealers").select("ecf_enabled, ecf_mandatory_at, ecf_cert_meta").maybeSingle(),
    supabase.from("ecf_sequences").select("ecf_type, range_end, current, expires_at").eq("enabled", true),
    supabase.from("b17_sequences").select("range_end, current, valid_until").eq("enabled", true).maybeSingle(),
    supabase.from("cash_boxes").select("id, name, currency, open_at, closed_at, is_active").eq("is_active", true),
    supabase.from("bank_accounts").select("id, name, currency").eq("is_active", true)
  ]);

  const financingEntities = (entities ?? []).filter((entity) => entity.kind === "financing").map(({ id, name }) => ({ id, name }));
  const banks = (entities ?? []).filter((entity) => entity.kind === "bank").map(({ id, name }) => ({ id, name }));
  const openCashBoxes = (cashBoxes ?? [])
    .filter((box) => box.open_at && !box.closed_at)
    .map(({ id, name, currency }) => ({ id, name, currency }));

  const ecfWarnings = dealer
    ? buildEcfReadinessWarnings(
        {
          enabled: Boolean(dealer.ecf_enabled),
          mandatoryAt: dealer.ecf_mandatory_at,
          certificateValidTo: certificateValidTo(dealer.ecf_cert_meta),
          sequences: (ecfSequences ?? []).map((row) => ({
            type: row.ecf_type,
            remaining: Math.max(0, Number(row.range_end) - Number(row.current)),
            expiresAt: row.expires_at
          })),
          b17: b17Sequence
            ? {
                remaining: Math.max(0, Number(b17Sequence.range_end) - Number(b17Sequence.current)),
                validUntil: b17Sequence.valid_until
              }
            : null
        },
        santoDomingoDate()
      )
    : [];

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
        cashBoxes={openCashBoxes}
        bankAccounts={bankAccounts ?? []}
        ecfWarnings={ecfWarnings}
        showSettingsLink={canViewModule(session.profile.role, "settings")}
        showNcfLink={canViewModule(session.profile.role, "ncf")}
      />
    </div>
  );
}
