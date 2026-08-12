import { renderToBuffer } from "@react-pdf/renderer";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { InvoicePdf } from "@/lib/pdf-documents";
import { documentFileName } from "@/lib/document-file-name";
import { fmtDate, formatCedula, formatRnc } from "@/lib/format";
import { NCF_DESCRIPTORS, resolveCustomer, resolveIssuer } from "@/lib/fiscal-document";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();
  const dealerId = session.profile.dealer_id!;
  const [{ data: invoice }, { data: dealer }] = await Promise.all([
    supabase.from("invoices").select("*, invoice_lines(*), sale_orders!invoices_order_id_fkey(*, customers(*))").eq("id", id).maybeSingle(),
    supabase.from("dealers").select("name, legal_name, rnc, issuer_document_type, issuer_document, address, phone, email, logo_url").eq("id", dealerId).maybeSingle()
  ]);
  if (!invoice || !dealer) return new Response("Factura no encontrada", { status: 404 });
  const order = invoice.sale_orders;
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
  const descriptor = NCF_DESCRIPTORS[invoice.ncf_type] ?? { code: invoice.ncf_type, title: "FACTURA", electronic: false as const };
  const issuer = resolveIssuer(invoice.issuer_snapshot, dealer);
  const buffer = await renderToBuffer(<InvoicePdf dealer={{ name: issuer.name, legalName: issuer.legal_name, rnc: issuer.rnc, documentType: issuer.document_type, document: issuer.document, address: issuer.address, phone: issuer.phone, email: issuer.email, logoUrl: dealer.logo_url }} title={descriptor.title} ncfType={descriptor.code} invoiceNo={invoice.invoice_no} ncf={invoice.ncf} issueDate={fmtDate(invoice.issue_date)} customerName={customerSnapshot.full_name} customerDoc={customerDoc} customerAddress={customerSnapshot.address} customerPhone={customerSnapshot.phone} currency={currency} lines={(invoice.invoice_lines ?? []).map((line) => ({ description: line.description, qty: line.qty, unitPrice: line.unit_price, itbis: line.itbis, itbisRate: line.itbis_rate, isExempt: line.is_exempt, amount: line.amount }))} subtotal={invoice.subtotal} itbis={invoice.itbis} total={invoice.total} order={order ? { downPayment: order.down_payment, financed: order.financed_amount, financingInstitution: order.financing_institution } : null} dueDate={invoice.due_date} paymentCondition={invoice.payment_condition} paymentMethod={invoice.payment_method} bankOriginDestination={invoice.bank_origin_destination ?? order?.bank_origin_destination ?? null} salesperson={invoice.salesperson_name} notes={invoice.notes} />);
  const filename = documentFileName(invoice.customer_name, invoice.invoice_no, "FACTURA");
  return new Response(new Uint8Array(buffer), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${filename}"`, "Cache-Control": "private, no-store" } });
}
