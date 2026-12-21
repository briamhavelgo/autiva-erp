import { requireActiveDealer } from "@autiva/auth";
import { getPermissions } from "@/lib/user-permissions";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { PageHeader } from "@/components/page-header";
import { PurchasesClient } from "./purchases-client";

export default async function PurchasesPage() {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const supabase = await createSupabaseServerClient();

  const [{ data: suppliers }, { data: orders }, { data: auctions }, { data: consignments }, { data: vehicles }] = await Promise.all([
    supabase.from("suppliers").select("*").order("name"),
    supabase.from("purchase_orders").select("*, suppliers(name)").order("created_at", { ascending: false }).limit(50),
    supabase.from("auctions").select("*").order("created_at", { ascending: false }).limit(50),
    supabase.from("consignments").select("*, vehicles(make, model, year)").order("created_at", { ascending: false }).limit(50),
    supabase.from("vehicles").select("id, stock_no, make, model, year").in("status", ["available", "in_stock", "in_transit"])
  ]);
  const orderIds = (orders ?? []).map((order) => order.id);
  const { data: supportDocuments } = orderIds.length
    ? await supabase.from("purchase_order_support_documents")
      .select("id, purchase_order_id, support_type, reference, status, created_at, void_reason")
      .eq("dealer_id", session.dealer!.id)
      .in("purchase_order_id", orderIds)
      .order("created_at", { ascending: false })
    : { data: [] };
  // Las órdenes de recepción por permuta las crea el sistema: se rotulan con la orden de venta.
  const { data: tradeIns } = orderIds.length
    ? await supabase.from("sale_trade_ins")
      .select("purchase_order_id, sale_orders(order_no)")
      .eq("dealer_id", session.dealer!.id)
      .in("purchase_order_id", orderIds)
    : { data: [] };
  const tradeInOrderNoByPurchase = new Map(
    (tradeIns ?? []).map((tradeIn) => [tradeIn.purchase_order_id, tradeIn.sale_orders?.order_no ?? null])
  );
  const supportsByOrder = new Map<string, NonNullable<typeof supportDocuments>[number][]>();
  for (const support of supportDocuments ?? []) {
    const documents = supportsByOrder.get(support.purchase_order_id) ?? [];
    documents.push(support);
    supportsByOrder.set(support.purchase_order_id, documents);
  }

  const consignmentIds = (consignments ?? []).map((c) => c.id);
  const { data: settlements } = consignmentIds.length
    ? await supabase
        .from("consignment_settlements")
        .select("id, consignment_id, currency, sale_amount, commission_amount, owner_amount, status")
        .in("consignment_id", consignmentIds)
        .neq("status", "void")
    : { data: [] };
  const settlementIds = (settlements ?? []).map((s) => s.id);
  const { data: settlementPayments } = settlementIds.length
    ? await supabase
        .from("consignment_settlement_payments")
        .select("id, settlement_id, amount, payment_date, method, cash_box_id, status, note, void_reason")
        .in("settlement_id", settlementIds)
        .order("created_at")
    : { data: [] };
  const paymentsBySettlement = new Map<string, NonNullable<typeof settlementPayments>>();
  for (const p of settlementPayments ?? []) {
    paymentsBySettlement.set(p.settlement_id, [...(paymentsBySettlement.get(p.settlement_id) ?? []), p]);
  }
  const settlementByConsignment = new Map(
    (settlements ?? []).map((s) => [s.consignment_id, { ...s, payments: paymentsBySettlement.get(s.id) ?? [] }])
  );

  // Finanzas puede no leer cajas ni bancos por RLS: se leen con el cliente de servicio, acotadas al dealer.
  const canPay = permissions.has("finance.consignment_settlements");
  const dealerId = session.profile.dealer_id!;
  const admin = canPay ? createSupabaseAdminClient() : null;
  const [{ data: cashBoxes }, { data: bankAccounts }] = admin
    ? await Promise.all([
        admin.from("cash_boxes").select("id, name, currency, open_at, closed_at").eq("dealer_id", dealerId).eq("is_active", true),
        admin.from("bank_accounts").select("id, name, currency").eq("dealer_id", dealerId).eq("is_active", true)
      ])
    : [{ data: [] }, { data: [] }];
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo" }).format(new Date());

  const vehicleOptions = (vehicles ?? []).map((v) => ({ id: v.id, label: `${v.stock_no} · ${v.make} ${v.model} ${v.year ?? ""}` }));

  return (
    <div>
      <PageHeader title="Compras y subastas" description="Órdenes de compra, Copart/Manheim y consignaciones" />
      <PurchasesClient
        role={session.profile.role}
        orders={(orders ?? []).map((o) => ({
          id: o.id,
          po_no: o.po_no,
          tradeInOrderNo: tradeInOrderNoByPurchase.get(o.id) ?? null,
          supplier_id: o.supplier_id,
          supplier: o.suppliers?.name ?? null,
          placed_at: o.placed_at,
          subtotal: o.subtotal,
          itbis: o.itbis,
          total: o.total,
          currency: o.currency,
          dealer_invoice_no: o.dealer_invoice_no,
          notes: o.notes,
          status: o.status,
          supportDocuments: supportsByOrder.get(o.id) ?? []
        }))}
        auctions={(auctions ?? []).map((a) => ({
          id: a.id,
          venue: a.venue,
          lot_number: a.lot_number,
          auction_date: a.auction_date,
          bid_amount: a.bid_amount,
          currency: a.currency,
          status: a.status
        }))}
        consignments={(consignments ?? []).map((c) => ({
          id: c.id,
          vehicle: c.vehicles ? `${c.vehicles.make} ${c.vehicles.model} ${c.vehicles.year ?? ""}` : "-",
          owner_name: c.owner_name,
          owner_phone: c.owner_phone,
          received_at: c.received_at,
          agreed_amount: c.agreed_amount,
          agreed_currency: c.agreed_currency,
          list_price: c.list_price,
          contract_ref: c.contract_ref,
          sell_by: c.sell_by,
          notes: c.notes,
          commission_rate: c.commission_rate,
          status: c.status,
          settlement: settlementByConsignment.get(c.id) ?? null
        }))}
        suppliers={(suppliers ?? []).map((s) => ({
          id: s.id,
          name: s.name,
          rnc: s.rnc,
          phone: s.phone,
          email: s.email,
           is_auction: s.is_auction,
           is_dealer: s.is_dealer,
           is_foreign: s.is_foreign,
           country_code: s.country_code,
           is_active: s.is_active
        }))}
        vehicleOptions={vehicleOptions}
        cashBoxes={(cashBoxes ?? []).filter((b) => "open_at" in b && b.open_at && !b.closed_at).map((b) => ({ id: b.id, name: b.name, currency: b.currency }))}
        bankAccounts={(bankAccounts ?? []).map((b) => ({ id: b.id, name: b.name, currency: b.currency }))}
        today={today}
      />
    </div>
  );
}
