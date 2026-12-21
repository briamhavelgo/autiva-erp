import { renderToBuffer } from "@react-pdf/renderer";
import { getPermissions } from "@/lib/user-permissions";
import QRCode from "qrcode";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { InvoicePdf } from "@/lib/pdf-documents";
import { documentFileName } from "@/lib/document-file-name";
import { fmtDate, formatCedula, formatRnc } from "@/lib/format";
import { NCF_DESCRIPTORS, resolveCustomer, resolveIssuer } from "@/lib/fiscal-document";
import { exchangeRateSourceLabel, resolveInvoiceExchangeRate } from "@/lib/exchange-rate-meta";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("ncf.view") && !permissions.has("sales.view")) {
    return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  const supabase = await createSupabaseServerClient();
  const dealerId = session.profile.dealer_id!;
  const [{ data: invoice }, { data: dealer }, { data: transmission }] = await Promise.all([
    supabase.from("invoices").select("*, invoice_lines(*), sale_orders!invoices_order_id_fkey(*, customers!sale_orders_same_dealer_customer_fkey(*))").eq("id", id).eq("dealer_id", dealerId).maybeSingle(),
    supabase.from("dealers").select("name, legal_name, rnc, issuer_document_type, issuer_document, address, phone, email, logo_url").eq("id", dealerId).maybeSingle(),
    supabase.from("ecf_transmissions").select("encf, track_id, security_code, qr_url").eq("invoice_id", id).eq("dealer_id", dealerId).maybeSingle()
  ]);
  if (!invoice || !dealer) return new Response("Factura no encontrada", { status: 404 });
  const order = invoice.sale_orders;
  const { data: tradeIn } = order
    ? await supabase
      .from("sale_trade_ins")
      .select("vehicle_id, applied_amount")
      .eq("dealer_id", dealerId)
      .eq("sale_order_id", order.id)
      .eq("status", "active")
      .maybeSingle()
    : { data: null };
  const { data: tradeInVehicle } = tradeIn?.vehicle_id
    ? await supabase
      .from("vehicles")
      .select("make, model, year, stock_no, vin")
      .eq("id", tradeIn.vehicle_id)
      .eq("dealer_id", dealerId)
      .maybeSingle()
    : { data: null };
  const tradeInAmount = Number(tradeIn?.applied_amount ?? order?.trade_in_amount ?? 0);
  const tradeInProp = tradeInAmount > 0
    ? {
        amount: tradeInAmount,
        vehicleLabel: tradeInVehicle
          ? `${tradeInVehicle.make} ${tradeInVehicle.model} ${tradeInVehicle.year}${tradeInVehicle.stock_no ? ` · Stock ${tradeInVehicle.stock_no}` : ""}${tradeInVehicle.vin ? ` · VIN ${tradeInVehicle.vin}` : ""}`
          : null
      }
    : null;
  const customer = order?.customers;
  const customerSnapshot = resolveCustomer(invoice.customer_snapshot, customer);
  let customerDoc: string | null = null;
  try {
    if (customerSnapshot.document_enc) {
      const document = decryptPii(customerSnapshot.document_enc);
      customerDoc = `${customerSnapshot.document_type === "cedula" ? "Cédula" : "RNC"}: ${customerSnapshot.document_type === "cedula" ? formatCedula(document) : formatRnc(document)}`;
    } else if (customer?.cedula_enc) customerDoc = `Cédula: ${formatCedula(decryptPii(customer.cedula_enc))}`;
    else if (customer?.rnc_enc) customerDoc = `RNC: ${formatRnc(decryptPii(customer.rnc_enc))}`;
  } catch { customerDoc = null; }
  const currency = invoice.currency ?? order?.sale_currency ?? "DOP";
  const exchangeSnapshot = resolveInvoiceExchangeRate(invoice, order, currency);
  const exchangeRate = exchangeSnapshot.rate;
  const qrDataUrl = transmission?.qr_url
    ? await QRCode.toDataURL(transmission.qr_url, { margin: 1, width: 128 })
    : null;
  const descriptor = NCF_DESCRIPTORS[invoice.ncf_type] ?? { code: invoice.ncf_type, title: "FACTURA", electronic: false as const };
  const isEcf = /^E\d{2}\d{10}$/.test(invoice.ncf);
  const issuer = resolveIssuer(invoice.issuer_snapshot, dealer);
  const buffer = await renderToBuffer(<InvoicePdf dealer={{ name: issuer.name, legalName: issuer.legal_name, rnc: issuer.rnc, documentType: issuer.document_type, document: issuer.document, address: issuer.address, phone: issuer.phone, email: issuer.email, logoUrl: dealer.logo_url }} title={isEcf ? `${descriptor.title} ELECTRÓNICA` : descriptor.title} ncfType={isEcf ? invoice.ncf.slice(0, 3) : descriptor.code} invoiceNo={invoice.invoice_no} ncf={invoice.ncf} issueDate={fmtDate(invoice.issue_date)} customerName={customerSnapshot.full_name} customerDoc={customerDoc} customerAddress={customerSnapshot.address} customerPhone={customerSnapshot.phone} currency={currency} exchangeRate={exchangeRate} exchangeRateDate={exchangeSnapshot.date ? fmtDate(exchangeSnapshot.date) : null} exchangeRateSource={exchangeSnapshot.source ? exchangeRateSourceLabel(exchangeSnapshot.source) : null} lines={(invoice.invoice_lines ?? []).map((line) => ({ description: line.description, qty: line.qty, unitPrice: line.unit_price, itbis: line.itbis, itbisRate: line.itbis_rate, isExempt: line.is_exempt, amount: line.amount }))} subtotal={invoice.subtotal} itbis={invoice.itbis} total={invoice.total} order={order ? { downPayment: order.down_payment, financed: order.financed_amount, financingInstitution: order.financing_institution } : null} dueDate={invoice.due_date} paymentCondition={invoice.payment_condition} paymentMethod={invoice.payment_method} bankOriginDestination={invoice.bank_origin_destination ?? order?.bank_origin_destination ?? null} salesperson={invoice.salesperson_name} notes={invoice.notes} tradeIn={tradeInProp} ecf={qrDataUrl && transmission ? { qrDataUrl, securityCode: transmission.security_code, trackId: transmission.track_id, encf: transmission.encf } : null} />);
  const filename = documentFileName(invoice.customer_name, invoice.invoice_no, "FACTURA");
  return new Response(new Uint8Array(buffer), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store" } });
}
