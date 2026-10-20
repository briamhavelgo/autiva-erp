import { createHash, X509Certificate } from "node:crypto";
import {
  ECF,
  ENVIRONMENT,
  Signature,
  Transformer,
  convertECF32ToRFCE,
  validateXMLCertificate
} from "dgii-ecf";
import { z } from "zod";

const RFCE_MAX_EXCLUSIVE_DOP = 250_000;
const xmlText = z.object({ _text: z.coerce.string() });
const summaryResponseSchema = z.object({
  codigo: z.number().int(),
  estado: z.enum(["Aceptado", "Rechazado", "Aceptado Condicional"]),
  mensajes: z.array(z.object({ valor: z.string(), codigo: z.number().int() })).optional(),
  encf: z.string(),
  secuenciaUtilizada: z.boolean()
});
const responseBodySchema = z.json();

export type RfceResponseBody = z.infer<typeof responseBodySchema>;

const rfceSchema = z.object({
  RFCE: z.object({
    Encabezado: z.object({
      IdDoc: z.object({
        TipoeCF: xmlText,
        eNCF: xmlText
      }),
      Emisor: z.object({ RNCEmisor: xmlText }),
      Totales: z.object({
        MontoTotal: xmlText
      }),
      CodigoSeguridadeCF: xmlText
    })
  })
});

export type RfceCertificate = {
  readonly key: string;
  readonly cert: string;
};

export type PreparedRfce = {
  readonly issuerRnc: string;
  readonly encf: string;
  readonly amountDop: number;
  readonly securityCode: string;
  readonly signedRfceXml: string;
  readonly sha256: string;
  readonly filename: string;
};

export class RfceEligibilityError extends Error {
  readonly code: "INVALID_SIGNED_ECF" | "NOT_E32" | "THRESHOLD_NOT_MET";

  constructor(code: RfceEligibilityError["code"], message: string) {
    super(message);
    this.name = "RfceEligibilityError";
    this.code = code;
  }
}

export function prepareRfceForSignedE32(input: {
  readonly issuerRnc: string;
  readonly signedEcfXml: string;
  readonly certificate: RfceCertificate;
}): PreparedRfce {
  const sourceSignature = validateXMLCertificate(input.signedEcfXml, { silent: true });
  if (!sourceSignature.isValid || !sourceSignature.cert) {
    throw new RfceEligibilityError("INVALID_SIGNED_ECF", "El e-CF E32 debe tener una firma digital válida antes de generar su RFCE.");
  }

  let configuredCertificate: X509Certificate;
  try {
    configuredCertificate = new X509Certificate(input.certificate.cert);
  } catch {
    throw new RfceEligibilityError("INVALID_SIGNED_ECF", "El certificado configurado no es válido.");
  }
  if (sourceSignature.cert.fingerprint256 !== configuredCertificate.fingerprint256) {
    throw new RfceEligibilityError("INVALID_SIGNED_ECF", "El e-CF fue firmado con un certificado distinto al configurado para este emisor.");
  }

  let converted: ReturnType<typeof convertECF32ToRFCE>;
  try {
    converted = convertECF32ToRFCE(input.signedEcfXml);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "XML e-CF inválido";
    throw new RfceEligibilityError("INVALID_SIGNED_ECF", detail);
  }

  const parsed = rfceSchema.safeParse(new Transformer().xml2Json(converted.xml));
  if (!parsed.success) {
    throw new RfceEligibilityError("INVALID_SIGNED_ECF", "El XML e-CF no contiene un RFCE válido.");
  }

  const { IdDoc, Emisor, Totales, CodigoSeguridadeCF } = parsed.data.RFCE.Encabezado;
  const encf = IdDoc.eNCF._text;
  const issuerRnc = input.issuerRnc.replace(/\D/g, "");
  const sourceIssuerRnc = Emisor.RNCEmisor._text.replace(/\D/g, "");
  const amountDop = Number(Totales.MontoTotal._text);
  if (IdDoc.TipoeCF._text !== "32" || !/^E32\d{10}$/.test(encf)) {
    throw new RfceEligibilityError("NOT_E32", "El RFCE solo aplica a facturas de consumo electrónicas E32.");
  }
  if (!/^\d{9}$/.test(issuerRnc) || sourceIssuerRnc !== issuerRnc) {
    throw new RfceEligibilityError("INVALID_SIGNED_ECF", "El RNC del emisor no coincide con el E32 firmado.");
  }
  if (CodigoSeguridadeCF._text !== converted.securityCode) {
    throw new RfceEligibilityError("INVALID_SIGNED_ECF", "El código de seguridad del RFCE no coincide con la firma del e-CF.");
  }
  if (!(amountDop >= 0 && amountDop < RFCE_MAX_EXCLUSIVE_DOP)) {
    throw new RfceEligibilityError(
      "THRESHOLD_NOT_MET",
      "El RFCE solo aplica cuando el monto total en DOP es menor de RD$250,000."
    );
  }

  const signedRfceXml = new Signature(input.certificate.key, input.certificate.cert).signXml(converted.xml, "RFCE");
  const rfceSignature = validateXMLCertificate(signedRfceXml, { silent: true });
  if (!rfceSignature.isValid || rfceSignature.cert?.fingerprint256 !== configuredCertificate.fingerprint256) {
    throw new RfceEligibilityError("INVALID_SIGNED_ECF", "No se pudo validar la firma digital del RFCE generado.");
  }
  return {
    issuerRnc,
    encf,
    amountDop,
    securityCode: CodigoSeguridadeCF._text,
    signedRfceXml,
    sha256: createHash("sha256").update(signedRfceXml).digest("hex"),
    filename: `${issuerRnc}${encf}.xml`
  };
}

