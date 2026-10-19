import "server-only";

import { createHash, X509Certificate } from "node:crypto";
import {
  ECF,
  ENVIRONMENT,
  P12Reader,
  Signature,
  Transformer,
  generateEcfQRCodeURL,
  getCodeSixDigitfromSignature,
  restClient,
  validateXMLCertificate
} from "dgii-ecf";
import { decryptPii, decryptSecret, type Json } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { buildEcfJson } from "./ecf";
import { submitEcfThroughExclusiveRoute } from "./ecf-lifecycle";
import {
  hashRfceResponse,
  prepareRfceForSignedE32,
  sendPreparedRfce,
  type PreparedRfce,
  type RfceSubmissionResult
} from "./rfce-transmission";

restClient.defaults.timeout = 30_000;

export type EcfSendResult =
  | { readonly ok: true; readonly route: "full_ecf"; readonly status: "sent"; readonly trackId: string }
  | {
      readonly ok: true;
      readonly route: "rfce_summary";
      readonly status: "accepted" | "accepted_conditional" | "rejected";
      readonly encf: string;
    }
  | {
      readonly ok: false;
      readonly route: "full_ecf" | "rfce_summary";
      readonly status: "preparation_failed" | "not_sent" | "unknown" | "error";
      readonly error: string;
    };

export function ecfEnvironment(): ENVIRONMENT {
  const value = (process.env.ECF_ENV ?? "test").toLowerCase();
  if (value === "prod" || value === "production") return ENVIRONMENT.PROD;
  if (value === "cert" || value === "certecf") return ENVIRONMENT.CERT;
  return ENVIRONMENT.DEV;
}

function rfceEnvironment(): "test" | "cert" | "prod" {
  const value = (process.env.ECF_ENV ?? "test").toLowerCase();
  if (value === "prod" || value === "production") return "prod";
  if (value === "cert" || value === "certecf") return "cert";
  return "test";
}

type TransmissionRow = {
  id: string;
  dealer_id: string;
  invoice_id: string;
  encf: string;
  track_id: string | null;
  status: string;
  attempts: number;
  signed_xml: string | null;
  content_sha256: string | null;
  security_code: string | null;
  qr_url: string | null;
  qr_sha256: string | null;
  dgii_response: Json | null;
  response_received_at: string | null;
  response_sha256: string | null;
  retain_until: string;
  error: string | null;
};

type RfceTransmissionRow = {
  id: string;
  dealer_id: string;
  invoice_id: string;
  encf: string;
  security_code: string | null;
  signed_xml: string | null;
  sha256: string | null;
  status: string;
  dgii_response: Json | null;
  response_received_at: string | null;
  response_sha256: string | null;
  attempts: number;
  sent_at: string | null;
  last_error: string | null;
  retain_until: string;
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
  const transmissionResult = await admin
    .from("ecf_transmissions")
    .select("id, dealer_id, invoice_id, encf, track_id, status, attempts, signed_xml, content_sha256, security_code, qr_url, qr_sha256, dgii_response, response_received_at, response_sha256, retain_until, error")
    .eq("invoice_id", invoiceId)
    .maybeSingle<TransmissionRow>();
  if (transmissionResult.error) throw new Error(transmissionResult.error.message);

  const invoiceResult = await admin
    .from("invoices")
    .select("*, invoice_lines(*), sale_orders!invoices_order_id_fkey(exchange_rate)")
    .eq("id", invoiceId)
    .maybeSingle();
  if (invoiceResult.error) throw new Error(invoiceResult.error.message);
  const invoice = invoiceResult.data;

  const dealerResult = invoice
    ? await admin
        .from("dealers")
        .select("name, legal_name, issuer_document, rnc, ecf_cert_enc, ecf_cert_pass_enc")
        .eq("id", invoice.dealer_id)
        .maybeSingle()
    : { data: null, error: null };
  if (dealerResult.error) throw new Error(dealerResult.error.message);

  const ecfType = invoice?.ncf_type === "B01" ? "E31" : "E32";
  const sequenceResult = invoice
    ? await admin
        .from("ecf_sequences")
        .select("expires_at")
        .eq("dealer_id", invoice.dealer_id)
        .eq("ecf_type", ecfType)
        .maybeSingle()
    : { data: null, error: null };
  if (sequenceResult.error) throw new Error(sequenceResult.error.message);

  return {
    admin,
    transmission: transmissionResult.data,
    invoice,
    dealer: dealerResult.data,
    order: invoice?.sale_orders ?? null,
    sequence: sequenceResult.data
  };
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error ?? "Error desconocido");
}

