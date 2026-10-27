import "server-only";

import { createHash, X509Certificate } from "node:crypto";
import { ECF, P12Reader, Signature, validateXMLCertificate } from "dgii-ecf";
import { decryptSecret, type Json } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { ecfEnvironment, errorMessage, responseJson, archiveArtifact } from "./ecf-transmission";
import { buildAnecfUnsignedXml, classifyAnecfResponse } from "./ecf-annulment-core";

type AnnulmentRow = {
  id: string;
  dealer_id: string;
  invoice_id: string;
  transmission_id: string;
  encf: string;
  ecf_type: "E31" | "E32";
  status: "prepared" | "sending" | "accepted" | "unknown";
  attempts: number;
  request_xml: string;
  request_sha256: string;
  response: Json | null;
  response_received_at: string | null;
  response_sha256: string | null;
  sent_at: string | null;
  error: string | null;
  created_by: string;
  created_at: string;
  retain_until: string;
};

type AnnulmentResult =
  | { readonly status: "accepted" }
  | { readonly status: "not_sent"; readonly error: string }
  | { readonly status: "unknown"; readonly error: string };

function canonicalJson(value: Json): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  const entries = Object.entries(value).filter((entry): entry is [string, Json] => entry[1] !== undefined);
  return `{${entries.sort(([left], [right]) => left.localeCompare(right))
    .map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(",")}}`;
}

