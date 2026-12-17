import {
  FAMILY_LABELS,
  GLOBAL_DOCUMENT_CATALOG,
  PROCESS_LABELS,
  type OperationalProcess,
  type TemplateFamily
} from "./document-process-rules";
import { SALE_DOCUMENT_LABELS } from "./sale-document-requirements";
import { KYC_FORM_VARIABLE_KEYS, KYC_FORM_VARIABLE_LABELS, buildKycFormVariables } from "./kyc-form-variables";

export interface TemplateAssignmentOption {
  code: string;
  label: string;
  documentType: string;
  family: TemplateFamily;
  processCode: OperationalProcess;
  defaultPhase: "before_confirm" | "before_invoice" | "before_delivery" | "post_delivery";
  defaultModality: string;
}

export type VariableCategory = "venta" | "cliente" | "vehiculo" | "dealer" | "financiera_notario" | "ficha_kyc";

export interface TemplateVariableDef {
  key: string;
  label: string;
  category: VariableCategory;
  sampleValue: string;
}

export const VARIABLE_CATEGORY_LABELS: Record<VariableCategory, string> = {
  venta: "Venta / Cuadre",
  cliente: "Cliente / Deudor",
  vehiculo: "Vehículo",
  dealer: "Dealer / Emisor",
  financiera_notario: "Financiera / Notario",
  ficha_kyc: "Ficha Conozca su Cliente"
};

export const PHASE_LABELS: Record<string, string> = {
  before_confirm: "Antes de confirmar la venta",
  before_invoice: "Antes de emitir factura",
  before_delivery: "Antes de entregar el vehículo",
  post_delivery: "Después de la entrega"
};

export const MODALITY_LABELS: Record<string, string> = {
  all: "Todas las modalidades",
  bank: "Financiamiento bancario",
  financing: "Financiamiento",
  bank_cash: "Venta de contado",
  bank_trade_in: "Con vehículo recibido (permuta)",
  bank_additional: "Con acuerdo / pagaré adicional"
};

export function formatPhaseLabel(phase: string | null | undefined): string {
  if (!phase) return "En cualquier etapa";
  return PHASE_LABELS[phase] ?? phase;
}

export function formatModalityLabel(modality: string | null | undefined): string {
  if (!modality) return "Todas las modalidades";
  return MODALITY_LABELS[modality] ?? modality;
}

