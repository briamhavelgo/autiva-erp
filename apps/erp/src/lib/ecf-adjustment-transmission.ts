import {
  ECF,
  P12Reader,
  Signature,
  Transformer,
  generateEcfQRCodeURL,
  getCodeSixDigitfromSignature
} from "dgii-ecf";
import { decryptPii, decryptSecret, type Json } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { type EcfInvoiceInput, buildEcfJson } from "./ecf";
import {
  archiveArtifact,
  ecfEnvironment,
  errorMessage,
  hashText,
  persistResponseArtifact,
  responseJson,
  responseMessage,
  responseStatus,
  retentionDate,
  signedXmlMatchesCertificate,
  type EcfRefreshResult
} from "./ecf-transmission";
import { dateKeyInSantoDomingo } from "./tax-date";

export type AdjustmentEcfSource = {
  readonly ecf_type: string;
  readonly modification_code: string;
  readonly reason: string;
  readonly amount: number;
  readonly itbis: number;
  readonly currency: string;
  readonly encf: string | null;
  readonly sequence_expires_at: string | null;
};

export type AdjustmentInvoiceSource = {
  readonly ncf: string;
  readonly ncf_type: string;
  readonly issue_date: string;
  readonly due_date: string | null;
  readonly payment_condition: string | null;
  readonly customer_name: string;
};

export function getCreditNoteItbisIndicator(
  originalIssueDate: string,
  creditNoteIssueDate: string
): "0" | "1" {
  const parseDate = (value: string): number => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Fecha de e-CF inválida para la nota de crédito.");
    const timestamp = Date.parse(`${value}T00:00:00.000Z`);
    if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value) {
      throw new Error("Fecha de e-CF inválida para la nota de crédito.");
    }
    return timestamp;
  };

  const elapsedDays = (parseDate(creditNoteIssueDate) - parseDate(originalIssueDate)) / 86_400_000;
  if (elapsedDays < 0) throw new Error("La fecha de la nota de crédito no puede ser anterior al e-CF afectado.");
  return elapsedDays > 30 ? "1" : "0";
}

/**
 * Nota E33/E34 como una única línea contra el e-CF original. Pura para que el
 * XML sea testeable sin tocar certificados ni DGII; la fecha de emisión es la
 * fecha local de RD del día del envío.
 */
export function buildAdjustmentEcfInput(
  adjustment: AdjustmentEcfSource,
  invoice: AdjustmentInvoiceSource,
  order: { readonly exchange_rate: number | null } | null,
  issuer: { readonly rnc: string; readonly name: string; readonly address: string },
  customer: { readonly name: string; readonly rnc: string | null },
  now: Date = new Date()
): EcfInvoiceInput {
  if (adjustment.ecf_type !== "E33" && adjustment.ecf_type !== "E34") {
    throw new Error("Tipo de nota e-CF inválido; se espera E33 o E34.");
  }
  if (!adjustment.encf) throw new Error("La nota e-CF no tiene e-NCF reservado.");
  const code = adjustment.modification_code;
  if (code !== "1" && code !== "2" && code !== "3") throw new Error("Código de modificación inválido.");
  const isMemo = code === "2";
  const amount = isMemo ? 0 : adjustment.amount;
  const itbis = isMemo ? 0 : adjustment.itbis;
  const label = adjustment.ecf_type === "E34" ? "crédito" : "débito";
  const issueDate = dateKeyInSantoDomingo(now);
  const creditNoteIndicator = adjustment.ecf_type === "E34"
    ? getCreditNoteItbisIndicator(invoice.issue_date, issueDate)
    : null;
  if (creditNoteIndicator === "1" && itbis > 0) {
    throw new Error("Una nota de crédito emitida después de 30 días no puede rebajar ITBIS.");
  }

  return {
    encf: adjustment.encf,
    ncfType: invoice.ncf_type === "B01" ? "B01" : "B02",
    ecfType: adjustment.ecf_type === "E34" ? "34" : "33",
    issueDate,
    dueDate: invoice.due_date,
    paymentCondition: invoice.payment_condition,
    currency: adjustment.currency,
    exchangeRate: order?.exchange_rate ?? null,
    sequenceExpiresAt: adjustment.sequence_expires_at,
    issuer,
    customer: { name: customer.name, rnc: customer.rnc },
    lines: [
      {
        // NombreItem del XSD e-CF admite máximo 80 caracteres.
        description: `Nota de ${label} ${adjustment.ecf_type} a ${invoice.ncf}: ${adjustment.reason}`.slice(0, 80),
        qty: 1,
        unitPrice: amount,
        amount,
        itbis,
        itbisRate: itbis > 0 ? 18 : 0,
        isExempt: itbis === 0
      }
    ],
    reference: {
      modifiedNcf: invoice.ncf,
      modifiedDate: invoice.issue_date,
      modificationCode: code,
      ...(creditNoteIndicator !== null ? { creditNoteIndicator } : {})
    }
  };
}