export type RfceSubmissionResult =
  | { readonly status: "preparation_failed"; readonly error: string }
  | ({ readonly status: "accepted" | "accepted_conditional" | "rejected"; readonly response: z.infer<typeof summaryResponseSchema> } & PreparedRfce)
  | ({ readonly status: "not_sent"; readonly error: string } & PreparedRfce)
  | ({ readonly status: "unknown"; readonly error: string; readonly receivedResponse?: RfceResponseBody } & PreparedRfce);

type RfceSummaryClient = {
  authenticate(): Promise<unknown>;
  sendSummary(signedXml: string, filename: string): Promise<unknown>;
};

function isJsonArray(value: RfceResponseBody): value is RfceResponseBody[] {
  return Array.isArray(value);
}

function canonicalJson(value: RfceResponseBody): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (isJsonArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  return `{${Object.entries(value).sort(([left], [right]) => left.localeCompare(right))
    .map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(",")}}`;
}

export function hashRfceResponse(response: unknown): string {
  const parsed = responseBodySchema.parse(response);
  return createHash("sha256").update(canonicalJson(parsed)).digest("hex");
}

function environment(value: "test" | "cert" | "prod"): ENVIRONMENT {
  switch (value) {
    case "test":
      return ENVIRONMENT.DEV;
    case "cert":
      return ENVIRONMENT.CERT;
    case "prod":
      return ENVIRONMENT.PROD;
  }
}

export async function submitRfceForSignedE32(input: {
  readonly issuerRnc: string;
  readonly signedEcfXml: string;
  readonly certificate: RfceCertificate;
  readonly environment: "test" | "cert" | "prod";
}): Promise<RfceSubmissionResult> {
  let prepared: PreparedRfce;
  try {
    prepared = prepareRfceForSignedE32(input);
  } catch (error) {
    return { status: "preparation_failed", error: error instanceof Error ? error.message : "No se pudo preparar el RFCE." };
  }
  return sendPreparedRfce({ prepared, certificate: input.certificate, environment: input.environment });
}

