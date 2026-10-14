import "server-only";

import {
  ECF,
  ENVIRONMENT,
  P12Reader,
  Signature,
  Transformer,
  generateEcfQRCodeURL,
  getCodeSixDigitfromSignature,
  restClient
} from "dgii-ecf";
import { decryptPii, decryptSecret } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { buildEcfJson } from "./ecf";

// La DGII puede tardar; sin timeout una acción de servidor se quedaría colgada.
restClient.defaults.timeout = 30_000;

export type EcfSendResult = { ok: true; trackId: string } | { ok: false; error: string };

export function ecfEnvironment(): ENVIRONMENT {
  const value = (process.env.ECF_ENV ?? "test").toLowerCase();
  if (value === "prod" || value === "production") return ENVIRONMENT.PROD;
  if (value === "cert" || value === "certecf") return ENVIRONMENT.CERT;
  return ENVIRONMENT.DEV;
}

type TransmissionRow = {
  id: string;
  invoice_id: string;
  encf: string;
  track_id: string | null;
  status: string;
  attempts: number;
  signed_xml: string | null;
  error: string | null;
};

type InvoiceLineRow = {
  description: string;
  qty: number;
  unit_price: number;
  amount: number;
  itbis: number;
  itbis_rate: number;
  is_exempt: boolean;
};

async function loadContext(invoiceId: string) {
  const admin = createSupabaseAdminClient();
  const { data: transmission } = await admin
    .from("ecf_transmissions")
    .select("id, invoice_id, encf, track_id, status, attempts, signed_xml, error")
    .eq("invoice_id", invoiceId)
    .maybeSingle<TransmissionRow>();

  const { data: invoice } = await admin
    .from("invoices")
    .select("*, invoice_lines(*), sale_orders!invoices_order_id_fkey(exchange_rate)")
    .eq("id", invoiceId)
    .maybeSingle();

  const { data: dealer } = invoice
    ? await admin
        .from("dealers")
        .select("name, legal_name, issuer_document, rnc, ecf_cert_enc, ecf_cert_pass_enc")
        .eq("id", invoice.dealer_id)
        .maybeSingle()
    : { data: null };

  const ecfType = invoice?.ncf_type === "B01" ? "E31" : "E32";
  const { data: sequence } = invoice
    ? await admin
        .from("ecf_sequences")
        .select("expires_at")
        .eq("dealer_id", invoice.dealer_id)
        .eq("ecf_type", ecfType)
        .maybeSingle()
    : { data: null };

  return { admin, transmission, invoice, dealer, order: invoice?.sale_orders ?? null, sequence };
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error ?? "Error desconocido");
}

