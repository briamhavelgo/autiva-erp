export function fmtMoney(amount: number | null | undefined, currency?: string | null): string {
  if (amount == null) return "-";
  return new Intl.NumberFormat("es-DO", {
    style: "currency",
    currency: currency === "USD" ? "USD" : "DOP",
    maximumFractionDigits: 0
  }).format(amount);
}

export function fmtMoneyDecimal(amount: number | null | undefined, currency?: string | null): string {
  if (amount == null) return "-";
  return new Intl.NumberFormat("es-DO", {
    style: "currency",
    currency: currency === "USD" ? "USD" : "DOP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amount);
}

export function fmtMoneyShort(amount: number | null | undefined, currency?: string | null): string {
  if (amount == null) return "-";
  return `${fmtMoney(amount, currency)} ${currency ?? "DOP"}`;
}

export function formatCurrencyLabel(currency: string | null | undefined): string {
  return currency === "USD" ? "Dólares Estadounidenses (USD)" : "Pesos Dominicanos (DOP)";
}

export function fmtDate(date: string | null | undefined): string {
  if (!date) return "-";
  // Las fechas "YYYY-MM-DD" (date-only) se interpretan en hora local: parsearlas
  // como UTC las mostraba un día antes en zonas UTC-4.
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const value = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(date);
  return new Intl.DateTimeFormat("es-DO", { dateStyle: "medium" }).format(value);
}

export function fmtDateTime(date: string | null | undefined): string {
  if (!date) return "-";
  return new Intl.DateTimeFormat("es-DO", { dateStyle: "short", timeStyle: "short" }).format(new Date(date));
}

export function formatCedula(value: string | null | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "").slice(0, 11);
  return digits.replace(/^(\d{0,3})(\d{0,7})(\d{0,1}).*$/, (_, first, middle, last) =>
    [first, middle, last].filter(Boolean).join("-")
  );
}

export function formatRnc(value: string | null | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "").slice(0, 9);
  return digits.replace(/^(\d{0,3})(\d{0,5})(\d{0,1}).*$/, (_, first, middle, last) =>
    [first, middle, last].filter(Boolean).join("-")
  );
}

export function formatPhone(value: string | null | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "").slice(0, 10);
  return digits.replace(/^(\d{0,3})(\d{0,3})(\d{0,4}).*$/, (_, area, prefix, line) =>
    [area, prefix, line].filter(Boolean).join("-")
  );
}

export function formatPhoneList(value: string | null | undefined): string {
  return (value ?? "")
    .split(/\s*\/\s*/)
    .map((phone) => formatPhone(phone))
    .filter(Boolean)
    .join(" / ");
}

export type BadgeVariant = "default" | "secondary" | "destructive" | "outline" | "success" | "warning" | "info" | "brand";

export const VEHICLE_STATUS_LABELS: Record<string, string> = {
  in_transit: "En tránsito",
  in_stock: "En stock",
  available: "Disponible",
  reserved: "Reservado",
  sold: "Vendido",
  in_repair: "En taller",
  consigned: "Consignado",
  in_auction: "En subasta",
  returned: "Devuelto",
  lost: "Perdido"
};

export const VEHICLE_STATUS_VARIANTS: Record<string, BadgeVariant> = {
  in_transit: "warning",
  in_stock: "default",
  available: "success",
  reserved: "warning",
  sold: "secondary",
  in_repair: "warning",
  consigned: "brand",
  in_auction: "brand",
  returned: "secondary",
  lost: "destructive"
};

export const VEHICLE_SOURCE_LABELS: Record<string, string> = {
  purchase: "Importación directa",
  import: "Importación directa",
  auction: "Subasta",
  auction_copart: "Subasta Copart",
  auction_manheim: "Subasta Manheim",
  dealer_purchase: "Compra a otro dealer",
  trade_in: "Canje (trade-in)",
  tradein: "Canje (trade-in)",
  consignment: "Consignación"
};

export const ORDER_STATUS_LABELS: Record<string, string> = {
  draft: "Borrador",
  confirmed: "Confirmada",
  invoiced: "Facturada",
  delivered: "Entregada",
  cancelled: "Cancelada"
};

export const ORDER_STATUS_VARIANTS: Record<string, BadgeVariant> = {
  draft: "outline",
  confirmed: "info",
  invoiced: "warning",
  delivered: "success",
  cancelled: "destructive"
};

export const PURCHASE_STATUS_LABELS: Record<string, string> = {
  draft: "Borrador",
  placed: "Solicitada",
  received: "Recibida",
  cancelled: "Cancelada"
};

export const AUCTION_STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  bid: "Ofertada",
  won: "Adjudicada",
  lost: "No adjudicada"
};

export const CONSIGNMENT_STATUS_LABELS: Record<string, string> = {
  in: "En consignación",
  sold: "Vendida",
  returned: "Devuelta"
};

export const COMMISSION_STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  paid: "Pagada",
  cancelled: "Cancelada"
};

export const LEAD_STAGE_LABELS: Record<string, string> = {
  new: "Nuevo",
  contacted: "Contactado",
  qualified: "Calificado",
  proposal: "Propuesta",
  negotiation: "Negociación",
  won: "Ganado",
  lost: "Perdido"
};
