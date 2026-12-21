import { requireActiveDealer } from "@autiva/auth";
import { getPermissions } from "@/lib/user-permissions";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { NCF_DESCRIPTORS, resolveCustomer, resolveIssuer } from "@/lib/fiscal-document";
import { validateFiscalInvoice } from "@/lib/fiscal-accounting-validation";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("ncf.view") && !permissions.has("sales.view")) {
    return Response.json({ error: "Factura no encontrada" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
  const supabase = await createSupabaseServerClient();
  const dealerId = session.profile.dealer_id!;
  const [{ data: invoice }, { data: dealer }] = await Promise.all([
    supabase.from("invoices").select("*, invoice_lines(*), sale_orders!invoices_order_id_fkey(*, customers!sale_orders_same_dealer_customer_fkey(*), profiles!sale_orders_salesperson_id_fkey(full_name))").eq("id", id).maybeSingle(),
    supabase.from("dealers").select("name, legal_name, rnc, issuer_document_type, issuer_document, address, phone, email").eq("id", dealerId).maybeSingle()
  ]);
  if (!invoice || !dealer) return Response.json({ error: "Factura no encontrada" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });

  const { data: transmission } = await supabase
    .from("ecf_transmissions")
    .select("security_code, sent_at, qr_url")
    .eq("invoice_id", id)
    .maybeSingle();

  const order = invoice.sale_orders;
  const customer = resolveCustomer(invoice.customer_snapshot, order?.customers);
  let customerDocument: string | null = null;
  try {
    if (customer.document_enc) customerDocument = decryptPii(customer.document_enc);
  } catch {
    customerDocument = null;
  }
  const issuer = resolveIssuer(invoice.issuer_snapshot, dealer);
  const descriptor = NCF_DESCRIPTORS[invoice.ncf_type] ?? { code: invoice.ncf_type, title: "FACTURA", electronic: false as const };
  const report = validateFiscalInvoice({
    emisor: { name: issuer.name, legal_name: issuer.legal_name, document_type: issuer.document_type, document: issuer.document, address: issuer.address, phone: issuer.phone, email: issuer.email },
    comprobante: { type: descriptor.code, title: descriptor.title, ncf: invoice.ncf },
    cliente: { name: customer.full_name, document_type: customer.document_type, document: customerDocument, address: customer.address, phone: customer.phone },
    fecha_emision: invoice.issue_date,
    fecha_vencimiento: invoice.due_date,
    condicion_pago: invoice.payment_condition,
    metodo_pago: { type: invoice.payment_method, bank_origin_destination: invoice.bank_origin_destination ?? order?.bank_origin_destination },
    monto_inicial: order?.down_payment,
    monto_financiar: order?.financed_amount,
    entidad_financiera: order?.financing_institution,
    moneda: invoice.currency,
    exchange_rate: invoice.exchange_rate ?? order?.exchange_rate,
    total: invoice.total,
    lineas: (invoice.invoice_lines ?? []).map((line) => ({ qty: line.qty, unit_price: line.unit_price, amount: line.amount, itbis: line.itbis, itbis_rate: line.itbis_rate, is_exempt: line.is_exempt, description: line.description })),
    ecf: transmission ? { security_code: transmission.security_code, signed_at: transmission.sent_at, qr: transmission.qr_url } : null
  });

  return Response.json(report, { headers: { "Cache-Control": "private, no-store" } });
}
