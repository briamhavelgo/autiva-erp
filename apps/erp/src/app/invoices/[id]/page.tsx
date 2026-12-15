import Image from "next/image";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { DownloadPdfButton, PrintButton } from "@/components/print-button";
import { fmtDate, formatCedula, formatCurrencyLabel, formatPhoneList, formatRnc } from "@/lib/format";
import { CANCELLATION_TYPE_LABELS } from "@/lib/dgii-608-types";
import { ecfInvoiceTotalInDop } from "@/lib/ecf";
import { NCF_DESCRIPTORS, resolveCustomer, resolveIssuer } from "@/lib/fiscal-document";
import { exchangeRateSourceLabel, resolveInvoiceExchangeRate } from "@/lib/exchange-rate-meta";
import { canEditModule, canViewModule } from "@/lib/permissions";
import { AdjustmentsPanel } from "./adjustments-panel";
import { CancelInvoiceDialog } from "./cancel-invoice";
import { EcfActions } from "./ecf-panel";
import { JournalEntryPanel } from "@/components/accounting/journal-entry-panel";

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
  if (!canViewModule(session.profile.role, "ncf") && !canViewModule(session.profile.role, "sales")) notFound();
  const supabase = await createSupabaseServerClient();

  const { data: invoice } = await supabase
    .from("invoices")
    .select(`*, invoice_lines(*), sale_orders!invoices_order_id_fkey(*, customers!sale_orders_same_dealer_customer_fkey(*), vehicles!sale_orders_same_dealer_vehicle_fkey(id, dealer_id, branch_id, stock_no, vin, make, model, year, color, mileage, engine, transmission, status, source, lot_number, co2_g_km, list_price, list_currency, acquired_at, arrived_at, location, description, created_at, updated_at, photos))`)
    .eq("id", id)
    .maybeSingle();
  if (!invoice) notFound();

  const dealerId = session.profile.dealer_id!;
  const { data: dealer } = await supabase.from("dealers").select("name, legal_name, rnc, issuer_document_type, issuer_document, address, phone, email, logo_url").eq("id", dealerId).maybeSingle();

  const order = invoice.sale_orders;
  const feeBreakdown = Array.isArray(invoice.fee_breakdown)
    ? invoice.fee_breakdown as Array<{ concept: string; amount: number | string; currency: string; mode: string }>
    : [];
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
  const exchangeSnapshot = resolveInvoiceExchangeRate(invoice, order, currency);
  const exchangeRate = exchangeSnapshot.rate;
  // Mismo redondeo por grupo que el XML e-CF: el total impreso debe coincidir con el QR/XML.
  const fiscalLines = (invoice.invoice_lines ?? []).map((line) => ({
    amount: Number(line.amount),
    itbis: Number(line.itbis),
    itbisRate: Number(line.itbis_rate),
    isExempt: Boolean(line.is_exempt)
  }));
  const isEcf = /^E\d{2}\d{10}$/.test(invoice.ncf);
  const descriptor = NCF_DESCRIPTORS[invoice.ncf_type] ?? { code: invoice.ncf_type, title: "FACTURA", electronic: false as const };
  const descriptorTitle = isEcf ? `${descriptor.title} ELECTRÓNICA` : descriptor.title;
  const descriptorCode = isEcf ? invoice.ncf.slice(0, 3) : descriptor.code;
  const issuer = resolveIssuer(invoice.issuer_snapshot, dealer ?? {});

  const { data: tradeIn } = order
    ? await supabase
      .from("sale_trade_ins")
      .select("vehicle_id, agreed_value, currency, applied_amount")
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
  const tradeInVehicleLabel = tradeInVehicle
    ? `${tradeInVehicle.make} ${tradeInVehicle.model} ${tradeInVehicle.year}${tradeInVehicle.stock_no ? ` · Stock ${tradeInVehicle.stock_no}` : ""}${tradeInVehicle.vin ? ` · VIN ${tradeInVehicle.vin}` : ""}`
    : null;

  const { data: transmission } = await supabase
    .from("ecf_transmissions")
    .select("id, encf, track_id, status, error, security_code, qr_url, signed_xml, attempts, sent_at, dgii_response, response_received_at, response_sha256")
    .eq("invoice_id", id)
    .maybeSingle();

  const { data: rfceTransmission } = await supabase
    .from("ecf_rfce_transmissions")
    .select("encf, status, signed_xml, last_error, attempts, sent_at, dgii_response, response_received_at, response_sha256")
    .eq("invoice_id", id)
    .maybeSingle();

  const { data: ecfAnnulment } = await supabase
    .from("ecf_annulments")
    .select("status, error")
    .eq("invoice_id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();

  const { data: adjustments } = await supabase
    .from("ecf_adjustments")
    .select("id, ecf_type, modification_code, reason, status, amount, itbis, total, currency, encf, error, applied_at, created_at")
    .eq("original_invoice_id", id)
    .order("created_at", { ascending: false });

  const adjustmentList = (adjustments ?? []).map((adjustment) => ({
    id: adjustment.id,
    ecf_type: adjustment.ecf_type,
    modification_code: adjustment.modification_code,
    reason: adjustment.reason,
    status: adjustment.status,
    amount: Number(adjustment.amount),
    itbis: Number(adjustment.itbis),
    total: Number(adjustment.total),
    currency: adjustment.currency,
    encf: adjustment.encf,
    error: adjustment.error,
    applied_at: adjustment.applied_at,
    created_at: adjustment.created_at
  }));

  // Solo las facturas E31/E32 aceptadas por DGII (o vía RFCE) pueden originar notas E33/E34.
  const acceptedByDgii = ["accepted", "accepted_conditional"].includes(transmission?.status ?? "") ||
    ["accepted", "accepted_conditional"].includes(rfceTransmission?.status ?? "");
  const canCreateAdjustment = invoice.status !== "cancelled" &&
    /^E3[12]\d{10}$/.test(invoice.ncf) &&
    acceptedByDgii &&
    canEditModule(session.profile.role, "ncf");
  // ANECF is allowed only before any DGII submission or while finishing an accepted local operation.
  const hasUntouchedEcfTransmission = Boolean(transmission &&
    ["pending", "signed", "not_sent", "error"].includes(transmission.status) &&
    transmission.attempts === 0 && transmission.track_id === null && transmission.sent_at === null &&
    transmission.dgii_response === null && transmission.response_received_at === null && transmission.response_sha256 === null);
  const hasUntouchedRfceTransmission = !rfceTransmission || (
    ["pending", "signed", "not_sent", "error"].includes(rfceTransmission.status) &&
    rfceTransmission.attempts === 0 && rfceTransmission.sent_at === null &&
    rfceTransmission.dgii_response === null && rfceTransmission.response_received_at === null && rfceTransmission.response_sha256 === null);
  const anecfMayResume = ecfAnnulment?.status === "prepared" || ecfAnnulment?.status === "accepted";
  const canCancelEcfInvoice = isEcf && invoice.status !== "cancelled" &&
    /^E(31|32)\d{10}$/.test(invoice.ncf) &&
    canEditModule(session.profile.role, "ncf") &&
    !adjustmentList.some((adjustment) => adjustment.status !== "cancelled") &&
    (anecfMayResume || (!ecfAnnulment && hasUntouchedEcfTransmission)) &&
    (anecfMayResume || hasUntouchedRfceTransmission);

  const transmissionView = transmission
    ? {
        id: transmission.id,
        encf: transmission.encf,
        track_id: transmission.track_id,
        status: transmission.status,
        error: transmission.error,
        has_signed_xml: Boolean(transmission.signed_xml)
      }
    : null;

  let qrDataUrl: string | null = null;
  if (transmission?.qr_url) {
    try {
      qrDataUrl = await QRCode.toDataURL(transmission.qr_url, { margin: 1, width: 128 });
    } catch {
      qrDataUrl = null;
    }
  }

  return (
    <main className="print-page min-h-screen bg-muted/40 p-6" aria-label="Factura imprimible">
      <div className="mx-auto max-w-3xl">
        {invoice.status === "cancelled" ? (
          <div className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive print:hidden">
            Comprobante anulado {invoice.cancelled_at ? `el ${fmtDate(invoice.cancelled_at.slice(0, 10))}` : ""} · {invoice.cancellation_type ? CANCELLATION_TYPE_LABELS[invoice.cancellation_type] ?? `Motivo ${invoice.cancellation_type}` : "—"}
            {invoice.cancellation_notes ? ` · ${invoice.cancellation_notes}` : ""}
          </div>
        ) : null}
        {ecfAnnulment && ["sending", "unknown"].includes(ecfAnnulment.status) ? (
          <div className="mb-4 rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning print:hidden">
            La solicitud ANECF esta en curso o su resultado es incierto. No la reenvies; verifica el e-NCF en DGII/OFV antes de registrar otra accion.
            {ecfAnnulment.error ? <p className="mt-1">{ecfAnnulment.error}</p> : null}
          </div>
        ) : null}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground print:hidden">Vista previa de la factura — la PII se descifra solo para esta visualización.</p>
          <div className="flex flex-wrap items-center gap-2">
            <EcfActions invoiceId={id} transmission={transmissionView} rfceTransmission={rfceTransmission ?? null} />
            {(!isEcf || canCancelEcfInvoice) && invoice.status !== "cancelled" && canEditModule(session.profile.role, "ncf") ? <CancelInvoiceDialog invoiceId={id} ncf={invoice.ncf} /> : null}
            <PrintButton />
            <DownloadPdfButton href={`/api/invoices/${id}/pdf`} />
          </div>
        </div>

        {adjustmentList.length > 0 || canCreateAdjustment ? (
          <AdjustmentsPanel invoiceId={id} adjustments={adjustmentList} canCreate={canCreateAdjustment} />
        ) : null}

        <div className="print:hidden">
          <JournalEntryPanel
            sources={[
              { sourceType: "invoice_revenue", sourceId: invoice.id },
              { sourceType: "invoice_cost", sourceId: invoice.id }
            ]}
            journalHref="/accounting/journal"
          />
        </div>

        <article className="paper-preview print-document rounded-lg border bg-white p-8 text-black shadow-sm print:border-0 print:shadow-none" aria-label={`${descriptorTitle} ${invoice.ncf}`}>
          <div className="flex items-center justify-between border-b-2 border-slate-800 pb-4">
            <div className="text-left">
              <h1 className="text-xl font-bold uppercase">{issuer.name || "Autiva"}</h1>
              <p className="text-sm">{issuer.legal_name}{issuer.document ? ` · ${issuer.document_type === "rnc" ? "RNC" : "Cédula"} ${issuer.document_type === "rnc" ? formatRnc(issuer.document) : formatCedula(issuer.document)}` : ""}</p>
              <p className="text-sm">{issuer.address}{issuer.phone ? ` · ${formatPhoneList(issuer.phone)}` : ""}</p>
              {issuer.email ? <p className="text-sm">{issuer.email}</p> : null}
            </div>
            {dealer?.logo_url ? (
              <div className="flex h-16 max-w-[160px] shrink-0 items-center justify-end">
                <Image
                  src={dealer.logo_url}
                  alt="Logo"
                  width={0}
                  height={0}
                  sizes="160px"
                  style={{ height: "100%", width: "auto" }}
                  className="max-h-full max-w-full object-contain object-right"
                />
              </div>
            ) : null}
          </div>

           <h2 className="mt-4 text-center text-lg font-semibold">{descriptorTitle}</h2>
           <p className="mt-1 text-center font-mono text-sm">Tipo: {descriptorCode} · NCF: {invoice.ncf}</p>
           <p className="text-center text-sm">Moneda: {formatCurrencyLabel(invoice.currency)}</p>
           {currency === "USD" && exchangeRate && exchangeRate > 0 ? (
             <p className="text-center text-xs text-slate-600">
               Tasa fiscal: {exchangeRate.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 6 })} DOP/USD · Total equivalente: {fmt(ecfInvoiceTotalInDop(fiscalLines, currency, exchangeRate), "DOP")}
             </p>
           ) : null}
           {currency === "USD" && exchangeRate && exchangeRate > 0 ? (
             <p className="text-center text-xs text-slate-600">
               Fecha de la tasa: {exchangeSnapshot.date ? fmtDate(exchangeSnapshot.date) : "no registrada"} · Fuente: {exchangeSnapshot.source ? exchangeRateSourceLabel(exchangeSnapshot.source) : "no registrada"}
               {exchangeSnapshot.fromInvoice ? "" : " (factura anterior al registro de fecha y fuente; se muestra la tasa de la orden)"}
             </p>
           ) : null}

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
            className="max-w-full overflow-x-auto scrollbar-thumb-accent print:overflow-visible"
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
                  {tradeInAmount > 0 ? (
                    <>
                      <p className="flex justify-between"><span>PERMUTA</span><b>{fmt(tradeInAmount, currency)}</b></p>
                      {tradeInVehicleLabel ? <p className="flex justify-between gap-3 text-xs text-slate-600"><span>UNIDAD RECIBIDA</span><span className="text-right">{tradeInVehicleLabel}</span></p> : null}
                    </>
                  ) : null}
                  <p className="flex justify-between"><span>VENCIMIENTO</span><b>{fmtDate(invoice.due_date)}</b></p>
                </>
              ) : null}
            </div>
            <div className="space-y-1 text-right">
              <p className="flex justify-between"><span>SubTotal</span><span>{fmt(invoice.subtotal, currency)}</span></p>
              <p className="flex justify-between"><span>ITBIS</span><span>{fmt(invoice.itbis, currency)}</span></p>
              <p className="flex justify-between border-t border-slate-300 pt-1 text-base font-bold"><span>Total</span><span>{fmt(invoice.total, currency)}</span></p>
              {currency === "USD" && exchangeRate && exchangeRate > 0 ? (
                <p className="flex justify-between text-xs text-slate-600"><span>Total fiscal DOP</span><span>{fmt(ecfInvoiceTotalInDop(fiscalLines, currency, exchangeRate), "DOP")}</span></p>
              ) : null}
           </div>
          </div>
          {invoice.notes ? <p className="mt-5 border-t pt-3 text-sm"><span className="font-medium">Notas:</span> {invoice.notes}</p> : null}

          {feeBreakdown.some((fee) => fee.mode !== "additional") ? (
            <div className="mt-4 rounded border border-slate-200 p-3 text-xs">
              <p className="font-medium">Conceptos no cobrables</p>
              <p className="text-slate-600">No suman al total: “Incluido” ya forma parte del precio e “Informativo” solo referencia el cálculo.</p>
              <ul className="mt-1 space-y-0.5">
                {feeBreakdown.filter((fee) => fee.mode !== "additional").map((fee) => (
                  <li key={`${fee.concept}-${fee.mode}`} className="flex justify-between gap-3">
                    <span>
                      {{ placa: "Primera Placa", marbete: "Marbete", co2: "Emisiones CO2" }[fee.concept] ?? fee.concept}
                      {" · "}{fee.mode === "informational" ? "Informativo" : fee.mode === "legacy" ? "Legacy pendiente" : "Incluido"}
                    </span>
                    <span>{fmt(Number(fee.amount), fee.currency)}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {transmission?.qr_url && qrDataUrl ? (
            <div className="mt-5 flex items-start gap-4 border-t pt-4">
              <Image src={qrDataUrl} alt="Código QR e-CF" width={96} height={96} className="h-24 w-24" />
              <div className="space-y-0.5 text-xs">
                <p className="font-semibold">COMPROBANTE FISCAL ELECTRÓNICO (e-CF)</p>
                <p>e-NCF: {transmission.encf}</p>
                {transmission.security_code ? <p>Código de seguridad: {transmission.security_code}</p> : null}
                {transmission.track_id ? <p>Track ID: {transmission.track_id}</p> : null}
                <p>Verifique este comprobante en dgii.gov.do escaneando el código QR.</p>
                <p>El código QR y sus importes de consulta se expresan en DOP.</p>
              </div>
            </div>
          ) : null}
        </article>
      </div>
    </main>
  );
}
