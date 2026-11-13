export type ConsignmentCurrency = "DOP" | "USD";

export interface ConsignmentTerms {
  owner_name: string;
  owner_phone: string | null;
  received_at: string;
  agreed_amount: number | null;
  agreed_currency: ConsignmentCurrency;
  list_price: number | null;
  commission_rate: number;
  contract_ref: string | null;
  sell_by: string | null;
  notes: string | null;
}

export type ConsignmentTermsResult = { ok: true; terms: ConsignmentTerms } | { ok: false; error: string };

type Getter = { get(name: string): FormDataEntryValue | null };

const DEFAULT_COMMISSION = 10;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function text(v: FormDataEntryValue | null): string {
  return typeof v === "string" ? v.trim() : "";
}

function isIsoDate(v: string): boolean {
  if (!DATE_RE.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function optionalAmount(raw: string, label: string): { value: number | null } | { error: string } {
  if (!raw) return { value: null };
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return { error: `${label} debe ser un número igual o mayor que cero` };
  return { value: Math.round((n + Number.EPSILON * n) * 100) / 100 };
}

/** Valida y normaliza las condiciones de una consignación a partir del formulario. */
export function parseConsignmentTerms(form: Getter, today: string): ConsignmentTermsResult {
  const owner = text(form.get("owner_name"));
  if (owner.length < 2) return { ok: false, error: "El propietario es obligatorio" };

  const receivedRaw = text(form.get("received_at")) || today;
  if (!isIsoDate(receivedRaw)) return { ok: false, error: "La fecha de recepción no es válida" };

  const sellByRaw = text(form.get("sell_by"));
  if (sellByRaw && !isIsoDate(sellByRaw)) return { ok: false, error: "La fecha límite de venta no es válida" };

  const currencyRaw = text(form.get("agreed_currency")) || "DOP";
  if (currencyRaw !== "DOP" && currencyRaw !== "USD") return { ok: false, error: "La moneda debe ser DOP o USD" };

  const rateRaw = text(form.get("commission_rate"));
  const rate = rateRaw === "" ? DEFAULT_COMMISSION : Number(rateRaw);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) return { ok: false, error: "La comisión debe estar entre 0 y 100" };

  const agreed = optionalAmount(text(form.get("agreed_amount")), "El monto acordado");
  if ("error" in agreed) return { ok: false, error: agreed.error };
  const price = optionalAmount(text(form.get("list_price")), "El precio de venta");
  if ("error" in price) return { ok: false, error: price.error };

  const contract = text(form.get("contract_ref"));
  if (contract.length > 120) return { ok: false, error: "La referencia del contrato no puede superar 120 caracteres" };

  return {
    ok: true,
    terms: {
      owner_name: owner,
      owner_phone: text(form.get("owner_phone")) || null,
      received_at: receivedRaw,
      agreed_amount: agreed.value,
      agreed_currency: currencyRaw,
      list_price: price.value,
      commission_rate: rate,
      contract_ref: contract || null,
      sell_by: sellByRaw || null,
      notes: text(form.get("notes")) || null
    }
  };
}
