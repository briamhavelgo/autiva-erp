export function fmtMoney(amount: number | null | undefined, currency?: string | null): string {
  if (amount == null) return "-";
  return new Intl.NumberFormat("es-DO", {
    style: "currency",
    currency: currency === "USD" ? "USD" : "DOP",
    maximumFractionDigits: 0
  }).format(amount);
}

export function fmtMoneyShort(amount: number | null | undefined, currency?: string | null): string {
  if (amount == null) return "-";
  return `${fmtMoney(amount, currency)} ${currency ?? "DOP"}`;
}

export function fmtDate(date: string | null | undefined): string {
  if (!date) return "-";
  return new Intl.DateTimeFormat("es-DO", { dateStyle: "medium" }).format(new Date(date));
}

export function fmtDateTime(date: string | null | undefined): string {
  if (!date) return "-";
  return new Intl.DateTimeFormat("es-DO", { dateStyle: "short", timeStyle: "short" }).format(new Date(date));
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
  lost: "destructive"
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

export const LEAD_STAGE_LABELS: Record<string, string> = {
  new: "Nuevo",
  contacted: "Contactado",
  qualified: "Calificado",
  proposal: "Propuesta",
  negotiation: "Negociación",
  won: "Ganado",
  lost: "Perdido"
};