export const TEMPLATE_VARIABLE_CATALOG: TemplateVariableDef[] = [
  { key: "order_no", label: "No. de orden", category: "venta", sampleValue: "OV-2026-0001" },
  { key: "sale_date", label: "Fecha de venta", category: "venta", sampleValue: "2026-11-17" },
  { key: "sale_currency", label: "Moneda", category: "venta", sampleValue: "DOP" },
  { key: "sale_price", label: "Precio vehículo", category: "venta", sampleValue: "900,000.00" },
  { key: "authorized_additional_fees_total", label: "Cargos adicionales autorizados", category: "venta", sampleValue: "20,000.00" },
  { key: "total_amount", label: "Total operación", category: "venta", sampleValue: "920,000.00" },
  { key: "initial_payment", label: "Inicial", category: "venta", sampleValue: "250,000.00" },
  { key: "financed_amount", label: "Monto financiado", category: "venta", sampleValue: "670,000.00" },
  { key: "lender_name", label: "Financiera / Banco", category: "venta", sampleValue: "Banco Demo" },
  { key: "salesperson_name", label: "Vendedor", category: "venta", sampleValue: "Vendedor Demo" },
  { key: "delivery_date", label: "Fecha de entrega", category: "venta", sampleValue: "2026-11-18" },
  { key: "warranty_days", label: "Días de garantía", category: "venta", sampleValue: "90" },
  { key: "warranty_months", label: "Meses de garantía", category: "venta", sampleValue: "3" },
  { key: "warranty_mileage", label: "Kilometraje de garantía", category: "venta", sampleValue: "8,000" },
  { key: "warranty_coverage", label: "Cobertura de garantía", category: "venta", sampleValue: "Motor y transmisión" },
  { key: "overdue_balance", label: "Saldo pendiente / vencido", category: "venta", sampleValue: "185,000.00" },
  { key: "default_grace_days", label: "Días de atraso para recuperación", category: "venta", sampleValue: "30" },
  { key: "recovery_settlement_terms", label: "Acuerdo de liquidación recuperación", category: "venta", sampleValue: "Aplicación directa del producto neto de venta al saldo adeudado." },

  { key: "customer_name", label: "Nombre del cliente", category: "cliente", sampleValue: "Cliente Demo" },
  { key: "customer_document", label: "Cédula / RNC cliente", category: "cliente", sampleValue: "001-0000000-1" },
  { key: "customer_nationality", label: "Nacionalidad cliente", category: "cliente", sampleValue: "Dominicana" },
  { key: "customer_civil_status", label: "Estado civil cliente", category: "cliente", sampleValue: "Soltero(a)" },
  { key: "customer_address", label: "Dirección cliente", category: "cliente", sampleValue: "Av. Principal #10, Santo Domingo" },
  { key: "customer_phone", label: "Teléfono cliente", category: "cliente", sampleValue: "809-555-0100" },
  { key: "customer_email", label: "Email cliente", category: "cliente", sampleValue: "cliente@demo.test" },
  { key: "buyer_name", label: "Nombre comprador", category: "cliente", sampleValue: "Comprador Demo" },
  { key: "buyer_document", label: "Documento comprador", category: "cliente", sampleValue: "001-0000000-2" },
  { key: "trade_in_owner_name", label: "Propietario vehículo recibido", category: "cliente", sampleValue: "Propietario Permuta Demo" },
  { key: "trade_in_owner_document", label: "Cédula / RNC propietario recibido", category: "cliente", sampleValue: "001-0000000-3" },

  { key: "vehicle_make", label: "Marca", category: "vehiculo", sampleValue: "Toyota" },
  { key: "vehicle_model", label: "Modelo", category: "vehiculo", sampleValue: "RAV4" },
  { key: "vehicle_year", label: "Año", category: "vehiculo", sampleValue: "2022" },
  { key: "vehicle_type", label: "Tipo", category: "vehiculo", sampleValue: "Jeep" },
  { key: "vehicle_color", label: "Color", category: "vehiculo", sampleValue: "Blanco" },
  { key: "vehicle_vin", label: "Chasis / VIN", category: "vehiculo", sampleValue: "1HGCM82633A004352" },
  { key: "vehicle_plate", label: "Placa", category: "vehiculo", sampleValue: "A000001" },
  { key: "vehicle_stock_no", label: "Stock No.", category: "vehiculo", sampleValue: "STK-001" },
  { key: "vehicle_mileage", label: "Kilometraje", category: "vehiculo", sampleValue: "35,000" },
  { key: "trade_in_vehicle_make", label: "Marca vehículo recibido", category: "vehiculo", sampleValue: "Honda" },
  { key: "trade_in_vehicle_model", label: "Modelo vehículo recibido", category: "vehiculo", sampleValue: "CR-V" },
  { key: "trade_in_vehicle_year", label: "Año vehículo recibido", category: "vehiculo", sampleValue: "2018" },
  { key: "trade_in_vehicle_vin", label: "Chasis vehículo recibido", category: "vehiculo", sampleValue: "2HKRW2H50JH000123" },
  { key: "trade_in_vehicle_plate", label: "Placa vehículo recibido", category: "vehiculo", sampleValue: "A800123" },
  { key: "trade_in_agreed_value", label: "Valor acordado vehículo recibido", category: "vehiculo", sampleValue: "450,000.00" },

  { key: "dealer_legal_name", label: "Razón social dealer", category: "dealer", sampleValue: "Autiva Demo Motors, SRL" },
  { key: "dealer_rnc", label: "RNC dealer", category: "dealer", sampleValue: "1-30-00000-1" },
  { key: "dealer_address", label: "Dirección dealer", category: "dealer", sampleValue: "Av. Comercial #1, Bávaro" },
  { key: "dealer_phone", label: "Teléfono dealer", category: "dealer", sampleValue: "809-555-0199" },
  { key: "dealer_manager_name", label: "Gerente / Representante", category: "dealer", sampleValue: "Representante Demo" },
  { key: "dealer_manager_document", label: "Cédula gerente dealer", category: "dealer", sampleValue: "001-0000000-9" },
  { key: "dealer_bank_name", label: "Banco del dealer", category: "dealer", sampleValue: "Banco Nacional Demo" },
  { key: "dealer_bank_account", label: "Cuenta del dealer", category: "dealer", sampleValue: "000000000" },

  { key: "creditor_legal_name", label: "Acreedor / Financiera", category: "financiera_notario", sampleValue: "Financiera Demo, SRL" },
  { key: "creditor_rnc", label: "RNC acreedor", category: "financiera_notario", sampleValue: "1-30-00000-2" },
  { key: "notary_name", label: "Notario Público", category: "financiera_notario", sampleValue: "Lic. Notario Demo" },
  { key: "notary_license", label: "Matrícula notario", category: "financiera_notario", sampleValue: "0000" },
  { key: "city", label: "Ciudad", category: "financiera_notario", sampleValue: "Verón - Punta Cana" },
  { key: "issue_date", label: "Fecha emisión", category: "financiera_notario", sampleValue: "2026-11-17" },
  { key: "issue_day", label: "Día emisión", category: "financiera_notario", sampleValue: "17" },
  { key: "issue_month", label: "Mes emisión", category: "financiera_notario", sampleValue: "noviembre" },
  { key: "issue_year", label: "Año emisión", category: "financiera_notario", sampleValue: "2026" },

  // Se llenan con la ficha del cliente; lo que no esté registrado sale como línea en blanco.
  ...KYC_FORM_VARIABLE_KEYS.map((key) => ({
    key,
    label: KYC_FORM_VARIABLE_LABELS[key] ?? key,
    category: "ficha_kyc" as const,
    sampleValue: buildKycFormVariables(null)[key] ?? ""
  }))
];

