import { renderToBuffer } from "@react-pdf/renderer";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { ContractPdf } from "@/lib/pdf-documents";
import { documentFileName } from "@/lib/document-file-name";
import { fmtDate, fmtMoney } from "@/lib/format";
import { canViewModule } from "@/lib/permissions";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "sales")) {
    return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  const supabase = await createSupabaseServerClient();
  const dealerId = session.profile.dealer_id!;
  const [{ data: order }, { data: dealer }] = await Promise.all([
    supabase.from("sale_orders").select("*, customers!sale_orders_same_dealer_customer_fkey(*), vehicles!sale_orders_same_dealer_vehicle_fkey(*), profiles!sale_orders_salesperson_id_fkey(full_name)").eq("id", orderId).eq("dealer_id", dealerId).maybeSingle(),
    supabase.from("dealers").select("name, legal_name, rnc, address, phone, email, logo_url").eq("id", dealerId).maybeSingle()
  ]);
  if (!order || !dealer) return new Response("Contrato no encontrado", { status: 404 });
  let cedula: string | null = null;
  let rnc: string | null = null;
  try {
    if (order.customers?.cedula_enc) cedula = decryptPii(order.customers.cedula_enc);
    if (order.customers?.rnc_enc) rnc = decryptPii(order.customers.rnc_enc);
  } catch { cedula = null; rnc = null; }
  const currency = order.sale_currency;
  const fees = [
    Number(order.placa_amount ?? 0) > 0 ? { label: "Primera Placa", amount: fmtMoney(order.placa_amount, currency) } : null,
    Number(order.marbete_amount ?? 0) > 0 ? { label: "Marbete", amount: fmtMoney(order.marbete_amount, currency) } : null,
    Number(order.co2_amount ?? 0) > 0 ? { label: "Emisiones CO2", amount: fmtMoney(order.co2_amount, currency) } : null
  ].filter((fee): fee is { label: string; amount: string } => fee !== null);
  const customerName = order.customers?.full_name ?? "Cliente";
  const buffer = await renderToBuffer(<ContractPdf dealer={{ name: dealer.name, legalName: dealer.legal_name, rnc: dealer.rnc, address: dealer.address, phone: dealer.phone, email: dealer.email, logoUrl: dealer.logo_url }} orderNo={order.order_no} date={fmtDate(order.sale_date)} customer={{ fullName: customerName, document: cedula ? `Cédula No. ${cedula}` : rnc ? `RNC No. ${rnc}` : "", address: order.customers?.address ?? null }} vehicle={{ make: order.vehicles?.make ?? "", model: order.vehicles?.model ?? "", year: order.vehicles?.year ?? null, vin: order.vehicles?.vin ?? "", stockNo: order.vehicles?.stock_no ?? "", color: order.vehicles?.color ?? null, mileage: order.vehicles?.mileage ?? 0 }} price={fmtMoney(order.sale_price, currency)} currency={currency} downPayment={fmtMoney(order.down_payment, currency)} bankFinanced={fmtMoney(Math.max(0, Number(order.financed_amount) - Number(order.dealer_financed_amount ?? 0)), currency)} term={order.term_months} rate={order.interest_rate} dealerFinanced={fmtMoney(order.dealer_financed_amount ?? 0, currency)} dealerTerm={order.dealer_term_months ?? 0} dealerRate={order.dealer_interest_rate ?? 0} fees={fees} financingInstitution={order.financing_institution ?? null} salesperson={order.profiles?.full_name ?? null} />);
  const filename = documentFileName(customerName, order.order_no, "CONTRATO");
  return new Response(new Uint8Array(buffer), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store" } });
}
