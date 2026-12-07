import { z } from "zod";
import type { BadgeVariant } from "@/lib/format";

// Anticipos a proveedores: lectura de los formularios y reglas de presentación. Las reglas de fondo (cuenta del dealer,
// moneda, saldos, proveedor) las imponen `record_supplier_advance` y `apply_supplier_advance`.

export type AdvanceMethod = "cash" | "transfer" | "check" | "card";
export type AdvanceStatus = "new" | "partial" | "applied" | "voided";

export const ADVANCE_METHODS: ReadonlyArray<{ value: AdvanceMethod; label: string }> = [
  { value: "transfer", label: "Transferencia o depósito" },
  { value: "check", label: "Cheque" },
  { value: "card", label: "Tarjeta" },
  { value: "cash", label: "Efectivo (caja)" }
];

export const ADVANCE_STATUS_LABELS: Record<AdvanceStatus, string> = {
  new: "Nuevo",
  partial: "Parcialmente aplicado",
  applied: "Aplicado",
  voided: "Anulado"
};

export const ADVANCE_STATUS_VARIANTS: Record<AdvanceStatus, BadgeVariant> = {
  new: "info",
  partial: "default",
  applied: "success",
  voided: "outline"
};

const cents = (value: number) => Math.round(value * 100);
const maxMoney = 999_999_999_999.99;
const maxExchangeRate = 99_999_999.999999;
const exchangeRateError = "La tasa de cambio debe tener hasta seis decimales y estar dentro del rango permitido";
const moneyAmount = (positiveMessage: string) => z.number().finite().positive(positiveMessage)
  .max(maxMoney, "El monto debe tener hasta dos decimales y estar dentro del rango permitido")
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, "El monto debe tener hasta dos decimales y estar dentro del rango permitido");

export async function fetchAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown | null }>,
  errorMessage: string
): Promise<T[]> {
  const pageSize = 1000;
  const all: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) throw new Error(errorMessage);
    const page = data ?? [];
    all.push(...page);
    if (page.length < pageSize) return all;
  }
}

/** Estado del anticipo según lo aplicado: se calcula, no se guarda. */
export function advanceStatus(input: { amount: number; applied: number; recordStatus: string }): AdvanceStatus {
  if (input.recordStatus === "voided") return "voided";
  const available = cents(input.amount) - cents(input.applied);
  if (available <= 0) return "applied";
  return cents(input.applied) > 0 ? "partial" : "new";
}

/** Lo que todavía se puede aplicar del anticipo. */
export function advanceAvailable(amount: number, applied: number): number {
  return Math.max(cents(amount) - cents(applied), 0) / 100;
}

export interface AdvanceTarget {
  id: string;
  supplier_id: string | null;
  currency: string;
  status: string;
  remaining: number;
}

/** Cuentas por pagar a las que se puede aplicar un anticipo: abiertas, del mismo proveedor y de la misma moneda. */
export function eligiblePayablesForAdvance<T extends AdvanceTarget>(advance: { supplier_id: string; currency: string }, payables: readonly T[]): T[] {
  return payables.filter((payable) =>
    payable.status === "open" && payable.remaining > 0 && payable.supplier_id === advance.supplier_id && payable.currency === advance.currency
  );
}

/** Monto propuesto al aplicar: lo menor entre lo disponible del anticipo y lo pendiente de la cuenta. */
export function proposedApplicationAmount(available: number, payableRemaining: number): number {
  return Math.min(cents(available), cents(payableRemaining)) / 100;
}

function validDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const advanceSchema = z.object({
  advance_id: z.string().uuid("Anticipo inválido"),
  supplier_id: z.string().uuid("Elige el proveedor"),
  advance_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha del anticipo no es válida"),
  amount: moneyAmount("El monto del anticipo debe ser mayor que cero"),
  method: z.enum(["cash", "transfer", "check", "card"], { message: "Elige cómo se entrega el anticipo" }),
  cash_box_id: z.string().uuid().nullable(),
  bank_account_id: z.string().uuid().nullable(),
  exchange_rate: z.number().finite().nonnegative().max(maxExchangeRate, exchangeRateError),
  reference: z.string().trim().max(80, "La referencia no puede superar 80 caracteres").nullable(),
  note: z.string().trim().max(500).nullable()
});

export interface SupplierAdvanceInput {
  advanceId: string;
  supplierId: string;
  advanceDate: string;
  amount: number;
  method: AdvanceMethod;
  cashBoxId: string | null;
  bankAccountId: string | null;
  exchangeRate: number | null;
  reference: string | null;
  note: string | null;
}

export type SupplierAdvanceParse = { ok: true; data: SupplierAdvanceInput } | { ok: false; error: string };

