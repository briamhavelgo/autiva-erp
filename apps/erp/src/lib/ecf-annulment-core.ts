import { Transformer } from "dgii-ecf";

type AnecfXmlInput = {
  readonly issuerRnc: string;
  readonly encf: string;
  readonly generatedAt?: Date;
};

function formatAnecfDateTime(value: Date): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/Santo_Domingo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(value);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("day")}-${part("month")}-${part("year")} ${part("hour")}:${part("minute")}:${part("second")}`;
}

export function buildAnecfUnsignedXml(input: AnecfXmlInput): string {
  const issuerRnc = input.issuerRnc.replace(/\D/g, "");
  if (!/^(?:\d{9}|\d{11})$/.test(issuerRnc)) throw new Error("El identificador del emisor debe tener 9 u 11 dígitos.");
  if (!/^E(31|32)\d{10}$/.test(input.encf)) throw new Error("ANECF solo admite un e-NCF E31/E32 válido en esta acción.");

  const data = {
    ANECF: {
      Encabezado: {
        Version: "1.0",
        RncEmisor: issuerRnc,
        CantidadeNCFAnulados: 1,
        FechaHoraAnulacioneNCF: formatAnecfDateTime(input.generatedAt ?? new Date())
      },
      DetalleAnulacion: {
        Anulacion: [{
          NoLinea: 1,
          TipoeCF: input.encf.slice(1, 3),
          TablaRangoSecuenciasAnuladaseNCF: {
            Secuencias: [{ SecuenciaeNCFDesde: input.encf, SecuenciaeNCFHasta: input.encf }]
          },
          CantidadeNCFAnulados: 1
        }]
      }
    }
  };
  return new Transformer().json2xml(data);
}

function normalizeMessage(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-DO").replace(/\s+/g, " ").trim();
}

export function classifyAnecfResponse(
  value: unknown,
  expectedIssuerRnc: string
): { readonly status: "accepted" | "unknown"; readonly message: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { status: "unknown", message: "DGII no devolvió una respuesta ANECF verificable." };
  }

  const record = value as Record<string, unknown>;
  const responseRnc = typeof record.rnc === "string" ? record.rnc.replace(/\D/g, "") : "";
  const hasCode = typeof record.codigo === "string" && record.codigo.trim().length > 0;
  const rawMessages = Array.isArray(record.mensajes)
    ? record.mensajes.filter((message): message is string => typeof message === "string")
    : typeof record.mensajes === "string"
      ? [record.mensajes]
      : [];
  const messages = rawMessages.map((message) => message.trim()).filter(Boolean);
  const normalized = messages.map(normalizeMessage);
  const successMessage = normalized.some((message) => message.includes("las secuencias fueron anuladas correctamente"));
  const partialOrException = normalized.some((message) =>
    message.includes("con excepcion") || message.includes("excepto") || message.includes("no fue posible anular")
  );

  if (responseRnc === expectedIssuerRnc && hasCode && successMessage && !partialOrException) {
    return { status: "accepted", message: messages.join(" | ") };
  }
  return {
    status: "unknown",
    message: messages.join(" | ") || "La respuesta ANECF no confirma la anulación completa; verifica el e-NCF en DGII/OFV."
  };
}
