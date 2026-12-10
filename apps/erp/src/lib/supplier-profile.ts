import { z } from "zod";
import { validateDocument } from "@/lib/document-validation";
import { normalizeSupplierDocument } from "@/lib/supplier-quick-create";

// Ficha fiscal y de pago del proveedor. El sistema propone estos valores en las facturas y los pagos; no decide ni calcula
// retenciones: los porcentajes que aplica el dealer los confirma el contador.

export const SUPPLIER_TYPES = [
  { value: "formal", label: "Formal" },
  { value: "informal", label: "Informal" },
  { value: "foreign", label: "Del exterior" }
] as const;
export type SupplierType = (typeof SUPPLIER_TYPES)[number]["value"];

export const ITBIS_RETENTION_OPTIONS = [
  { value: 0, label: "Ninguna" },
  { value: 30, label: "30 %" },
  { value: 75, label: "75 %" },
  { value: 100, label: "100 %" }
] as const;

export const EXPENSE_TYPE_OPTIONS = [
  { value: 1, label: "01 · Gastos de personal" },
  { value: 2, label: "02 · Trabajos, suministros y servicios" },
  { value: 3, label: "03 · Arrendamientos" },
  { value: 4, label: "04 · Gastos de activos fijos" },
  { value: 5, label: "05 · Gastos de representación" },
  { value: 6, label: "06 · Otras deducciones admitidas" },
  { value: 7, label: "07 · Gastos financieros" },
  { value: 8, label: "08 · Gastos extraordinarios" },
  { value: 9, label: "09 · Costo de venta" },
  { value: 10, label: "10 · Adquisiciones de activos" },
  { value: 11, label: "11 · Gastos de seguros" }
] as const;

/**
 * Tipos de retención de ISR del 606. Los nombres son los del instructivo del formato; el contador debe confirmarlos
 * antes de apoyarse en ellos (el sistema no calcula la retención, solo la registra).
 */
export const ISR_RETENTION_TYPE_OPTIONS = [
  { value: 1, label: "01 · Alquileres" },
  { value: 2, label: "02 · Honorarios por servicios" },
  { value: 3, label: "03 · Otras rentas" },
  { value: 4, label: "04 · Otras rentas (rentas presuntas)" },
  { value: 5, label: "05 · Intereses pagados a personas jurídicas residentes" },
  { value: 6, label: "06 · Intereses pagados a personas físicas residentes" },
  { value: 7, label: "07 · Retención por proveedores del Estado" },
  { value: 8, label: "08 · Juegos telefónicos" },
  { value: 9, label: "09 · Otra retención" }
] as const;

export const BANK_ACCOUNT_TYPES = [
  { value: "checking", label: "Corriente" },
  { value: "savings", label: "Ahorro" }
] as const;

export interface SupplierProfile {
  supplierType: SupplierType;
  documentType: "rnc" | "cedula" | null;
  document: string | null;
  contactName: string | null;
  phone: string | null;
  phoneSecondary: string | null;
  email: string | null;
  address: string | null;
  paymentTermsDays: number | null;
  defaultExpenseType: number | null;
  itbisRetentionPct: number;
  isrRetentionType: number | null;
  isActive: boolean;
  bank: { bankName: string; accountNumber: string; accountType: "checking" | "savings" } | null;
}

export type SupplierProfileParse = { ok: true; data: SupplierProfile } | { ok: false; error: string };

const optionalText = (max: number, label: string) => z.string().trim().max(max, `${label} no puede superar ${max} caracteres`);

const schema = z.object({
  supplier_type: z.enum(["formal", "informal", "foreign"], { message: "Elige el tipo de proveedor" }),
  document_type: z.enum(["rnc", "cedula", ""], { message: "Elige RNC o cédula" }),
  document: z.string().trim(),
  contact_name: optionalText(120, "La persona de contacto"),
  phone: optionalText(40, "El teléfono"),
  phone_secondary: optionalText(40, "El segundo teléfono"),
  email: optionalText(120, "El correo").refine((value) => value === "" || z.string().email().safeParse(value).success, "El correo no es válido"),
  address: optionalText(240, "La dirección"),
  payment_terms_days: z.string().trim().regex(/^\d{0,3}$/, "La condición de pago debe ser un número de días (0 a 365)"),
  default_expense_type: z.string().trim().regex(/^\d{0,2}$/, "El tipo de gasto no es válido"),
  itbis_retention_pct: z.string().trim().regex(/^(0|30|75|100)?$/, "La retención de ITBIS es ninguna, 30, 75 o 100 %"),
  isr_retention_type: z.string().trim().regex(/^\d?$/, "El tipo de retención de ISR no es válido"),
  bank_name: optionalText(120, "El banco"),
  bank_account_number: optionalText(40, "El número de cuenta"),
  bank_account_type: z.enum(["checking", "savings"], { message: "Elige corriente o ahorro" })
});