export type EcfAdjustmentResult =
  | { readonly ok: true; readonly status: string }
  | { readonly ok: false; readonly status: string; readonly error: string };

type AdjustmentRow = {
  id: string;
  dealer_id: string;
  original_invoice_id: string;
  ecf_type: string;
  modification_code: string;
  reason: string;
  status: string;
  amount: number;
  itbis: number;
  total: number;
  currency: string;
  encf: string | null;
  sequence_expires_at: string | null;
  signed_xml: string | null;
  signed_xml_sha256: string | null;
  qr_url: string | null;
  qr_sha256: string | null;
  security_code: string | null;
  dgii_track_id: string | null;
  dgii_response: Json | null;
  response_received_at: string | null;
  response_sha256: string | null;
  error: string | null;
  attempts: number;
  applied_at: string | null;
  retain_until: string;
};

type AdjustmentInvoiceRow = AdjustmentInvoiceSource & {
  dealer_id: string;
  issuer_snapshot: Json | null;
  customer_snapshot: Json | null;
  sale_orders: { exchange_rate: number | null } | null;
};

type AdjustmentDealerRow = {
  name: string;
  legal_name: string;
  issuer_document: string | null;
  rnc: string | null;
  address: string | null;
  ecf_cert_enc: string | null;
  ecf_cert_pass_enc: string | null;
};

async function loadAdjustmentContext(adjustmentId: string) {
  const admin = createSupabaseAdminClient();
  const adjustmentResult = await admin
    .from("ecf_adjustments")
    .select("id, dealer_id, original_invoice_id, ecf_type, modification_code, reason, status, amount, itbis, total, currency, encf, sequence_expires_at, signed_xml, signed_xml_sha256, qr_url, qr_sha256, security_code, dgii_track_id, dgii_response, response_received_at, response_sha256, error, attempts, applied_at, retain_until")
    .eq("id", adjustmentId)
    .maybeSingle<AdjustmentRow>();
  if (adjustmentResult.error) throw new Error(adjustmentResult.error.message);
  const adjustment = adjustmentResult.data;

  const invoiceResult = adjustment
    ? await admin
        .from("invoices")
        .select("id, dealer_id, ncf, ncf_type, issue_date, due_date, payment_condition, currency, customer_name, issuer_snapshot, customer_snapshot, sale_orders!invoices_order_id_fkey(exchange_rate)")
        .eq("id", adjustment.original_invoice_id)
        .eq("dealer_id", adjustment.dealer_id)
        .maybeSingle<AdjustmentInvoiceRow>()
    : { data: null, error: null };
  if (invoiceResult.error) throw new Error(invoiceResult.error.message);
  const invoice = invoiceResult.data;

  const dealerResult = adjustment && invoice
    ? await admin
        .from("dealers")
        .select("name, legal_name, issuer_document, rnc, address, ecf_cert_enc, ecf_cert_pass_enc")
        .eq("id", adjustment.dealer_id)
        .maybeSingle<AdjustmentDealerRow>()
    : { data: null, error: null };
  if (dealerResult.error) throw new Error(dealerResult.error.message);

  return { admin, adjustment, invoice, order: invoice?.sale_orders ?? null, dealer: dealerResult.data };
}

async function applyAcceptedAdjustment(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  adjustment: AdjustmentRow,
  status: string
): Promise<EcfAdjustmentResult> {
  const { error } = await admin.rpc("apply_accepted_ecf_adjustment", {
    p_adjustment_id: adjustment.id,
    p_dealer_id: adjustment.dealer_id
  });
  if (error) {
    return { ok: false, status, error: `La nota fue aceptada por DGII pero no se pudo contabilizar: ${error.message}. Reintenta desde la factura; el estado aceptado no se pierde.` };
  }
  return { ok: true, status };
}