export function hashText(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function canonicalJson(value: Json): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  const entries = Object.entries(value).filter((entry): entry is [string, Json] => entry[1] !== undefined);
  return `{${entries.sort(([left], [right]) => left.localeCompare(right))
    .map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(",")}}`;
}

export function responseJson(value: unknown): { readonly body: Json; readonly canonical: string; readonly sha256: string } | null {
  if (value === null || value === undefined) return null;
  try {
    const serialized = JSON.stringify(value);
    if (serialized === undefined) return null;
    const body = JSON.parse(serialized) as Json;
    const canonical = canonicalJson(body);
    return { body, canonical, sha256: hashText(canonical) };
  } catch {
    return null;
  }
}

export function retentionDate(existing?: string | null): string {
  if (existing) return existing;
  const value = new Date();
  value.setUTCFullYear(value.getUTCFullYear() + 10);
  return value.toISOString();
}

export async function archiveArtifact(input: {
  readonly admin: ReturnType<typeof createSupabaseAdminClient>;
  readonly dealerId: string;
  readonly invoiceId: string;
  readonly sourceTable: "ecf_transmissions" | "ecf_rfce_transmissions" | "ecf_adjustments";
  readonly sourceId: string;
  readonly artifactType: string;
  readonly content: string;
  readonly mimeType: string;
  readonly sha256: string;
  readonly retainUntil: string;
  readonly ecfRfceTransmissionId?: string;
  readonly dgiiResponse?: Json | null;
  readonly metadata?: Json;
}): Promise<void> {
  const { error } = await input.admin.from("fiscal_artifacts").insert({
    dealer_id: input.dealerId,
    invoice_id: input.invoiceId,
    source_table: input.sourceTable,
    source_id: input.sourceId,
    artifact_type: input.artifactType,
    content_text: input.content,
    mime_type: input.mimeType,
    sha256: input.sha256,
    retain_until: input.retainUntil,
    issued_at: new Date().toISOString(),
    ...(input.ecfRfceTransmissionId ? { ecf_rfce_transmission_id: input.ecfRfceTransmissionId } : {}),
    ...(input.dgiiResponse !== undefined ? { dgii_response: input.dgiiResponse } : {}),
    ...(input.metadata ? { metadata: input.metadata } : {})
  });
  if (!error) return;
  if (error.code !== "23505") throw new Error(`No se pudo archivar ${input.artifactType}: ${error.message}`);

  const existing = await input.admin
    .from("fiscal_artifacts")
    .select("sha256")
    .eq("dealer_id", input.dealerId)
    .eq("artifact_type", input.artifactType)
    .eq("source_table", input.sourceTable)
    .eq("source_id", input.sourceId)
    .maybeSingle();
  if (existing.error || existing.data?.sha256 !== input.sha256) {
    throw new Error(`El artefacto ${input.artifactType} existente no coincide con el contenido firmado.`);
  }
}

function responseArtifactType(): string {
  return "dgii_response";
}

export function responseStatus(value: unknown): "accepted" | "accepted_conditional" | "rejected" | "unknown" {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "unknown";
  const codigo = (value as Record<string, unknown>).codigo;
  if (codigo === 1 || codigo === "1") return "accepted";
  if (codigo === 2 || codigo === "2") return "rejected";
  if (codigo === 4 || codigo === "4") return "accepted_conditional";
  return "unknown";
}

export function responseMessage(value: unknown): string | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.error === "string" && record.error.trim()) return record.error;
  if (!Array.isArray(record.mensajes)) return null;
  const messages = record.mensajes.flatMap((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const message = (item as Record<string, unknown>).valor;
    return typeof message === "string" && message.trim() ? [message.trim()] : [];
  });
  return messages.join(" | ") || null;
}