export { FAMILY_LABELS, PROCESS_LABELS };

const GLOBAL_ASSIGNMENTS: TemplateAssignmentOption[] = GLOBAL_DOCUMENT_CATALOG.map((item) => ({
  code: item.code,
  label: item.name,
  documentType: item.family,
  family: item.family,
  processCode: item.processCode,
  defaultPhase: item.stage,
  defaultModality: item.defaultModality
}));

const GLOBAL_CODE_SET = new Set(GLOBAL_ASSIGNMENTS.map((item) => item.code));

export const TEMPLATE_ASSIGNMENT_OPTIONS: TemplateAssignmentOption[] = [
  ...GLOBAL_ASSIGNMENTS,
  ...Object.entries(SALE_DOCUMENT_LABELS)
    .filter(([code]) => !GLOBAL_CODE_SET.has(code) && code !== "contrato_venta_blanco")
    .map(([code, label]) => ({
      code,
      label,
      documentType: "autorizaciones_poderes",
      family: "autorizaciones_poderes" as TemplateFamily,
      processCode: "formalizacion_venta" as OperationalProcess,
      defaultPhase: "before_invoice" as const,
      defaultModality: "all"
    }))
];

export function extractTemplateVariables(content: string): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const match of content.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)) {
    const key = match[1]!;
    if (!seen.has(key)) {
      seen.add(key);
      ordered.push(key);
    }
  }
  return ordered;
}

export function detectUnparameterizedBlanks(content: string): number {
  const matches = content.match(/_{4,}|\[[A-ZÁÉÍÓÚÑ0-9 _-]{3,}\]/g);
  return matches ? matches.length : 0;
}

export function renderTemplatePreview(content: string): string {
  const sampleByKey = new Map(TEMPLATE_VARIABLE_CATALOG.map((item) => [item.key, item.sampleValue]));
  return content.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => sampleByKey.get(key) ?? `[${key}]`);
}

