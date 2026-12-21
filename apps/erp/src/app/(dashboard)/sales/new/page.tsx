import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { PageHeader } from "@/components/page-header";
import { requirePermissionKey } from "@/lib/module-access";
import { getPermissions } from "@/lib/user-permissions";
import { buildEcfReadinessWarnings, certificateValidTo } from "@/lib/ecf-readiness";
import { quoteListPrice } from "@/lib/consignment-sale-price";
import { validateLeadQuoteHandoff } from "@/lib/lead-quote-handoff";
import type { SaleFeeOriginClass } from "@/lib/sale-fee-policy-draft";
import { santoDomingoDate } from "@/lib/time-alerts";
import { SELLABLE_VEHICLE_STATUSES, saleVehicleLabel } from "@/lib/vehicle-sale-status";
import { fetchOpenExits, openExitNotice, openExitOptionSuffix } from "@/lib/vehicle-out";
import { z } from "zod";
import { OrderForm } from "./order-form";

export default async function NewOrderPage({
  searchParams
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await requirePermissionKey("sales.create");
  const permissions = await getPermissions();
  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();
  const params = await searchParams;

  const [
    { data: customers },
    { data: vehicles },
    { data: salespeople },
    { data: entities },
    { data: dealer },
    { data: ecfSequences },
    { data: b17Sequence },
    { data: cashBoxes },
    { data: bankAccounts },
    { data: tradeInCandidates },
    { data: activeTradeIns },
    { data: openOrders },
    { data: activeSaleFeePolicy, error: saleFeePolicyError }
  ] = await Promise.all([
    supabase.from("customers").select("id, full_name").order("full_name"),
    admin
      .from("vehicles")
      .select("id, dealer_id, status, stock_no, make, model, year, source, cif_usd, cif_exchange_rate, co2_g_km, placa_amount, placa_currency, marbete_amount, co2_amount, co2_currency, list_price, list_currency")
      .eq("dealer_id", session.profile.dealer_id!)
      .in("status", [...SELLABLE_VEHICLE_STATUSES]),
    supabase.from("profiles").select("id, full_name").in("role", ["owner", "admin", "manager", "sales"]),
    supabase.from("dealer_financial_entities").select("id, kind, name").eq("is_active", true).order("name"),
    supabase.from("dealers").select("ecf_enabled, ecf_mandatory_at, ecf_cert_meta").maybeSingle(),
    supabase.from("ecf_sequences").select("ecf_type, range_end, current, expires_at").eq("enabled", true),
    supabase.from("b17_sequences").select("range_end, current, valid_until").eq("enabled", true).maybeSingle(),
    admin.from("cash_boxes").select("id, name, currency, open_at, closed_at, is_active").eq("dealer_id", session.profile.dealer_id!).eq("is_active", true),
    admin.from("bank_accounts").select("id, name, currency").eq("dealer_id", session.profile.dealer_id!).eq("is_active", true),
    admin
      .from("vehicles")
      .select("id, stock_no, vin, make, model, year, purchase_price, purchase_currency, dealer_invoice_no")
      .eq("dealer_id", session.profile.dealer_id!)
      .eq("source", "trade_in")
      .in("status", ["in_stock", "available"])
      .order("created_at", { ascending: false }),
    admin
      .from("sale_trade_ins")
      .select("vehicle_id")
      .eq("dealer_id", session.profile.dealer_id!)
      .eq("status", "active"),
    admin
      .from("sale_orders")
      .select("vehicle_id")
      .eq("dealer_id", session.profile.dealer_id!)
      .neq("status", "cancelled")
      .not("vehicle_id", "is", null),
    admin.from("dealer_sale_fee_policy_versions").select("rules").eq("dealer_id", session.profile.dealer_id!).eq("status", "active").maybeSingle()
  ]);
  // Unidades reservadas para un dealer aliado: el selector lo indica, porque la base solo deja vendérselas a ese dealer.
  const { data: activeReservations } = await supabase
    .from("vehicle_reservations")
    .select("vehicle_id, allied_dealers!vehicle_reservations_allied_dealer_fkey(name)")
    .eq("dealer_id", session.profile.dealer_id!)
    .eq("status", "active");
  const reservedFor = new Map(
    (activeReservations ?? []).map((reservation) => [reservation.vehicle_id, reservation.allied_dealers?.name ?? "un dealer aliado"])
  );
  // Vehículos fuera (conduce abierto): se pueden vender, pero el formulario avisa.
  const { byVehicle: openExits } = await fetchOpenExits(supabase, session.profile.dealer_id!);
  const saleFeePolicyRules = activeSaleFeePolicy?.rules as {
    schema_version?: unknown;
    origin_rules?: unknown;
    rules?: { additional?: { currently_blocked?: unknown } };
  } | null;
  const saleFeePolicyInvalid = Boolean(activeSaleFeePolicy && (
    saleFeePolicyRules?.schema_version !== 2
    || saleFeePolicyRules.rules?.additional?.currently_blocked !== true
    || !saleFeePolicyRules.origin_rules
    || typeof saleFeePolicyRules.origin_rules !== "object"
    || Array.isArray(saleFeePolicyRules.origin_rules)
  ));
  const saleFeeOriginRules: Record<string, SaleFeeOriginClass | null> | null = activeSaleFeePolicy
    ? saleFeePolicyInvalid
      ? {}
      : saleFeePolicyRules!.origin_rules as Record<string, SaleFeeOriginClass | null>
    : null;

  const blockedTradeInIds = new Set([
    ...(activeTradeIns ?? []).map((row) => row.vehicle_id),
    ...(openOrders ?? []).map((row) => row.vehicle_id).filter((id): id is string => Boolean(id))
  ]);
  const tradeInVehicles = (tradeInCandidates ?? [])
    .filter((v) => !blockedTradeInIds.has(v.id))
    .map((v) => ({
      id: v.id,
      label: `${v.stock_no} · ${v.make} ${v.model} ${v.year ?? ""} (${v.vin})`,
      purchase_price: v.purchase_price,
      purchase_currency: v.purchase_currency,
      dealer_invoice_no: v.dealer_invoice_no
    }));

  let leadHandoff: {
    leadId: string;
    quoteId: string;
    leadName: string;
    leadPhone: string | null;
    leadEmail: string | null;
    vehicleId: string;
    listPrice: number;
    currency: "DOP" | "USD";
    paymentForm: "cash" | "financing" | null;
    paymentDetails: string | null;
  } | null = null;
  let leadHandoffError: string | undefined;
  const rawLeadId = params.lead_id;
  const rawQuoteId = params.quote_id;

  if (rawLeadId !== undefined || rawQuoteId !== undefined) {
    const leadId = typeof rawLeadId === "string" ? rawLeadId : "";
    const quoteId = typeof rawQuoteId === "string" ? rawQuoteId : "";
    if (!z.uuid().safeParse(leadId).success || !z.uuid().safeParse(quoteId).success) {
      leadHandoffError = "El enlace del prospecto o de la cotización no es válido.";
    } else {
      const [{ data: lead, error: leadError }, { data: quote, error: quoteError }] = await Promise.all([
        supabase.from("leads").select("id, dealer_id, name, phone, email, archived_at").eq("id", leadId).maybeSingle(),
        supabase.from("lead_vehicle_quotes").select("id, dealer_id, lead_id, vehicle_id, price, currency, valid_until, status, payment_form, payment_details").eq("id", quoteId).eq("lead_id", leadId).maybeSingle()
      ]);
      if (leadError || quoteError) {
        leadHandoffError = "No se pudo verificar el prospecto y su cotización.";
      } else {
        const rawVehicle = (vehicles ?? []).find((row) => row.id === quote?.vehicle_id);
        // En una unidad consignada el precio vigente es el pactado con el propietario.
        const consignment = rawVehicle?.status === "consigned"
          ? (await admin
            .from("consignments")
            .select("list_price, agreed_currency")
            .eq("dealer_id", session.profile.dealer_id!)
            .eq("vehicle_id", rawVehicle.id)
            .eq("status", "in")
            .maybeSingle()).data
          : null;
        const vehicle = rawVehicle ? quoteListPrice(rawVehicle, consignment) : undefined;
        const validation = validateLeadQuoteHandoff({
          dealerId: session.profile.dealer_id!,
          leadId,
          quoteId,
          today: santoDomingoDate(),
          lead,
          quote,
          vehicle: vehicle ? {
            id: vehicle.id,
            dealer_id: vehicle.dealer_id,
            status: vehicle.status,
            list_price: vehicle.list_price,
            list_currency: vehicle.list_currency
          } : null
        });
        if (!validation.ok) {
          leadHandoffError = validation.error;
        } else {
          leadHandoff = {
            leadId,
            quoteId,
            leadName: lead!.name,
            leadPhone: lead!.phone,
            leadEmail: lead!.email,
            vehicleId: validation.vehicleId,
            listPrice: validation.listPrice,
            currency: validation.currency,
            paymentForm: quote?.payment_form === "cash" || quote?.payment_form === "financing" ? quote.payment_form : null,
            paymentDetails: quote?.payment_details ?? null
          };
        }
      }
    }
  }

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
      <PageHeader
        title="Nueva orden de venta"
        description="Se crea en borrador; el vehículo queda reservado"
        backHref="/sales"
        backLabel="Volver a ventas"
      />
      <OrderForm
        customers={customers ?? []}
         vehicles={(vehicles ?? []).map((v) => ({
           id: v.id,
           label: `${reservedFor.has(v.id) ? `${saleVehicleLabel(v)} · Reservada para ${reservedFor.get(v.id)}` : saleVehicleLabel(v)}${openExits.has(v.id) ? openExitOptionSuffix(openExits.get(v.id)!) : ""}`,
           out_notice: openExits.has(v.id) ? openExitNotice(openExits.get(v.id)!) : null,
           status: v.status,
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
        tradeInVehicles={tradeInVehicles}
        ecfWarnings={ecfWarnings}
        saleFeeOriginRules={saleFeeOriginRules}
        saleFeePolicyReadError={Boolean(saleFeePolicyError || saleFeePolicyInvalid)}
        showSettingsLink={permissions.has("settings.view")}
        showNcfLink={permissions.has("ncf.view")}
        leadHandoff={leadHandoff}
        leadHandoffError={leadHandoffError}
      />
    </div>
  );
}