/** Firma y transmite a la DGII el e-CF de una factura; actualiza `ecf_transmissions`. */
export async function transmitEcfInvoice(invoiceId: string): Promise<EcfSendResult> {
  const { admin, transmission, invoice, dealer, order, sequence } = await loadContext(invoiceId);
  if (!transmission) return { ok: false, error: "La factura no tiene transmisión e-CF registrada." };
  if (!invoice) return { ok: false, error: "Factura no encontrada." };

  const fail = async (error: string, extra: Record<string, unknown> = {}): Promise<EcfSendResult> => {
    await admin
      .from("ecf_transmissions")
      .update({
        status: "error",
        error,
        attempts: transmission.attempts + 1,
        last_checked_at: new Date().toISOString(),
        ...extra
      })
      .eq("id", transmission.id);
    return { ok: false, error };
  };

  if (!dealer?.ecf_cert_enc || !dealer.ecf_cert_pass_enc) {
    return fail("Certificado e-CF no configurado. Súbelo en Configuración.");
  }

  try {
    const certificate = new P12Reader(decryptSecret(dealer.ecf_cert_pass_enc)).getKeyFromStringBase64(
      decryptSecret(dealer.ecf_cert_enc)
    );
    if (!certificate.key || !certificate.cert) throw new Error("El certificado no tiene clave privada utilizable.");

    const issuerSnapshot = (invoice.issuer_snapshot ?? {}) as Record<string, unknown>;
    const issuerRnc = String(issuerSnapshot.document ?? dealer.issuer_document ?? dealer.rnc ?? "").replace(/\D/g, "");
    if (!issuerRnc) throw new Error("El emisor no tiene documento fiscal configurado.");

    const customerSnapshot = (invoice.customer_snapshot ?? {}) as Record<string, unknown>;
    let customerRnc: string | null = null;
    if (String(customerSnapshot.document_type) === "rnc" && typeof customerSnapshot.document_enc === "string") {
      try {
        customerRnc = decryptPii(customerSnapshot.document_enc).replace(/\D/g, "") || null;
      } catch {
        customerRnc = null;
      }
    }
    if (invoice.ncf_type === "B01" && !customerRnc) {
      throw new Error("Una Factura de Crédito Fiscal electrónica requiere el RNC del comprador.");
    }

    const built = buildEcfJson({
      encf: invoice.ncf,
      ncfType: invoice.ncf_type === "B01" ? "B01" : "B02",
      issueDate: invoice.issue_date,
      dueDate: invoice.due_date,
      paymentCondition: invoice.payment_condition,
      currency: invoice.currency,
      exchangeRate: order?.exchange_rate ?? null,
      sequenceExpiresAt: sequence?.expires_at ?? null,
      issuer: {
        rnc: issuerRnc,
        name: String(issuerSnapshot.legal_name ?? issuerSnapshot.name ?? dealer.legal_name ?? dealer.name ?? ""),
        address: String(issuerSnapshot.address ?? "")
      },
      customer: { name: invoice.customer_name, rnc: customerRnc },
      lines: ((invoice.invoice_lines ?? []) as InvoiceLineRow[]).map((line) => ({
        description: line.description,
        qty: Number(line.qty),
        unitPrice: Number(line.unit_price),
        amount: Number(line.amount),
        itbis: Number(line.itbis),
        itbisRate: Number(line.itbis_rate),
        isExempt: Boolean(line.is_exempt)
      }))
    });

    const xml = new Transformer().json2xml(built.json);
    const signedXml = new Signature(certificate.key, certificate.cert).signXml(xml, "ECF");
    const securityCode = getCodeSixDigitfromSignature(signedXml) ?? "";
    const qrUrl = generateEcfQRCodeURL(
      issuerRnc,
      customerRnc ?? "",
      invoice.ncf,
      built.montoTotal.toFixed(2),
      built.fechaEmision,
      built.fechaFirma,
      securityCode,
      ecfEnvironment()
    );

    const ecf = new ECF({ key: certificate.key, cert: certificate.cert }, ecfEnvironment());
    await ecf.authenticate();
    const response = await ecf.sendElectronicDocument<{
      trackId?: string;
      error?: string;
      mensajes?: Array<{ valor: string }>;
    }>(signedXml, `${issuerRnc}${invoice.ncf}.xml`);

    const trackId = response?.trackId;
    if (!trackId) {
      const message =
        response?.error ??
        response?.mensajes?.map((mensaje) => mensaje.valor).join(" | ") ??
        "La DGII no devolvió trackId.";
      return fail(message, { signed_xml: signedXml, security_code: securityCode, qr_url: qrUrl });
    }

    await admin
      .from("ecf_transmissions")
      .update({
        status: "sent",
        track_id: trackId,
        error: null,
        attempts: transmission.attempts + 1,
        signed_xml: signedXml,
        security_code: securityCode,
        qr_url: qrUrl,
        sent_at: new Date().toISOString(),
        last_checked_at: new Date().toISOString()
      })
      .eq("id", transmission.id);
    return { ok: true, trackId };
  } catch (error) {
    return fail(errorMessage(error));
  }
}

export type EcfRefreshResult = { ok: true; status: string } | { ok: false; error: string };

/** Consulta el estado del trackId en la DGII y actualiza la transmisión (sin cron). */
export async function refreshEcfStatus(invoiceId: string): Promise<EcfRefreshResult> {
  const { admin, transmission } = await loadContext(invoiceId);
  if (!transmission) return { ok: false, error: "La factura no tiene transmisión e-CF registrada." };
  if (!transmission.track_id) return { ok: false, error: "La factura aún no tiene trackId. Reintenta la transmisión." };

  try {
    const response = await new ECF({ key: undefined, cert: undefined }, ecfEnvironment()).statusTrackId(
      transmission.track_id
    );
    const codigo = response?.codigo ?? -1;
    const mapped =
      codigo === 1 ? "accepted" : codigo === 2 ? "rejected" : codigo === 4 ? "accepted_conditional" : transmission.status;
    const message = response?.mensajes?.map((mensaje) => mensaje.valor).join(" | ");

    await admin
      .from("ecf_transmissions")
      .update({
        status: mapped,
        error: codigo === 2 ? message ?? "Rechazado por la DGII" : null,
        last_checked_at: new Date().toISOString()
      })
      .eq("id", transmission.id);
    return { ok: true, status: mapped };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}