export function getVariableLabel(key: string): string {
  const found = TEMPLATE_VARIABLE_CATALOG.find((item) => item.key === key);
  if (found) return found.label;
  return key
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function formatInlineMarkdownToHtml(text: string, mode: "editor" | "preview"): string {
  const sampleByKey = new Map(TEMPLATE_VARIABLE_CATALOG.map((item) => [item.key, item.sampleValue]));
  const escaped = escapeHtml(text);
  const withVars = escaped.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    if (mode === "preview") {
      const sample = escapeHtml(sampleByKey.get(key) ?? `[${key}]`);
      return `<mark class="rounded bg-amber-100 px-1 py-0.5 font-medium text-amber-950">${sample}</mark>`;
    }
    const label = escapeHtml(getVariableLabel(key));
    return `<span data-template-var="${escapeHtml(key)}" contenteditable="false" title="{{${escapeHtml(key)}}}" class="mx-0.5 inline-flex select-none items-center rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-800">${label}</span>`;
  });
  return withVars
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, "<em>$1</em>");
}

function markdownToHtmlInternal(markdown: string, mode: "editor" | "preview"): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: string[] = [];
  let listMode: "ul" | "ol" | null = null;

  const closeList = () => {
    if (listMode) {
      blocks.push(`</${listMode}>`);
      listMode = null;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeList();
      continue;
    }
    if (/^[-*_]{3,}$/.test(trimmed)) {
      closeList();
      blocks.push("<hr />");
      continue;
    }
    const h3 = rawLine.match(/^###\s+(.+)$/);
    if (h3) {
      closeList();
      blocks.push(`<h3>${formatInlineMarkdownToHtml(h3[1]!, mode)}</h3>`);
      continue;
    }
    const h2 = rawLine.match(/^##\s+(.+)$/);
    if (h2) {
      closeList();
      blocks.push(`<h2>${formatInlineMarkdownToHtml(h2[1]!, mode)}</h2>`);
      continue;
    }
    const h1 = rawLine.match(/^#\s+(.+)$/);
    if (h1) {
      closeList();
      blocks.push(`<h1>${formatInlineMarkdownToHtml(h1[1]!, mode)}</h1>`);
      continue;
    }
    const ulMatch = rawLine.match(/^[-*]\s+(.+)$/);
    if (ulMatch) {
      if (listMode !== "ul") {
        closeList();
        listMode = "ul";
        blocks.push("<ul>");
      }
      blocks.push(`<li>${formatInlineMarkdownToHtml(ulMatch[1]!, mode)}</li>`);
      continue;
    }
    const olMatch = rawLine.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listMode !== "ol") {
        closeList();
        listMode = "ol";
        blocks.push("<ol>");
      }
      blocks.push(`<li>${formatInlineMarkdownToHtml(olMatch[1]!, mode)}</li>`);
      continue;
    }
    closeList();
    blocks.push(`<p>${formatInlineMarkdownToHtml(rawLine, mode)}</p>`);
  }
  closeList();
  return blocks.join("");
}

export function markdownToEditorHtml(markdown: string): string {
  return markdownToHtmlInternal(markdown, "editor");
}

export function renderTemplatePreviewHtml(markdown: string): string {
  return markdownToHtmlInternal(markdown, "preview");
}

export function editorHtmlToMarkdown(html: string): string {
  let out = html
    .replace(/\r\n/g, "\n")
    .replace(/<span[^>]*data-template-var="([a-zA-Z0-9_]+)"[^>]*>[\s\S]*?<\/span>/gi, "{{$1}}")
    .replace(/<hr\s*\/?>/gi, "\n---\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, "**$2**")
    .replace(/<(em|i)>([\s\S]*?)<\/\1>/gi, "*$2*")
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "\n# $1\n")
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "\n## $1\n")
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "\n### $1\n");

  out = out.replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_, inner: string) => {
    let idx = 0;
    return `\n${inner.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (__, item: string) => {
      idx += 1;
      return `${idx}. ${item.trim()}\n`;
    })}\n`;
  });

  out = out.replace(/<ul[^>]*>([\s\S]*?)<\/ul>/gi, (_, inner: string) => {
    return `\n${inner.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (__, item: string) => `- ${item.trim()}\n`)}\n`;
  });

  out = out
    .replace(/<\/(p|div)>/gi, "\n\n")
    .replace(/<(p|div)[^>]*>/gi, "")
    .replace(/<[^>]+>/g, "");

  return decodeHtmlEntities(out)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