/** Transmite (o retransmite) una nota E33/E34 al patrón full e-CF, sin ruta RFCE. */
export async function transmitEcfAdjustment(adjustmentId: string): Promise<EcfAdjustmentResult> {
  let context: Awaited<ReturnType<typeof loadAdjustmentContext>>;
  try {
    context = await loadAdjustmentContext(adjustmentId);
  } catch (error) {
    return { ok: false, status: "error", error: errorMessage(error) };
  }
  const { admin, adjustment, invoice, order, dealer } = context;
  if (!adjustment) return { ok: false, status: "error", error: "Nota e-CF no encontrada." };
  if (!invoice) return { ok: false, status: "error", error: "La factura original de la nota no existe." };
  if (!adjustment.encf) return { ok: false, status: "error", error: "La nota no tiene e-NCF reservado." };
  if (!dealer?.ecf_cert_enc || !dealer.ecf_cert_pass_enc) {
    return { ok: false, status: "error", error: "Certificado e-CF no configurado. Súbelo en Configuración." };
  }

  if (adjustment.status === "accepted" || adjustment.status === "accepted_conditional") {
    if (adjustment.applied_at) {
      return { ok: false, status: "error", error: `La nota ${adjustment.encf} ya fue aceptada y contabilizada; no se volverá a enviar.` };
    }
    // Recupera el caso "aceptada por DGII pero sin contabilizar": el RPC es idempotente.
    return applyAcceptedAdjustment(admin, adjustment, adjustment.status);
  }
  if (adjustment.status === "rejected") {
    return { ok: false, status: "error", error: `La nota ${adjustment.encf} fue rechazada por la DGII; no se volverá a enviar.` };
  }
  if (adjustment.dgii_track_id || adjustment.status === "sent" || adjustment.status === "unknown") {
    return { ok: false, status: "unknown", error: adjustment.error ?? "La DGII pudo haber recibido la nota. Consulta DGII/OFV por e-NCF antes de reintentar." };
  }
  if (!["pending", "signed", "not_sent", "error"].includes(adjustment.status)) {
    return { ok: false, status: "error", error: `Estado de la nota no transmisible: ${adjustment.status}.` };
  }

  try {
    const certificate = new P12Reader(decryptSecret(dealer.ecf_cert_pass_enc)).getKeyFromStringBase64(
      decryptSecret(dealer.ecf_cert_enc)
    );
    if (!certificate.key || !certificate.cert) throw new Error("El certificado no tiene clave privada utilizable.");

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

    const built = buildEcfJson(buildAdjustmentEcfInput(
      adjustment,
      invoice,
      order,
      {
        rnc: issuerRnc,
        name: String(issuerSnapshot.legal_name ?? issuerSnapshot.name ?? dealer.legal_name ?? dealer.name ?? ""),
        address: String(issuerSnapshot.address ?? dealer.address ?? "")
      },
      { name: invoice.customer_name, rnc: customerRnc }
    ));

    let signedXml = adjustment.signed_xml;
    let securityCode = adjustment.security_code ?? "";
    let qrUrl = adjustment.qr_url ?? "";
    let signedSha256 = adjustment.signed_xml_sha256 ?? "";
    let qrSha256 = adjustment.qr_sha256 ?? "";
    const retainUntil = retentionDate(adjustment.retain_until);
    if (signedXml) {
      // El contenido firmado es inmutable (trigger protect_signed_ecf_content): validar y reutilizar, nunca re-firmar.
      if (!signedSha256 || hashText(signedXml) !== signedSha256 || !signedXmlMatchesCertificate(signedXml, certificate.cert)) {
        throw new Error("El XML firmado archivado no coincide con su hash o certificado. No se volverá a firmar ni a transmitir.");
      }
      if (!securityCode || !qrUrl || !qrSha256 || hashText(qrUrl) !== qrSha256) {
        throw new Error("El XML firmado no tiene un QR íntegro archivado. Se requiere revisión antes de transmitir.");
      }
    } else {
      if (adjustment.status === "signed") throw new Error("La nota figura firmada pero no conserva su XML.");
      const xml = new Transformer().json2xml(built.json);
      signedXml = new Signature(certificate.key, certificate.cert).signXml(xml, "ECF");
      securityCode = getCodeSixDigitfromSignature(signedXml) ?? "";
      if (!securityCode) throw new Error("No se pudo obtener el código de seguridad de la firma e-CF.");
      qrUrl = generateEcfQRCodeURL(
        issuerRnc,
        customerRnc ?? "",
        adjustment.encf,
        built.montoTotal.toFixed(2),
        built.fechaEmision,
        built.fechaFirma,
        securityCode,
        ecfEnvironment()
      );
      signedSha256 = hashText(signedXml);
      qrSha256 = hashText(qrUrl);
      const persisted = await admin
        .from("ecf_adjustments")
        .update({
          status: "signed",
          signed_xml: signedXml,
          signed_xml_sha256: signedSha256,
          security_code: securityCode,
          qr_url: qrUrl,
          qr_sha256: qrSha256,
          error: null
        })
        .eq("id", adjustment.id)
        .eq("status", adjustment.status)
        .is("signed_xml", null)
        .select("id")
        .maybeSingle();
      if (persisted.error) throw new Error(`No se pudo guardar la nota e-CF firmada: ${persisted.error.message}`);
      if (!persisted.data) {
        return { ok: false, status: "unknown", error: "Otra acción cambió la nota. Revisa su estado antes de continuar." };
      }
    }
    if (!signedXml || !qrUrl) throw new Error("No se pudo recuperar la nota e-CF firmada y su QR.");

    await archiveArtifact({
      admin,
      dealerId: adjustment.dealer_id,
      invoiceId: adjustment.original_invoice_id,
      sourceTable: "ecf_adjustments",
      sourceId: adjustment.id,
      artifactType: "signed_ecf_xml",
      content: signedXml,
      mimeType: "application/xml",
      sha256: signedSha256,
      retainUntil
    });
    await archiveArtifact({
      admin,
      dealerId: adjustment.dealer_id,
      invoiceId: adjustment.original_invoice_id,
      sourceTable: "ecf_adjustments",
      sourceId: adjustment.id,
      artifactType: "ecf_qr_url",
      content: qrUrl,
      mimeType: "text/plain",
      sha256: qrSha256,
      retainUntil
    });

    const ecf = new ECF({ key: certificate.key, cert: certificate.cert }, ecfEnvironment());
    try {
      await ecf.authenticate();
    } catch (error) {
      await admin.from("ecf_adjustments").update({
        status: "not_sent",
        error: `No se envió: autenticación DGII fallida (${errorMessage(error)}).`
      }).eq("id", adjustment.id).in("status", ["signed", "not_sent"]);
      return { ok: false, status: "not_sent", error: `No se envió la nota porque falló la autenticación: ${errorMessage(error)}` };
    }
    const claim = await admin.from("ecf_adjustments").update({
      status: "unknown",
      attempts: adjustment.attempts + 1,
      error: null,
      last_checked_at: new Date().toISOString()
    }).eq("id", adjustment.id).in("status", ["signed", "not_sent"]).is("dgii_track_id", null).select("id").maybeSingle();
    if (claim.error) return { ok: false, status: "error", error: claim.error.message };
    if (!claim.data) {
      return { ok: false, status: "unknown", error: "Otra acción inició el envío de la nota. Consulta DGII/OFV por e-NCF antes de reintentar." };
    }

    let rawResponse: unknown;
    try {
      rawResponse = await ecf.sendElectronicDocument<unknown>(signedXml, `${issuerRnc}${adjustment.encf}.xml`);
    } catch (error) {
      const message = `No se confirmó la recepción de la nota e-CF (${errorMessage(error)}). Consulta DGII/OFV por e-NCF antes de reintentar.`;
      await admin.from("ecf_adjustments").update({ status: "unknown", error: message, last_checked_at: new Date().toISOString() }).eq("id", adjustment.id);
      return { ok: false, status: "unknown", error: message };
    }

    const serialized = responseJson(rawResponse);
    const receivedAt = serialized ? new Date().toISOString() : null;
    const classified = responseStatus(rawResponse);
    const record = rawResponse && typeof rawResponse === "object" && !Array.isArray(rawResponse)
      ? rawResponse as Record<string, unknown>
      : null;
    const trackId = typeof record?.trackId === "string" ? record.trackId.trim() : "";
    // Solo se da por aceptada/rechazada con cuerpo de respuesta archivable; sin trackId queda "unknown".
    const finalStatus = !trackId ? "unknown" : serialized && classified !== "unknown" ? classified : "sent";
    const now = new Date().toISOString();
    const update = await admin.from("ecf_adjustments").update({
      status: finalStatus,
      dgii_track_id: trackId || null,
      error: finalStatus === "rejected"
        ? responseMessage(rawResponse) ?? "Rechazada por la DGII; consulte el estado del trackId."
        : finalStatus === "unknown"
          ? responseMessage(rawResponse) ?? "La respuesta DGII no contiene trackId. Consulta DGII/OFV por e-NCF antes de reintentar."
          : null,
      dgii_response: serialized?.body ?? null,
      response_received_at: receivedAt,
      response_sha256: serialized?.sha256 ?? null,
      sent_at: now,
      last_checked_at: now
    }).eq("id", adjustment.id);
    if (update.error) {
      return { ok: false, status: "unknown", error: `DGII respondió, pero no se pudo guardar el resultado: ${update.error.message}. Consulta DGII/OFV antes de reintentar.` };
    }
    if (serialized && receivedAt) {
      try {
        await persistResponseArtifact({
          admin,
          dealerId: adjustment.dealer_id,
          invoiceId: adjustment.original_invoice_id,
          sourceTable: "ecf_adjustments",
          sourceId: adjustment.id,
          retainUntil,
          response: serialized.body,
          responseHash: serialized.sha256,
          receivedAt
        });
      } catch (error) {
        return { ok: false, status: "unknown", error: `Resultado guardado en la nota, pero falló el archivo del artefacto: ${errorMessage(error)}. Consulta DGII/OFV antes de reintentar.` };
      }
    }

    if (finalStatus === "accepted" || finalStatus === "accepted_conditional") {
      return applyAcceptedAdjustment(admin, adjustment, finalStatus);
    }
    if (finalStatus === "rejected") {
      return { ok: false, status: "rejected", error: responseMessage(rawResponse) ?? "Rechazada por la DGII; revisa la respuesta antes de corregir la nota." };
    }
    if (finalStatus === "unknown") {
      return { ok: false, status: "unknown", error: responseMessage(rawResponse) ?? "La respuesta DGII no contiene trackId. Consulta DGII/OFV por e-NCF antes de reintentar." };
    }
    return { ok: true, status: "sent" };
  } catch (error) {
    return { ok: false, status: "error", error: errorMessage(error) };
  }
}