export function signedXmlMatchesCertificate(xml: string, cert: string): boolean {
  try {
    const signature = validateXMLCertificate(xml, { silent: true });
    return signature.isValid && Boolean(signature.cert) &&
      signature.cert?.fingerprint256 === new X509Certificate(cert).fingerprint256;
  } catch {
    return false;
  }
}

function preparedRfceFromRow(row: RfceTransmissionRow, issuerRnc: string, amountDop: number): PreparedRfce | null {
  if (!row.signed_xml || !row.sha256 || !row.security_code) return null;
  if (hashText(row.signed_xml) !== row.sha256) return null;
  return {
    issuerRnc,
    encf: row.encf,
    amountDop,
    securityCode: row.security_code,
    signedRfceXml: row.signed_xml,
    sha256: row.sha256,
    filename: `${issuerRnc}${row.encf}.xml`
  };
}

export async function persistResponseArtifact(input: {
  readonly admin: ReturnType<typeof createSupabaseAdminClient>;
  readonly dealerId: string;
  readonly invoiceId: string;
  readonly sourceTable: "ecf_transmissions" | "ecf_rfce_transmissions" | "ecf_adjustments";
  readonly sourceId: string;
  readonly rfceTransmissionId?: string;
  readonly retainUntil: string;
  readonly response: Json | null;
  readonly responseHash: string | null;
  readonly receivedAt: string | null;
}): Promise<void> {
  if (input.response === null || !input.responseHash || !input.receivedAt) return;
  const content = canonicalJson(input.response);
  await archiveArtifact({
    admin: input.admin,
    dealerId: input.dealerId,
    invoiceId: input.invoiceId,
    sourceTable: input.sourceTable,
    sourceId: input.sourceId,
    ...(input.rfceTransmissionId ? { ecfRfceTransmissionId: input.rfceTransmissionId } : {}),
    artifactType: responseArtifactType(),
    content,
    mimeType: "application/json",
    sha256: input.responseHash,
    retainUntil: input.retainUntil,
    dgiiResponse: input.response,
    metadata: { response_received_at: input.receivedAt }
  });
}

async function persistSignedEcf(input: {
  readonly admin: ReturnType<typeof createSupabaseAdminClient>;
  readonly transmission: TransmissionRow;
  readonly signedXml: string;
  readonly contentSha256: string;
  readonly securityCode: string;
  readonly qrUrl: string;
  readonly qrSha256: string;
  readonly retainUntil: string;
}): Promise<boolean> {
  const { data, error } = await input.admin
    .from("ecf_transmissions")
    .update({
      status: "signed",
      signed_xml: input.signedXml,
      content_sha256: input.contentSha256,
      security_code: input.securityCode,
      qr_url: input.qrUrl,
      qr_sha256: input.qrSha256,
      retain_until: input.retainUntil,
      error: null
    })
    .eq("id", input.transmission.id)
    .eq("status", input.transmission.status)
    .is("signed_xml", null)
    .select("id")
    .maybeSingle();
  if (error) throw new Error(`No se pudo guardar el e-CF firmado: ${error.message}`);
  return Boolean(data);
}