function hashText(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

async function loadAnnulment(invoiceId: string, dealerId: string): Promise<AnnulmentRow | null> {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("ecf_annulments")
    .select("id, dealer_id, invoice_id, transmission_id, encf, ecf_type, status, attempts, request_xml, request_sha256, response, response_received_at, response_sha256, sent_at, error, created_by, created_at, retain_until")
    .eq("invoice_id", invoiceId)
    .eq("dealer_id", dealerId)
    .maybeSingle<AnnulmentRow>();
  if (error) throw new Error(error.message);
  return data;
}

async function archiveAnnulmentRequest(admin: ReturnType<typeof createSupabaseAdminClient>, row: AnnulmentRow): Promise<void> {
  await archiveArtifact({
    admin,
    dealerId: row.dealer_id,
    invoiceId: row.invoice_id,
    sourceTable: "ecf_annulments",
    sourceId: row.id,
    artifactType: "signed_anecf_xml",
    content: row.request_xml,
    mimeType: "application/xml",
    sha256: row.request_sha256,
    retainUntil: row.retain_until
  });
}

async function archiveAnnulmentResponse(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  row: AnnulmentRow
): Promise<void> {
  if (!row.response || !row.response_sha256 || !row.response_received_at) return;
  const content = canonicalJson(row.response);
  await archiveArtifact({
    admin,
    dealerId: row.dealer_id,
    invoiceId: row.invoice_id,
    sourceTable: "ecf_annulments",
    sourceId: row.id,
    artifactType: "dgii_response",
    content,
    mimeType: "application/json",
    sha256: row.response_sha256,
    retainUntil: row.retain_until,
    dgiiResponse: row.response,
    metadata: { response_received_at: row.response_received_at }
  });
}

async function finalizeAnnulledTransmission(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  row: AnnulmentRow
): Promise<void> {
  const transmission = await admin
    .from("ecf_transmissions")
    .update({ status: "annulled", error: null })
    .eq("id", row.transmission_id)
    .eq("dealer_id", row.dealer_id)
    .in("status", ["annulment_pending", "annulment_unknown", "annulled"])
    .select("id")
    .maybeSingle();
  if (transmission.error || !transmission.data) {
    throw new Error(transmission.error?.message ?? "El e-CF no pudo quedar marcado como anulado.");
  }

  const { data: rfce, error: rfceReadError } = await admin
    .from("ecf_rfce_transmissions")
    .select("id, status")
    .eq("invoice_id", row.invoice_id)
    .eq("dealer_id", row.dealer_id)
    .maybeSingle();
  if (rfceReadError) throw new Error(rfceReadError.message);
  if (!rfce) return;
  if (rfce.status === "annulled") return;
  const updated = await admin
    .from("ecf_rfce_transmissions")
    .update({ status: "annulled", last_error: null })
    .eq("id", rfce.id)
    .eq("dealer_id", row.dealer_id)
    .eq("status", "annulment_pending")
    .select("id")
    .maybeSingle();
  if (updated.error || !updated.data) {
    throw new Error(updated.error?.message ?? "El RFCE asociado no pudo quedar marcado como anulado.");
  }
}

async function markAnnulmentUnknown(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  row: AnnulmentRow,
  message: string
): Promise<void> {
  const updated = await admin
    .from("ecf_transmissions")
    .update({ status: "annulment_unknown", error: message })
    .eq("id", row.transmission_id)
    .eq("dealer_id", row.dealer_id)
    .in("status", ["annulment_pending", "annulment_unknown"]);
  if (updated.error) throw new Error(updated.error.message);

  const rfce = await admin
    .from("ecf_rfce_transmissions")
    .update({ status: "annulment_unknown", last_error: message })
    .eq("invoice_id", row.invoice_id)
    .eq("dealer_id", row.dealer_id)
    .eq("status", "annulment_pending");
  if (rfce.error) throw new Error(rfce.error.message);
}

async function completeAcceptedAnnulment(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  row: AnnulmentRow
): Promise<AnnulmentResult> {
  try {
    await archiveAnnulmentRequest(admin, row);
    await archiveAnnulmentResponse(admin, row);
    await finalizeAnnulledTransmission(admin, row);
    return { status: "accepted" };
  } catch (error) {
    return {
      status: "unknown",
      error: `DGII confirmó ANECF, pero faltó completar el archivo fiscal local: ${errorMessage(error)}. Reintenta la acción local; no vuelvas a transmitir.`
    };
  }
}

export async function submitAnecfForUnsentInvoice(input: {
  readonly invoiceId: string;
  readonly dealerId: string;
  readonly actorId: string;
  readonly reason: string;
  readonly recipientNotSentConfirmed: boolean;
}): Promise<AnnulmentResult> {
  const admin = createSupabaseAdminClient();
  const reason = input.reason.trim();
  if (!input.recipientNotSentConfirmed) {
    return { status: "not_sent", error: "Confirma que el e-CF no se envió a DGII ni se entregó al receptor." };
  }
  if (reason.length < 5 || reason.length > 500) {
    return { status: "not_sent", error: "Describe el motivo de anulación en 5 a 500 caracteres." };
  }

  let row: AnnulmentRow | null;
  try {
    row = await loadAnnulment(input.invoiceId, input.dealerId);
  } catch (error) {
    return { status: "not_sent", error: `No se pudo consultar la solicitud ANECF: ${errorMessage(error)}` };
  }

  if (row?.status === "accepted") return completeAcceptedAnnulment(admin, row);
  if (row?.status === "unknown") {
    return { status: "unknown", error: row.error ?? "El resultado ANECF es incierto. Verifica el e-NCF en DGII/OFV; no reenvíes la solicitud." };
  }
  if (row?.status === "sending") {
    return { status: "unknown", error: "La solicitud ANECF ya inició un envío. Verifica el e-NCF en DGII/OFV antes de continuar." };
  }

  if (!row) {
    const [{ data: invoice, error: invoiceError }, { data: dealer, error: dealerError }] = await Promise.all([
      admin
        .from("invoices")
        .select("id, dealer_id, ncf, status, issuer_snapshot")
        .eq("id", input.invoiceId)
        .eq("dealer_id", input.dealerId)
        .maybeSingle(),
      admin
        .from("dealers")
        .select("issuer_document, rnc, ecf_cert_enc, ecf_cert_pass_enc")
        .eq("id", input.dealerId)
        .maybeSingle()
    ]);
    if (invoiceError || dealerError) {
      return { status: "not_sent", error: invoiceError?.message ?? dealerError?.message ?? "No se pudo cargar el emisor." };
    }
    if (!invoice || invoice.status === "cancelled" || !/^E(31|32)\d{10}$/.test(invoice.ncf)) {
      return { status: "not_sent", error: "Solo se puede anular una factura e-CF E31/E32 activa." };
    }
    if (!dealer?.ecf_cert_enc || !dealer.ecf_cert_pass_enc) {
      return { status: "not_sent", error: "El certificado e-CF no está configurado." };
    }

    const issuerSnapshot = (invoice.issuer_snapshot ?? {}) as Record<string, unknown>;
    const issuerRnc = String(issuerSnapshot.document ?? dealer.issuer_document ?? dealer.rnc ?? "").replace(/\D/g, "");
    if (!/^(?:\d{9}|\d{11})$/.test(issuerRnc)) {
      return { status: "not_sent", error: "El RNC del emisor no es válido para ANECF." };
    }

    try {
      const certificate = new P12Reader(decryptSecret(dealer.ecf_cert_pass_enc)).getKeyFromStringBase64(
        decryptSecret(dealer.ecf_cert_enc)
      );
      if (!certificate.key || !certificate.cert) throw new Error("El certificado no contiene una clave privada utilizable.");
      const unsignedXml = buildAnecfUnsignedXml({ issuerRnc, encf: invoice.ncf });
      const signedXml = new Signature(certificate.key, certificate.cert).signXml(unsignedXml, "ANECF");
      const signature = validateXMLCertificate(signedXml, { silent: true });
      const configuredCertificate = new X509Certificate(certificate.cert);
      if (!signature.isValid || signature.cert?.fingerprint256 !== configuredCertificate.fingerprint256) {
        throw new Error("No se pudo validar la firma del archivo ANECF con el certificado configurado.");
      }
      const requestSha256 = hashText(signedXml);
      const { data, error } = await admin.rpc("prepare_ecf_annulment", {
        p_dealer_id: input.dealerId,
        p_invoice_id: input.invoiceId,
        p_actor: input.actorId,
        p_reason: reason,
        p_recipient_not_sent_confirmed: true,
        p_request_xml: signedXml,
        p_request_sha256: requestSha256
      });
      if (error || !data) throw new Error(error?.message ?? "No se pudo guardar la solicitud ANECF.");
      row = data as AnnulmentRow;
    } catch (error) {
      return { status: "not_sent", error: `No se pudo preparar ANECF: ${errorMessage(error)}` };
    }
  }

  // A concurrent request may have created the operation while this request was
  // building the signed XML. Respect its state instead of treating it as a
  // failed preparation or attempting a second DGII request.
  if (row.status === "accepted") return completeAcceptedAnnulment(admin, row);
  if (row.status === "unknown") {
    return { status: "unknown", error: row.error ?? "El resultado ANECF es incierto. Verifica el e-NCF en DGII/OFV; no reenvíes la solicitud." };
  }
  if (row.status === "sending") {
    return { status: "unknown", error: "La solicitud ANECF ya inició un envío. Verifica el e-NCF en DGII/OFV antes de continuar." };
  }

  if (row.status !== "prepared") {
    return { status: "unknown", error: "La solicitud ANECF dejó de estar lista para el primer envío; verifica su estado en DGII/OFV." };
  }

  let ecf: ECF;
  let issuerRnc: string;
  try {
    const [{ data: dealer, error: dealerError }, { data: invoice, error: invoiceError }] = await Promise.all([
      admin.from("dealers").select("issuer_document, rnc, ecf_cert_enc, ecf_cert_pass_enc").eq("id", row.dealer_id).maybeSingle(),
      admin.from("invoices").select("ncf, issuer_snapshot").eq("id", row.invoice_id).eq("dealer_id", row.dealer_id).maybeSingle()
    ]);
    if (dealerError || invoiceError) throw new Error(dealerError?.message ?? invoiceError?.message ?? "No se pudo cargar el emisor.");
    if (!dealer?.ecf_cert_enc || !dealer.ecf_cert_pass_enc || !invoice || invoice.ncf !== row.encf) {
      throw new Error("La configuración fiscal o el e-NCF de la solicitud cambió.");
    }
    const issuerSnapshot = (invoice.issuer_snapshot ?? {}) as Record<string, unknown>;
    issuerRnc = String(issuerSnapshot.document ?? dealer.issuer_document ?? dealer.rnc ?? "").replace(/\D/g, "");
    if (!/^(?:\d{9}|\d{11})$/.test(issuerRnc)) throw new Error("El identificador del emisor no es válido para ANECF.");
    const certificate = new P12Reader(decryptSecret(dealer.ecf_cert_pass_enc)).getKeyFromStringBase64(
      decryptSecret(dealer.ecf_cert_enc)
    );
    if (!certificate.key || !certificate.cert) throw new Error("El certificado no contiene una clave privada utilizable.");
    ecf = new ECF({ key: certificate.key, cert: certificate.cert }, ecfEnvironment());
  } catch (error) {
    return { status: "not_sent", error: `No se inició el envío ANECF: ${errorMessage(error)}` };
  }

  try {
    const token = await ecf.authenticate();
    if (!token?.token) return { status: "not_sent", error: "La autenticación DGII no devolvió un token; no se envió ANECF." };
  } catch (error) {
    return { status: "not_sent", error: `Falló la autenticación DGII; ANECF no se envió: ${errorMessage(error)}` };
  }

  try {
    await archiveAnnulmentRequest(admin, row);
  } catch (error) {
    return { status: "not_sent", error: `No se envió ANECF porque falló el archivo del XML firmado: ${errorMessage(error)}` };
  }

  const claimed = await admin
    .from("ecf_annulments")
    .update({ status: "sending", attempts: 1, sent_at: new Date().toISOString(), error: null })
    .eq("id", row.id)
    .eq("status", "prepared")
    .eq("attempts", 0)
    .select("id")
    .maybeSingle();
  if (claimed.error) return { status: "not_sent", error: `No se pudo reservar el primer envío ANECF: ${claimed.error.message}` };
  if (!claimed.data) {
    return { status: "unknown", error: "Otra solicitud inició el envío ANECF. Verifica DGII/OFV antes de continuar." };
  }

  let rawResponse: Awaited<ReturnType<ECF["voidENCF"]>>;
  try {
    rawResponse = await ecf.voidENCF(row.request_xml, `${issuerRnc}${row.encf}.xml`);
  } catch (error) {
    const message = `DGII no confirmó el resultado ANECF (${errorMessage(error)}). Verifica el e-NCF en DGII/OFV; no reenvíes.`;
    const marked = await admin.from("ecf_annulments").update({ status: "unknown", error: message }).eq("id", row.id).eq("status", "sending");
    if (marked.error) return { status: "unknown", error: `${message} No se pudo guardar el estado incierto: ${marked.error.message}` };
    try {
      await markAnnulmentUnknown(admin, row, message);
    } catch (markError) {
      return { status: "unknown", error: `${message} No se pudo propagar el bloqueo: ${errorMessage(markError)}` };
    }
    return { status: "unknown", error: message };
  }

  const serialized = responseJson(rawResponse);
  const receivedAt = serialized ? new Date().toISOString() : null;
  const classification = classifyAnecfResponse(rawResponse, issuerRnc);
  const responseRow: AnnulmentRow = {
    ...row,
    status: classification.status,
    response: serialized?.body ?? null,
    response_received_at: receivedAt,
    response_sha256: serialized?.sha256 ?? null,
    sent_at: row.sent_at ?? new Date().toISOString(),
    attempts: 1,
    error: classification.status === "accepted" ? null : classification.message
  };
  const saved = await admin
    .from("ecf_annulments")
    .update({
      status: responseRow.status,
      response: responseRow.response,
      response_received_at: responseRow.response_received_at,
      response_sha256: responseRow.response_sha256,
      error: responseRow.error
    })
    .eq("id", row.id)
    .eq("status", "sending");
  if (saved.error) {
    try {
      await markAnnulmentUnknown(admin, row, `DGII respondió, pero no se pudo guardar su estado: ${saved.error.message}`);
    } catch {
      // Keep the invoice blocked even if the detailed operation update failed.
      await admin.from("ecf_transmissions")
        .update({ status: "annulment_unknown", error: "DGII respondió, pero el estado ANECF no se pudo guardar. Verifica DGII/OFV." })
        .eq("id", row.transmission_id)
        .eq("dealer_id", row.dealer_id)
        .in("status", ["annulment_pending", "annulment_unknown"]);
    }
    return { status: "unknown", error: `DGII respondió, pero no se pudo archivar el estado ANECF: ${saved.error.message}. Verifica DGII/OFV.` };
  }

  if (classification.status !== "accepted") {
    try {
      await markAnnulmentUnknown(admin, row, classification.message);
    } catch (error) {
      return { status: "unknown", error: `${classification.message} No se pudo completar el bloqueo local: ${errorMessage(error)}` };
    }
  }

  if (serialized && receivedAt) {
    try {
      await archiveAnnulmentResponse(admin, responseRow);
    } catch (error) {
      return { status: "unknown", error: `La respuesta ANECF se guardó, pero falló su artefacto fiscal: ${errorMessage(error)}. Reintenta solo la acción local.` };
    }
  }

  if (classification.status === "accepted") return completeAcceptedAnnulment(admin, responseRow);
  return {
    status: "unknown",
    error: `${classification.message || "ANECF no confirmó la anulación completa."} Verifica el e-NCF en DGII/OFV; no se reenvió.`
  };
}