/** Valida el formulario de la ficha. Un proveedor del exterior no lleva RNC ni cédula. */
export function parseSupplierProfile(raw: Record<string, string>): SupplierProfileParse {
  const parsed = schema.safeParse({
    supplier_type: raw.supplier_type ?? "",
    document_type: raw.document_type ?? "",
    document: raw.document ?? "",
    contact_name: raw.contact_name ?? "",
    phone: raw.phone ?? "",
    phone_secondary: raw.phone_secondary ?? "",
    email: raw.email ?? "",
    address: raw.address ?? "",
    payment_terms_days: raw.payment_terms_days ?? "",
    default_expense_type: raw.default_expense_type ?? "",
    itbis_retention_pct: raw.itbis_retention_pct ?? "",
    isr_retention_type: raw.isr_retention_type ?? "",
    bank_name: raw.bank_name ?? "",
    bank_account_number: raw.bank_account_number ?? "",
    bank_account_type: raw.bank_account_type || "checking"
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const p = parsed.data;

  let document: string | null = null;
  let documentType: "rnc" | "cedula" | null = null;
  if (p.supplier_type !== "foreign" && p.document !== "") {
    if (p.document_type === "") return { ok: false, error: "Elige RNC o cédula" };
    document = normalizeSupplierDocument(p.document);
    const expected = p.document_type === "cedula" ? 11 : 9;
    if (document.length !== expected) return { ok: false, error: p.document_type === "cedula" ? "La cédula debe tener 11 dígitos" : "El RNC debe tener 9 dígitos" };
    if (!validateDocument(document, p.document_type).verified) {
      return { ok: false, error: p.document_type === "cedula" ? "La cédula no es válida: revisa el dígito verificador" : "El RNC no es válido: revisa el dígito verificador" };
    }
    documentType = p.document_type;
  }

  const days = p.payment_terms_days === "" ? null : Number(p.payment_terms_days);
  if (days !== null && days > 365) return { ok: false, error: "La condición de pago no puede superar 365 días" };
  const expenseType = p.default_expense_type === "" ? null : Number(p.default_expense_type);
  if (expenseType !== null && (expenseType < 1 || expenseType > 11)) return { ok: false, error: "El tipo de gasto va de 1 a 11" };
  const isrType = p.isr_retention_type === "" ? null : Number(p.isr_retention_type);
  if (isrType !== null && (isrType < 1 || isrType > 9)) return { ok: false, error: "El tipo de retención de ISR va de 1 a 9" };

  const hasBank = p.bank_name !== "" || p.bank_account_number !== "";
  if (hasBank && (p.bank_name === "" || p.bank_account_number === "")) return { ok: false, error: "Indica el banco y el número de cuenta, o deja ambos vacíos" };

  return {
    ok: true,
    data: {
      supplierType: p.supplier_type,
      documentType,
      document,
      contactName: p.contact_name || null,
      phone: p.phone || null,
      phoneSecondary: p.phone_secondary || null,
      email: p.email || null,
      address: p.address || null,
      paymentTermsDays: days,
      defaultExpenseType: expenseType,
      itbisRetentionPct: p.itbis_retention_pct === "" ? 0 : Number(p.itbis_retention_pct),
      isrRetentionType: isrType,
      isActive: (raw.is_active ?? "") === "on" || raw.is_active === "true",
      bank: hasBank ? { bankName: p.bank_name, accountNumber: p.bank_account_number, accountType: p.bank_account_type } : null
    }
  };
}

// ---------------------------------------------------------------------------
// Propuestas en documentos nuevos
// ---------------------------------------------------------------------------

export interface SupplierProposalSource {
  paymentTermsDays: number | null;
  defaultExpenseType: number | null;
  itbisRetentionPct: number;
  isrRetentionType: number | null;
}

export interface SupplierProposal {
  /** Tipo de gasto 606 como texto (el valor del select), o null si el proveedor no lo tiene. */
  expenseType: string | null;
  /** Condición de pago del formulario de factura: `cash`, `15`, `30`, `45` o `60`; null si los días no coinciden con una. */
  paymentTerms: string | null;
  itbisRetentionPct: number;
  isrRetentionType: number | null;
}

/** Lo que la ficha propone en una factura de gasto o un pago. Todo se puede cambiar en el documento. */
export function supplierProposal(source: SupplierProposalSource): SupplierProposal {
  const days = source.paymentTermsDays;
  return {
    expenseType: source.defaultExpenseType === null ? null : String(source.defaultExpenseType),
    paymentTerms: days === 0 ? "cash" : days !== null && [15, 30, 45, 60].includes(days) ? String(days) : null,
    itbisRetentionPct: source.itbisRetentionPct,
    isrRetentionType: source.isrRetentionType
  };
}

/** ITBIS que se propone retener sobre un importe de ITBIS facturado. Es una sugerencia: el importe se puede corregir. */
export function proposedItbisRetention(itbisInvoiced: number, pct: number): number {
  if (!Number.isFinite(itbisInvoiced) || itbisInvoiced <= 0 || pct <= 0) return 0;
  return Math.round(itbisInvoiced * pct) / 100;
}

// ---------------------------------------------------------------------------
// Saldo pendiente
// ---------------------------------------------------------------------------

export interface PayableForBalance {
  currency: string;
  amount: number;
  settled: number;
  status: string;
}

/** Saldo pendiente por moneda: lo que falta de las cuentas por pagar abiertas. Coincide con la pestaña Por pagar. */
export function supplierBalances(payables: PayableForBalance[]): { currency: string; pending: number }[] {
  const totals = new Map<string, number>();
  for (const payable of payables) {
    if (payable.status !== "open") continue;
    const pending = Math.max(payable.amount - payable.settled, 0);
    totals.set(payable.currency, (totals.get(payable.currency) ?? 0) + pending);
  }
  return [...totals.entries()]
    .map(([currency, pending]) => ({ currency, pending: Math.round(pending * 100) / 100 }))
    .filter((item) => item.pending > 0.004)
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

export function supplierBalancesForHistory(payables: PayableForBalance[], isPartial: boolean): { currency: string; pending: number }[] {
  return isPartial ? [] : supplierBalances(payables);
}
