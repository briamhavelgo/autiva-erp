import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { DownloadPdfButton, PrintButton } from "@/components/print-button";
import { fmtDate, formatCedula, formatCurrencyLabel, formatPhoneList, formatRnc } from "@/lib/format";
import { CANCELLATION_TYPE_LABELS } from "@/lib/dgii-608-types";
import { NCF_DESCRIPTORS, resolveCustomer, resolveIssuer } from "@/lib/fiscal-document";
import { canEditModule } from "@/lib/permissions";
import { CancelInvoiceDialog } from "./cancel-invoice";
import { EcfActions } from "./ecf-panel";

function fmt(n: number | null | undefined, currency: string): string {
  if (n == null) return "-";
  return new Intl.NumberFormat("es-DO", {
    style: "currency",
    currency: currency === "USD" ? "USD" : "DOP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(n);
}

export const metadata = { title: "Factura" };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: invoice } = await supabase
    .from("invoices")
    .select("*, invoice_lines(*), sale_orders!invoices_order_id_fkey(*, customers(*), vehicles(*))")
    .eq("id", id)
    .maybeSingle();
  if (!invoice) notFound();

  const dealerId = session.profile.dealer_id!;
  const { data: dealer } = await supabase.from("dealers").select("name, legal_name, rnc, issuer_document_type, issuer_document, address, phone, email, logo_url").eq("id", dealerId).maybeSingle();

  const order = invoice.sale_orders;
  const customer = order?.customers ?? null;
  const customerSnapshot = resolveCustomer(invoice.customer_snapshot, customer);

  let docId: string | null = null;
  try {
    if (customerSnapshot.document_enc) docId = `${customerSnapshot.document_type === "cedula" ? "Cédula" : "RNC"}: ${decryptPii(customerSnapshot.document_enc)}`;
    else if (customer?.cedula_enc) docId = `Cédula: ${decryptPii(customer.cedula_enc)}`;
    else if (customer?.rnc_enc) docId = `RNC: ${decryptPii(customer.rnc_enc)}`;
  } catch {
    docId = null;
  }

  const currency = invoice.currency ?? order?.sale_currency ?? "DOP";
  const isEcf = /^E\d{2}\d{10}$/.test(invoice.ncf);
  const descriptor = NCF_DESCRIPTORS[invoice.ncf_type] ?? { code: invoice.ncf_type, title: "FACTURA", electronic: false as const };
  const descriptorTitle = isEcf ? `${descriptor.title} ELECTRÓNICA` : descriptor.title;
  const descriptorCode = isEcf ? invoice.ncf.slice(0, 3) : descriptor.code;
  const issuer = resolveIssuer(invoice.issuer_snapshot, dealer ?? {});

  const { data: transmission } = await supabase
    .from("ecf_transmissions")
    .select("id, encf, track_id, status, error, security_code, qr_url")
    .eq("invoice_id", id)
    .maybeSingle();

  let qrDataUrl: string | null = null;
  if (transmission?.qr_url) {
    try {
      qrDataUrl = await QRCode.toDataURL(transmission.qr_url, { margin: 1, width: 128 });
    } catch {
      qrDataUrl = null;
    }
  }

  return (
    <div className="print-page min-h-screen bg-muted/40 p-6">
      <div className="mx-auto max-w-3xl">
        {invoice.status === "cancelled" ? (
          <div className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive print:hidden">
            Comprobante anulado {invoice.cancelled_at ? `el ${fmtDate(invoice.cancelled_at.slice(0, 10))}` : ""} · {invoice.cancellation_type ? CANCELLATION_TYPE_LABELS[invoice.cancellation_type] ?? `Motivo ${invoice.cancellation_type}` : "—"}
            {invoice.cancellation_notes ? ` · ${invoice.cancellation_notes}` : ""}
          </div>
        ) : null}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground print:hidden">Vista previa de la factura — la PII se descifra solo para esta visualización.</p>
          <div className="flex flex-wrap items-center gap-2">
            <EcfActions invoiceId={id} transmission={transmission ?? null} />
            {invoice.status !== "cancelled" && canEditModule(session.profile.role, "ncf") ? <CancelInvoiceDialog invoiceId={id} ncf={invoice.ncf} /> : null}
            <PrintButton />
            <DownloadPdfButton href={`/api/invoices/${id}/pdf`} />
          </div>
        </div>

        <div className="paper-preview print-document rounded-lg border bg-white p-8 shadow-sm print:border-0 print:shadow-none text-black">
          <div className="flex items-center justify-between border-b-2 border-slate-800 pb-4">
            <div className="text-left">
              <h1 className="text-xl font-bold uppercase">{issuer.name || "Autiva"}</h1>
              <p className="text-sm">{issuer.legal_name}{issuer.document ? ` · ${issuer.document_type === "rnc" ? "RNC" : "Cédula"} ${issuer.document_type === "rnc" ? formatRnc(issuer.document) : formatCedula(issuer.document)}` : ""}</p>
              <p className="text-sm">{issuer.address}{issuer.phone ? ` · ${formatPhoneList(issuer.phone)}` : ""}</p>
              {issuer.email ? <p className="text-sm">{issuer.email}</p> : null}
            </div>
            {dealer?.logo_url ? (
              <img src={dealer.logo_url} alt="Logo" className="h-16 w-auto object-contain" />
            ) : null}
          </div>

           <h2 className="mt-4 text-center text-lg font-semibold">{descriptorTitle}</h2>
           <p className="mt-1 text-center font-mono text-sm">Tipo: {descriptorCode} · NCF: {invoice.ncf}</p>
           <p className="text-center text-sm">Moneda: {formatCurrencyLabel(invoice.currency)}</p>

          <div className="mt-6 grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="font-medium text-slate-500">Factura</p>
              <p>{invoice.invoice_no}</p>
              <p className="mt-1 font-medium text-slate-500">Fecha de emisión</p>
              <p>{fmtDate(invoice.issue_date)}</p>
            </div>
            <div className="text-right">
              <p className="font-medium text-slate-500">Cliente</p>
               <p>{customerSnapshot.full_name}</p>
               {docId ? <p>{docId}</p> : null}
               {customerSnapshot.address ? <p>{customerSnapshot.address}</p> : null}
               {customerSnapshot.phone ? <p>{formatPhoneList(customerSnapshot.phone)}</p> : null}
               {invoice.salesperson_name ? <p className="mt-1"><span className="font-medium text-slate-500">Vendedor:</span> {invoice.salesperson_name}</p> : null}
            </div>
          </div>

          <p className="mb-2 mt-6 text-xs text-slate-500 print:hidden sm:hidden">Desliza la tabla para consultar todas las columnas.</p>
          <div
            className="max-w-full overflow-x-auto print:overflow-visible"
            role="region"
            tabIndex={0}
            aria-label="Detalle de líneas de la factura. Desplázate horizontalmente para consultar todas las columnas."
          >
          <table className="w-full min-w-[32rem] border-collapse text-sm sm:min-w-full">
            <thead>
              <tr className="border-b border-slate-300 text-left text-slate-600">
                <th className="py-2">Descripción</th>
                <th className="py-2 text-center">Cant.</th>
                <th className="py-2 text-right">Precio</th>
                <th className="py-2 text-right">ITBIS</th>
                <th className="py-2 text-right">Total</th>
              </tr>
            </thead>
            <tbody>
              {invoice.invoice_lines?.map((line) => (
                <tr key={line.id} className="border-b border-slate-200 text-[12px]">
                  <td className="py-2">{line.description}</td>
                  <td className="py-2 text-center">{line.qty}</td>
                  <td className="py-2 text-right">{fmt(line.unit_price, currency)}</td>
                   <td className="py-2 text-right">{line.is_exempt ? `Exento · ${fmt(line.itbis, currency)}` : `${line.itbis_rate}% · ${fmt(line.itbis, currency)}`}</td>
                  <td className="py-2 text-right">{fmt(line.amount + line.itbis, currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-4 text-sm">
            <div className="space-y-1">
              {order ? (
                <>
                  <p className="flex justify-between"><span>CONDICIÓN</span><b>{invoice.payment_condition === "credit" ? "CRÉDITO" : "CONTADO"}</b></p>
                  <p className="flex justify-between"><span>MÉTODO</span><b>{invoice.payment_method ?? "-"}</b></p>
                  {invoice.bank_origin_destination ?? order.bank_origin_destination ? <p className="flex justify-between"><span>BANCO</span><b>{invoice.bank_origin_destination ?? order.bank_origin_destination}</b></p> : null}
                  {invoice.payment_condition === "credit" ? <><p className="flex justify-between"><span>INICIAL</span><b>{fmt(order.down_payment, currency)}</b></p><p className="flex justify-between"><span>MONTO A FINANCIAR</span><b>{fmt(order.financed_amount, currency)}</b></p><p className="flex justify-between"><span>INSTITUCIÓN</span><b>{order.financing_institution ?? "-"}</b></p></> : null}
                  <p className="flex justify-between"><span>VENCIMIENTO</span><b>{fmtDate(invoice.due_date)}</b></p>
                </>
              ) : null}
            </div>
            <div className="space-y-1 text-right">
              <p className="flex justify-between"><span>SubTotal</span><span>{fmt(invoice.subtotal, currency)}</span></p>
              <p className="flex justify-between"><span>ITBIS</span><span>{fmt(invoice.itbis, currency)}</span></p>
              <p className="flex justify-between border-t border-slate-300 pt-1 text-base font-bold"><span>Total</span><span>{fmt(invoice.total, currency)}</span></p>
           </div>
          </div>
          {invoice.notes ? <p className="mt-5 border-t pt-3 text-sm"><span className="font-medium">Notas:</span> {invoice.notes}</p> : null}

          {transmission?.qr_url && qrDataUrl ? (
            <div className="mt-5 flex items-start gap-4 border-t pt-4">
              <img src={qrDataUrl} alt="Código QR e-CF" className="h-24 w-24" />
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold">COMPROBANTE FISCAL ELECTRÓNICO (e-CF)</p>
                <p>e-NCF: {transmission.encf}</p>
                {transmission.security_code ? <p>Código de seguridad: {transmission.security_code}</p> : null}
                {transmission.track_id ? <p>Track ID: {transmission.track_id}</p> : null}
                <p>Verifique este comprobante en dgii.gov.do escaneando el código QR.</p>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