/** Consulta on-demand del trackId de una nota y la contabiliza si queda aceptada. */
export async function refreshEcfAdjustmentStatus(adjustmentId: string): Promise<EcfRefreshResult> {
  let context: Awaited<ReturnType<typeof loadAdjustmentContext>>;
  try {
    context = await loadAdjustmentContext(adjustmentId);
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
  const { admin, adjustment } = context;
  if (!adjustment) return { ok: false, error: "Nota e-CF no encontrada." };
  if (!adjustment.dgii_track_id) {
    return { ok: false, error: "Esta nota no tiene trackId. Para saber su estado consulta DGII/OFV por e-NCF; no reenvíes un resultado incierto." };
  }
  if (adjustment.status === "accepted" || adjustment.status === "accepted_conditional" || adjustment.status === "rejected") {
    if (adjustment.status !== "rejected" && !adjustment.applied_at) {
      const applied = await applyAcceptedAdjustment(admin, adjustment, adjustment.status);
      return applied.ok ? { ok: true, status: adjustment.status } : { ok: false, error: applied.error };
    }
    return { ok: true, status: adjustment.status };
  }

  try {
    const response = await new ECF({ key: undefined, cert: undefined }, ecfEnvironment()).statusTrackId(adjustment.dgii_track_id);
    const status = responseStatus(response);
    const message = responseMessage(response);
    const serialized = responseJson(response);
    const receivedAt = serialized ? new Date().toISOString() : null;
    const now = new Date().toISOString();
    const updated = await admin.from("ecf_adjustments").update({
      status,
      error: status === "rejected"
        ? message ?? "Rechazada por la DGII"
        : status === "unknown"
          ? "La DGII devolvió un estado no reconocido; verifique el comprobante en DGII/OFV."
          : null,
      dgii_response: serialized?.body ?? null,
      response_received_at: receivedAt,
      response_sha256: serialized?.sha256 ?? null,
      last_checked_at: now
    }).eq("id", adjustment.id);
    if (updated.error) return { ok: false, error: `No se pudo guardar la respuesta DGII: ${updated.error.message}` };
    if (serialized && receivedAt) {
      try {
        await persistResponseArtifact({
          admin,
          dealerId: adjustment.dealer_id,
          invoiceId: adjustment.original_invoice_id,
          sourceTable: "ecf_adjustments",
          sourceId: adjustment.id,
          retainUntil: retentionDate(adjustment.retain_until),
          response: serialized.body,
          responseHash: serialized.sha256,
          receivedAt
        });
      } catch (error) {
        return { ok: false, error: `Respuesta guardada en la nota, pero falló el archivo del artefacto: ${errorMessage(error)}` };
      }
    }
    if (status === "accepted" || status === "accepted_conditional") {
      return applyAcceptedAdjustment(admin, adjustment, status);
    }
    return { ok: true, status };
  } catch (error) {
    return { ok: false, error: errorMessage(error) };
  }
}