async function transmitRfce(input: {
  readonly admin: ReturnType<typeof createSupabaseAdminClient>;
  readonly transmission: TransmissionRow;
  readonly invoice: NonNullable<Awaited<ReturnType<typeof loadContext>>["invoice"]>;
  readonly dealerId: string;
  readonly issuerRnc: string;
  readonly amountDop: number;
  readonly signedEcfXml: string;
  readonly securityCode: string;
  readonly retainUntil: string;
  readonly certificate: { readonly key: string; readonly cert: string };
}): Promise<EcfSendResult> {
  const existingResult = await input.admin
    .from("ecf_rfce_transmissions")
    .select("id, dealer_id, invoice_id, encf, security_code, signed_xml, sha256, status, dgii_response, response_received_at, response_sha256, attempts, sent_at, last_error, retain_until")
    .eq("invoice_id", input.invoice.id)
    .maybeSingle<RfceTransmissionRow>();
  if (existingResult.error) {
    return { ok: false, route: "rfce_summary", status: "error", error: existingResult.error.message };
  }

  let row = existingResult.data;
  let prepared: PreparedRfce;
  if (row) {
    const saved = preparedRfceFromRow(row, input.issuerRnc, input.amountDop);
    if (!saved || row.encf !== input.transmission.encf || row.dealer_id !== input.dealerId) {
      return { ok: false, route: "rfce_summary", status: "unknown", error: "El RFCE archivado está incompleto o no coincide con la factura; requiere revisión antes de reintentar." };
    }
    prepared = saved;
    if (row.status === "rejected") return { ok: true, route: "rfce_summary", status: "rejected", encf: row.encf };
    if (row.status === "accepted_conditional") return { ok: true, route: "rfce_summary", status: "accepted_conditional", encf: row.encf };
    if (row.status === "accepted") return { ok: true, route: "rfce_summary", status: "accepted", encf: row.encf };
    if (row.status === "unknown" || row.status === "sent") {
      return { ok: false, route: "rfce_summary", status: "unknown", error: row.last_error ?? "El resultado del RFCE es incierto. Consulta DGII/OFV por e-NCF antes de reintentar." };
    }
    if (row.status !== "signed" && row.status !== "not_sent") {
      return { ok: false, route: "rfce_summary", status: "not_sent", error: row.last_error ?? "El RFCE no está listo para transmitirse." };
    }
  } else {
    try {
      prepared = prepareRfceForSignedE32({
        issuerRnc: input.issuerRnc,
        signedEcfXml: input.signedEcfXml,
        certificate: input.certificate
      });
    } catch (error) {
      return { ok: false, route: "rfce_summary", status: "preparation_failed", error: errorMessage(error) };
    }
    const inserted = await input.admin
      .from("ecf_rfce_transmissions")
      .upsert({
        dealer_id: input.dealerId,
        invoice_id: input.invoice.id,
        encf: prepared.encf,
        security_code: prepared.securityCode,
        signed_xml: prepared.signedRfceXml,
        sha256: prepared.sha256,
        status: "signed",
        attempts: 0,
        last_error: null,
        retain_until: input.retainUntil,
        updated_at: new Date().toISOString()
      }, { onConflict: "invoice_id", ignoreDuplicates: true });
    if (inserted.error) {
      return { ok: false, route: "rfce_summary", status: "error", error: `No se pudo guardar el RFCE firmado: ${inserted.error.message}` };
    }
    const reread = await input.admin
      .from("ecf_rfce_transmissions")
      .select("id, dealer_id, invoice_id, encf, security_code, signed_xml, sha256, status, dgii_response, response_received_at, response_sha256, attempts, sent_at, last_error, retain_until")
      .eq("invoice_id", input.invoice.id)
      .maybeSingle<RfceTransmissionRow>();
    if (reread.error || !reread.data) {
      return { ok: false, route: "rfce_summary", status: "error", error: reread.error?.message ?? "No se pudo leer el RFCE guardado." };
    }
    row = reread.data;
    const saved = preparedRfceFromRow(row, input.issuerRnc, input.amountDop);
    if (!saved) return { ok: false, route: "rfce_summary", status: "unknown", error: "El RFCE guardado no coincide con su hash; requiere revisión." };
    prepared = saved;
  }

  try {
    await archiveArtifact({
      admin: input.admin,
      dealerId: input.dealerId,
      invoiceId: input.invoice.id,
      sourceTable: "ecf_rfce_transmissions",
      sourceId: row.id,
      ecfRfceTransmissionId: row.id,
      artifactType: "signed_rfce_xml",
      content: prepared.signedRfceXml,
      mimeType: "application/xml",
      sha256: prepared.sha256,
      retainUntil: input.retainUntil
    });
  } catch (error) {
    return { ok: false, route: "rfce_summary", status: "error", error: errorMessage(error) };
  }

  const claim = await input.admin
    .from("ecf_rfce_transmissions")
    .update({ status: "unknown", attempts: row.attempts + 1, last_error: null, updated_at: new Date().toISOString() })
    .eq("id", row.id)
    .in("status", ["signed", "not_sent"])
    .select("id")
    .maybeSingle();
  if (claim.error) return { ok: false, route: "rfce_summary", status: "error", error: claim.error.message };
  if (!claim.data) return { ok: false, route: "rfce_summary", status: "unknown", error: "Otro proceso inició el envío del RFCE. Consulta DGII/OFV por e-NCF antes de reintentar." };

  const result: RfceSubmissionResult = await sendPreparedRfce({
    prepared,
    certificate: input.certificate,
    environment: rfceEnvironment()
  });
  if (result.status === "preparation_failed") {
    await input.admin.from("ecf_rfce_transmissions").update({
      status: "not_sent",
      last_error: result.error,
      updated_at: new Date().toISOString()
    }).eq("id", row.id);
    return { ok: false, route: "rfce_summary", status: "preparation_failed", error: result.error };
  }

  const responseValue = result.status === "accepted" || result.status === "accepted_conditional" || result.status === "rejected"
    ? result.response
    : result.status === "unknown"
      ? result.receivedResponse
      : undefined;
  const serialized = responseJson(responseValue);
  const receivedAt = serialized ? new Date().toISOString() : null;
  const responseSha256 = serialized ? hashRfceResponse(serialized.body) : null;
  const rowStatus = result.status;
  const now = new Date().toISOString();
  const updated = await input.admin.from("ecf_rfce_transmissions").update({
    status: rowStatus,
    dgii_response: serialized?.body ?? null,
    response_received_at: receivedAt,
    response_sha256: responseSha256,
    sent_at: rowStatus === "not_sent" ? null : now,
    last_error: "error" in result ? result.error : rowStatus === "rejected" ? responseMessage(result.response) : null,
    updated_at: now
  }).eq("id", row.id);
  if (updated.error) {
    return { ok: false, route: "rfce_summary", status: "unknown", error: `DGII pudo recibir el RFCE, pero no se guardó el resultado: ${updated.error.message}. Consulta DGII/OFV antes de reintentar.` };
  }
  if (serialized && receivedAt && responseSha256) {
    try {
      await persistResponseArtifact({
        admin: input.admin,
        dealerId: input.dealerId,
        invoiceId: input.invoice.id,
        sourceTable: "ecf_rfce_transmissions",
        sourceId: row.id,
        rfceTransmissionId: row.id,
        retainUntil: input.retainUntil,
        response: serialized.body,
        responseHash: responseSha256,
        receivedAt
      });
    } catch (error) {
      return { ok: false, route: "rfce_summary", status: rowStatus === "not_sent" ? "not_sent" : "unknown", error: `Resultado guardado en transmisión, pero falló el archivo del artefacto: ${errorMessage(error)}${rowStatus === "not_sent" ? "" : " Consulta DGII/OFV antes de reintentar."}` };
    }
  }

  if (result.status === "accepted" || result.status === "accepted_conditional" || result.status === "rejected") {
    return { ok: true, route: "rfce_summary", status: result.status, encf: result.encf };
  }
  if (result.status === "not_sent") {
    return { ok: false, route: "rfce_summary", status: "not_sent", error: result.error };
  }
  return {
    ok: false,
    route: "rfce_summary",
    status: "unknown",
    error: "DGII no confirmó el resultado del RFCE. Consulta por e-NCF antes de reintentar."
  };
}