/** Valida el formulario de un anticipo nuevo. La moneda sale de la cuenta o caja elegida; la tasa solo importa en dólares. */
export function parseSupplierAdvance(raw: Record<string, string>): SupplierAdvanceParse {
  const text = (name: string) => (raw[name] ?? "").trim();
  const exchangeRateText = text("exchange_rate");
  if (exchangeRateText && !/^-?(?:\d+(?:\.\d{0,6})?|\.\d{1,6})$/.test(exchangeRateText)) {
    return { ok: false, error: exchangeRateError };
  }
  const parsed = advanceSchema.safeParse({
    advance_id: text("advance_id"),
    supplier_id: text("supplier_id"),
    advance_date: text("advance_date"),
    amount: text("amount") === "" ? 0 : Number(text("amount")),
    method: text("method"),
    cash_box_id: text("cash_box_id") || null,
    bank_account_id: text("bank_account_id") || null,
    exchange_rate: text("exchange_rate") === "" ? 0 : Number(text("exchange_rate")),
    reference: text("reference") || null,
    note: text("note") || null
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos del anticipo inválidos" };
  const data = parsed.data;
  if (!validDate(data.advance_date)) return { ok: false, error: "La fecha del anticipo no es válida" };

  if (data.method === "cash") {
    if (!data.cash_box_id) return { ok: false, error: "Selecciona la caja de donde sale el efectivo" };
  } else if (!data.bank_account_id) {
    return { ok: false, error: "Selecciona la cuenta bancaria de donde sale el anticipo" };
  }

  return {
    ok: true,
    data: {
      advanceId: data.advance_id,
      supplierId: data.supplier_id,
      advanceDate: data.advance_date,
      amount: data.amount,
      method: data.method,
      cashBoxId: data.method === "cash" ? data.cash_box_id : null,
      bankAccountId: data.method === "cash" ? null : data.bank_account_id,
      exchangeRate: data.exchange_rate > 0 ? data.exchange_rate : null,
      reference: data.reference,
      note: data.note
    }
  };
}

const applicationSchema = z.object({
  payment_id: z.string().uuid("Aplicación inválida"),
  advance_id: z.string().uuid("Anticipo inválido"),
  payable_id: z.string().uuid("Elige la cuenta por pagar"),
  applied_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha de aplicación no es válida"),
  amount: moneyAmount("El monto a aplicar debe ser mayor que cero"),
  note: z.string().trim().max(500).nullable()
});

export interface AdvanceApplicationInput {
  paymentId: string;
  advanceId: string;
  payableId: string;
  appliedOn: string;
  amount: number;
  note: string | null;
}

export type AdvanceApplicationParse = { ok: true; data: AdvanceApplicationInput } | { ok: false; error: string };

export function parseAdvanceApplication(raw: Record<string, string>): AdvanceApplicationParse {
  const text = (name: string) => (raw[name] ?? "").trim();
  const parsed = applicationSchema.safeParse({
    payment_id: text("payment_id"),
    advance_id: text("advance_id"),
    payable_id: text("payable_id"),
    applied_on: text("applied_on"),
    amount: text("amount") === "" ? 0 : Number(text("amount")),
    note: text("note") || null
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos de la aplicación inválidos" };
  if (!validDate(parsed.data.applied_on)) return { ok: false, error: "La fecha de aplicación no es válida" };
  return {
    ok: true,
    data: {
      paymentId: parsed.data.payment_id,
      advanceId: parsed.data.advance_id,
      payableId: parsed.data.payable_id,
      appliedOn: parsed.data.applied_on,
      amount: parsed.data.amount,
      note: parsed.data.note
    }
  };
}

/** Mensajes de la base que el usuario necesita leer en español. */
export function advanceErrorMessage(error: { code?: string | null; message?: string | null } | null | undefined, fallback = "No se pudo completar la operación"): string {
  const message = error?.message ?? "";
  if (/No hay reglas contables para el evento supplier_advance/i.test(message)) {
    return "Falta la regla contable de los anticipos: en Contabilidad, reglas de contabilización, elige la cuenta «Anticipos a proveedores».";
  }
  if (/does not have enough balance/i.test(message)) return "La caja no tiene saldo suficiente para este anticipo";
  if (/cash box is not open/i.test(message)) return "La caja no está abierta";
  if (/cash box does not belong/i.test(message)) return "La caja no pertenece a este concesionario";
  if (/bank account is not active/i.test(message)) return "La cuenta bancaria no está activa";
  if (/bank account does not belong/i.test(message)) return "La cuenta bancaria no pertenece a este concesionario";
  if (/supplier does not belong/i.test(message)) return "El proveedor no pertenece a este concesionario";
  if (/Payable is not open/i.test(message)) return "La cuenta por pagar no está disponible";
  if (/advance is not active/i.test(message)) return "El anticipo no está activo";
  if (/idempotency key/i.test(message)) return "Esta operación ya se registró con otros datos; recarga la página e inténtalo de nuevo.";
  if (/Only the server finance flow/i.test(message)) return "La operación no pudo validarse desde el flujo financiero autorizado.";
  return message || fallback;
}