function validatePreparedRfce(prepared: PreparedRfce, certificate: RfceCertificate): string | null {
  const actualHash = createHash("sha256").update(prepared.signedRfceXml).digest("hex");
  if (actualHash !== prepared.sha256) return "El hash no coincide con el RFCE firmado.";

  const signature = validateXMLCertificate(prepared.signedRfceXml, { silent: true });
  if (!signature.isValid || !signature.cert) return "La firma digital del RFCE no es válida.";

  try {
    const configuredCertificate = new X509Certificate(certificate.cert);
    if (signature.cert.fingerprint256 !== configuredCertificate.fingerprint256) {
      return "El RFCE fue firmado con un certificado distinto al configurado para este emisor.";
    }
  } catch {
    return "El certificado configurado no es válido.";
  }

  try {
    const parsed = rfceSchema.safeParse(new Transformer().xml2Json(prepared.signedRfceXml));
    if (!parsed.success) return "El XML firmado no cumple con la estructura RFCE esperada.";
    const header = parsed.data.RFCE.Encabezado;
    const amountDop = Number(header.Totales.MontoTotal._text);
    if (header.IdDoc.TipoeCF._text !== "32" || header.IdDoc.eNCF._text !== prepared.encf) {
      return "El RFCE archivado no corresponde al e-NCF que se va a remitir.";
    }
    if (header.Emisor.RNCEmisor._text.replace(/\D/g, "") !== prepared.issuerRnc || !/^\d{9}$/.test(prepared.issuerRnc)) {
      return "El RFCE archivado no corresponde al RNC configurado.";
    }
    if (header.CodigoSeguridadeCF._text !== prepared.securityCode) return "El código de seguridad archivado no coincide.";
    if (!(amountDop >= 0 && amountDop < RFCE_MAX_EXCLUSIVE_DOP) || amountDop !== prepared.amountDop) {
      return "El RFCE archivado no cumple el umbral de monto en DOP.";
    }
    if (prepared.filename !== `${prepared.issuerRnc}${prepared.encf}.xml`) return "El nombre del RFCE no coincide con el RNC y e-NCF.";
  } catch {
    return "No se pudo leer el RFCE firmado.";
  }
  return null;
}

export async function sendPreparedRfce(input: {
  readonly prepared: PreparedRfce;
  readonly certificate: RfceCertificate;
  readonly environment: "test" | "cert" | "prod";
  readonly client?: RfceSummaryClient;
}): Promise<RfceSubmissionResult> {
  const { prepared } = input;
  const invalid = validatePreparedRfce(prepared, input.certificate);
  if (invalid) return { status: "not_sent", ...prepared, error: invalid };

  const client = input.client ?? new ECF(input.certificate, environment(input.environment));
  try {
    await client.authenticate();
  } catch {
    return {
      status: "not_sent",
      ...prepared,
      error: "No se pudo autenticar con Recepción de Resumen Factura de Consumo; el RFCE no se envió."
    };
  }

  let response: unknown;
  try {
    response = await client.sendSummary(prepared.signedRfceXml, prepared.filename);
  } catch {
    return {
      status: "unknown",
      ...prepared,
      error: "No se confirmó la recepción del RFCE. Consulta la DGII antes de volver a enviarlo."
    };
  }

  const validatedResponse = summaryResponseSchema.safeParse(response);
  if (!validatedResponse.success || validatedResponse.data.encf !== prepared.encf) {
    const received = responseBodySchema.safeParse(response);
    return {
      status: "unknown",
      ...prepared,
      error: "La respuesta de Recepción de Resumen no corresponde a este e-NCF; consulta la DGII antes de volver a enviarlo.",
      ...(received.success && received.data !== null ? { receivedResponse: received.data } : {})
    };
  }

  const status = validatedResponse.data.estado === "Aceptado"
    ? "accepted"
    : validatedResponse.data.estado === "Aceptado Condicional"
      ? "accepted_conditional"
      : "rejected";
  return { status, ...prepared, response: validatedResponse.data };
}