export async function transmitEcfInvoice(invoiceId: string): Promise<EcfSendResult> {
  let context: Awaited<ReturnType<typeof loadContext>>;
  try {
    context = await loadContext(invoiceId);
  } catch (error) {
    return { ok: false, route: "full_ecf", status: "error", error: errorMessage(error) };
  }
  const { admin, transmission, invoice, dealer, order, sequence } = context;
  if (!transmission) return { ok: false, route: "full_ecf", status: "error", error: "La factura no tiene transmisión e-CF registrada." };
  if (!invoice) return { ok: false, route: "full_ecf", status: "error", error: "Factura no encontrada." };
  if (!invoice.ncf?.startsWith("E") || transmission.encf !== invoice.ncf) {
    return { ok: false, route: "full_ecf", status: "error", error: "La secuencia de la factura no coincide con su transmisión e-CF." };
  }
  if (!dealer?.ecf_cert_enc || !dealer.ecf_cert_pass_enc) {
    return { ok: false, route: "full_ecf", status: "error", error: "Certificado e-CF no configurado. Súbelo en Configuración." };
  }

  if (transmission.track_id) {
    return { ok: true, route: "full_ecf", status: "sent", trackId: transmission.track_id };
  }
  if (["unknown", "sent"].includes(transmission.status)) {
    return { ok: false, route: "full_ecf", status: "unknown", error: transmission.error ?? "La DGII pudo haber recibido el e-CF. Consulta DGII/OFV antes de reintentar." };
  }
  if (["accepted", "accepted_conditional", "rejected"].includes(transmission.status)) {
    return { ok: false, route: "full_ecf", status: "error", error: `El e-CF ya tiene estado terminal ${transmission.status}; no se volverá a enviar.` };
  }
  if (transmission.status === "error" && transmission.signed_xml) {
    const changed = await admin.from("ecf_transmissions").update({
      status: "unknown",
      error: "Estado heredado con XML firmado; revisar DGII antes de reintentar.",
      last_checked_at: new Date().toISOString()
    }).eq("id", transmission.id).eq("status", "error");
    if (changed.error) return { ok: false, route: "full_ecf", status: "error", error: changed.error.message };
    return { ok: false, route: "full_ecf", status: "unknown", error: "La transmisión anterior ya tenía XML firmado. Consulta DGII/OFV por e-NCF antes de reintentar." };
  }
  if (transmission.status !== "pending" && transmission.status !== "error" && transmission.status !== "signed" && transmission.status !== "not_sent") {
    return { ok: false, route: "full_ecf", status: "error", error: `Estado e-CF no transmisible: ${transmission.status}.` };
  }

  try {
    const certificate = new P12Reader(decryptSecret(dealer.ecf_cert_pass_enc)).getKeyFromStringBase64(
      decryptSecret(dealer.ecf_cert_enc)
    );
    if (!certificate.key || !certificate.cert) throw new Error("El certificado no tiene clave privada utilizable.");
    const rfceCertificate = { key: certificate.key, cert: certificate.cert };

    const issuerSnapshot = (invoice.issuer_snapshot ?? {}) as Record<string, unknown>;
    const issuerRnc = String(issuerSnapshot.document ?? dealer.issuer_document ?? dealer.rnc ?? "").replace(/\D/g, "");
    if (!/^\d{9}$/.test(issuerRnc)) throw new Error("El emisor e-CF debe tener un RNC válido de 9 dígitos.");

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

    let signedXml = transmission.signed_xml;
    let securityCode = transmission.security_code ?? "";
    let qrUrl = transmission.qr_url ?? "";
    let contentSha256 = transmission.content_sha256 ?? "";
    let qrSha256 = transmission.qr_sha256 ?? "";
    const retainUntil = retentionDate(transmission.retain_until);
    if (signedXml) {
      if (!contentSha256 || hashText(signedXml) !== contentSha256 || !signedXmlMatchesCertificate(signedXml, certificate.cert)) {
        throw new Error("El XML firmado archivado no coincide con su hash o certificado. No se volverá a firmar ni a transmitir.");
      }
      if (!securityCode || !qrUrl || !qrSha256 || hashText(qrUrl) !== qrSha256) {
        throw new Error("El XML firmado no tiene un QR íntegro archivado. Se requiere revisión antes de transmitir.");
      }
    } else {
      if (transmission.status === "signed") throw new Error("La transmisión figura firmada pero no conserva su XML.");
      const xml = new Transformer().json2xml(built.json);
      signedXml = new Signature(certificate.key, certificate.cert).signXml(xml, "ECF");
      securityCode = getCodeSixDigitfromSignature(signedXml) ?? "";
      if (!securityCode) throw new Error("No se pudo obtener el código de seguridad de la firma e-CF.");
      qrUrl = generateEcfQRCodeURL(
        issuerRnc,
        customerRnc ?? "",
        invoice.ncf,
        built.montoTotal.toFixed(2),
        built.fechaEmision,
        built.fechaFirma,
        securityCode,
        ecfEnvironment()
      );
      contentSha256 = hashText(signedXml);
      qrSha256 = hashText(qrUrl);
      const persisted = await persistSignedEcf({
        admin,
        transmission,
        signedXml,
        contentSha256,
        securityCode,
        qrUrl,
        qrSha256,
        retainUntil
      });
      if (!persisted) return { ok: false, route: "full_ecf", status: "unknown", error: "Otra acción cambió la transmisión. Revisa su estado antes de continuar." };
    }

    if (!signedXml || !qrUrl) throw new Error("No se pudo recuperar el e-CF firmado y su QR.");
    await archiveArtifact({
      admin,
      dealerId: transmission.dealer_id,
      invoiceId,
      sourceTable: "ecf_transmissions",
      sourceId: transmission.id,
      artifactType: "signed_ecf_xml",
      content: signedXml,
      mimeType: "application/xml",
      sha256: contentSha256,
      retainUntil
    });
    await archiveArtifact({
      admin,
      dealerId: transmission.dealer_id,
      invoiceId,
      sourceTable: "ecf_transmissions",
      sourceId: transmission.id,
      artifactType: "ecf_qr_url",
      content: qrUrl,
      mimeType: "text/plain",
      sha256: qrSha256,
      retainUntil
    });

    const routed = await submitEcfThroughExclusiveRoute({
      ecfType: transmission.encf.slice(0, 3),
      amountDop: built.montoTotal,
      sendRfce: async (): Promise<EcfSendResult> => transmitRfce({
        admin,
        transmission,
        invoice,
        dealerId: transmission.dealer_id,
        issuerRnc,
        amountDop: built.montoTotal,
        signedEcfXml: signedXml,
        securityCode,
        retainUntil,
        certificate: rfceCertificate
      }),
      sendFullEcf: async (): Promise<EcfSendResult> => {
        if (transmission.track_id) return { ok: true, route: "full_ecf", status: "sent", trackId: transmission.track_id };
        const ecf = new ECF({ key: certificate.key, cert: certificate.cert }, ecfEnvironment());
        try {
          await ecf.authenticate();
        } catch (error) {
          await admin.from("ecf_transmissions").update({
            status: "not_sent",
            error: `No se envió: autenticación DGII fallida (${errorMessage(error)}).`
          }).eq("id", transmission.id).in("status", ["signed", "not_sent"]);
          return { ok: false, route: "full_ecf", status: "not_sent", error: `No se envió el e-CF porque falló la autenticación: ${errorMessage(error)}` };
        }
        const claim = await admin.from("ecf_transmissions").update({
          status: "unknown",
          attempts: transmission.attempts + 1,
          error: null,
          last_checked_at: new Date().toISOString()
        }).eq("id", transmission.id).in("status", ["signed", "not_sent"]).is("track_id", null).select("id").maybeSingle();
        if (claim.error) return { ok: false, route: "full_ecf", status: "error", error: claim.error.message };
        if (!claim.data) return { ok: false, route: "full_ecf", status: "unknown", error: "Otra acción inició el envío. Consulta DGII/OFV por e-NCF antes de reintentar." };

        let rawResponse: unknown;
        try {
          rawResponse = await ecf.sendElectronicDocument<unknown>(signedXml, `${issuerRnc}${invoice.ncf}.xml`);
        } catch (error) {
          const message = `No se confirmó la recepción del e-CF (${errorMessage(error)}). Consulta DGII/OFV por e-NCF antes de reintentar.`;
          await admin.from("ecf_transmissions").update({ status: "unknown", error: message, last_checked_at: new Date().toISOString() }).eq("id", transmission.id);
          return { ok: false, route: "full_ecf", status: "unknown", error: message };
        }

        const serialized = responseJson(rawResponse);
        const receivedAt = serialized ? new Date().toISOString() : null;
        const responseStatusValue = responseStatus(rawResponse);
        const record = rawResponse && typeof rawResponse === "object" && !Array.isArray(rawResponse)
          ? rawResponse as Record<string, unknown>
          : null;
        const trackId = typeof record?.trackId === "string" ? record.trackId.trim() : "";
        const now = new Date().toISOString();
        if (!trackId) {
          const message = responseMessage(rawResponse) ?? "La respuesta DGII no contiene trackId. Consulta DGII/OFV por e-NCF antes de reintentar.";
          const update = await admin.from("ecf_transmissions").update({
            status: "unknown",
            error: message,
            dgii_response: serialized?.body ?? null,
            response_received_at: receivedAt,
            response_sha256: serialized?.sha256 ?? null,
            sent_at: now,
            last_checked_at: now
          }).eq("id", transmission.id);
          if (update.error) return { ok: false, route: "full_ecf", status: "unknown", error: `${message} No se pudo persistir la respuesta DGII: ${update.error.message}` };
          if (serialized && receivedAt) {
            await persistResponseArtifact({
              admin, dealerId: transmission.dealer_id, invoiceId, sourceTable: "ecf_transmissions",
              sourceId: transmission.id, retainUntil, response: serialized.body,
              responseHash: serialized.sha256, receivedAt
            });
          }
          return { ok: false, route: "full_ecf", status: "unknown", error: message };
        }

        const update = await admin.from("ecf_transmissions").update({
          status: "sent",
          track_id: trackId,
          error: responseStatusValue === "rejected" ? responseMessage(rawResponse) ?? "Respuesta DGII rechazada; consulte el estado del trackId." : null,
          dgii_response: serialized?.body ?? null,
          response_received_at: receivedAt,
          response_sha256: serialized?.sha256 ?? null,
          sent_at: now,
          last_checked_at: now
        }).eq("id", transmission.id);
        if (update.error) return { ok: false, route: "full_ecf", status: "unknown", error: `DGII devolvió trackId ${trackId}, pero no se pudo guardar: ${update.error.message}. Consulta antes de reintentar.` };
        if (serialized && receivedAt) {
          await persistResponseArtifact({
            admin, dealerId: transmission.dealer_id, invoiceId, sourceTable: "ecf_transmissions",
            sourceId: transmission.id, retainUntil, response: serialized.body,
            responseHash: serialized.sha256, receivedAt
          });
        }
        return { ok: true, route: "full_ecf", status: "sent", trackId };
      }
    });
    return routed.result;
  } catch (error) {
    return { ok: false, route: "full_ecf", status: "error", error: errorMessage(error) };
  }
}

