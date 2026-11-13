import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { PurchasesClient } from "./purchases-client";

export default async function PurchasesPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const [{ data: suppliers }, { data: orders }, { data: auctions }, { data: consignments }, { data: vehicles }] = await Promise.all([
    supabase.from("suppliers").select("*").order("name"),
    supabase.from("purchase_orders").select("*, suppliers(name)").order("created_at", { ascending: false }).limit(50),
    supabase.from("auctions").select("*").order("created_at", { ascending: false }).limit(50),
    supabase.from("consignments").select("*, vehicles(make, model, year)").order("created_at", { ascending: false }).limit(50),
    supabase.from("vehicles").select("id, stock_no, make, model, year").in("status", ["available", "in_stock", "in_transit"])
  ]);

  const consignmentIds = (consignments ?? []).map((c) => c.id);
  const { data: settlements } = consignmentIds.length
    ? await supabase
        .from("consignment_settlements")
        .select("id, consignment_id, currency, sale_amount, commission_amount, owner_amount, status")
        .in("consignment_id", consignmentIds)
        .neq("status", "void")
    : { data: [] };
  const settlementByConsignment = new Map((settlements ?? []).map((s) => [s.consignment_id, s]));

  const vehicleOptions = (vehicles ?? []).map((v) => ({ id: v.id, label: `${v.stock_no} · ${v.make} ${v.model} ${v.year ?? ""}` }));

  return (
    <div>
      <PageHeader title="Compras y subastas" description="Órdenes de compra, Copart/Manheim y consignaciones" />
      <PurchasesClient
        role={session.profile.role}
        orders={(orders ?? []).map((o) => ({
          id: o.id,
          po_no: o.po_no,
          supplier_id: o.supplier_id,
          supplier: o.suppliers?.name ?? null,
          placed_at: o.placed_at,
          subtotal: o.subtotal,
          itbis: o.itbis,
          total: o.total,
          currency: o.currency,
          dealer_invoice_no: o.dealer_invoice_no,
          notes: o.notes,
          status: o.status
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
           country_code: s.country_code
        }))}
        vehicleOptions={vehicleOptions}
      />
    </div>
  );
}