export type EcfRefreshResult = { readonly ok: true; readonly status: string } | { readonly ok: false; readonly error: string };

export async function refreshEcfStatus(invoiceId: string): Promise<EcfRefreshResult> {
  let context: Awaited<ReturnType<typeof loadContext>>;
  try {
    context = await loadContext(invoiceId);
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
  const { admin, transmission } = context;
  if (!transmission) return { ok: false, error: "La factura no tiene transmisión e-CF registrada." };
  if (!transmission.track_id) return { ok: false, error: "Esta transmisión no tiene trackId. Para RFCE consulta su estado independiente; no reenvíes un resultado incierto." };
  if (transmission.status === "accepted" || transmission.status === "accepted_conditional" || transmission.status === "rejected") {
    return { ok: true, status: transmission.status };
  }

  try {
    const response = await new ECF({ key: undefined, cert: undefined }, ecfEnvironment()).statusTrackId(transmission.track_id);
    const status = responseStatus(response);
    const message = responseMessage(response);
    const serialized = responseJson(response);
    const receivedAt = serialized ? new Date().toISOString() : null;
    const now = new Date().toISOString();
    const updated = await admin.from("ecf_transmissions").update({
      status,
      error: status === "rejected" ? message ?? "Rechazado por la DGII" : status === "unknown" ? "La DGII devolvió un estado no reconocido; verifique el comprobante en DGII/OFV." : null,
      dgii_response: serialized?.body ?? null,
      response_received_at: receivedAt,
      response_sha256: serialized?.sha256 ?? null,
      last_checked_at: now
    }).eq("id", transmission.id);
    if (updated.error) return { ok: false, error: `No se pudo guardar la respuesta DGII: ${updated.error.message}` };
    if (serialized && receivedAt) {
      await persistResponseArtifact({
        admin,
        dealerId: transmission.dealer_id,
        invoiceId,
        sourceTable: "ecf_transmissions",
        sourceId: transmission.id,
        retainUntil: retentionDate(transmission.retain_until),
        response: serialized.body,
        responseHash: serialized.sha256,
        receivedAt
      });
    }
    return { ok: true, status };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}
