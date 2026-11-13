export const SALE_AGREEMENT_TYPE_LABELS: Record<string, string> = {
  benefit: "Beneficio",
  review: "Revisión",
  gift: "Regalo",
  other: "Otro compromiso"
};

export const SALE_AGREEMENT_STATUS_LABELS: Record<string, string> = {
  pending: "Pendiente",
  fulfilled: "Cumplido",
  cancelled: "Cancelado"
};

export function saleAgreementTypeLabel(type: string): string {
  return SALE_AGREEMENT_TYPE_LABELS[type] ?? SALE_AGREEMENT_TYPE_LABELS.other!;
}

/** Un acuerdo pendiente cuya fecha comprometida ya pasó. Las fechas son AAAA-MM-DD. */
export function isSaleAgreementOverdue(status: string, committedDate: string, today: string): boolean {
  return status === "pending" && committedDate < today;
}

/** Enlace al acuerdo en el CRM, que es donde se registra y se da seguimiento. */
export function crmAgreementHref(crmUrl: string, agreementId: string): string {
  return `${crmUrl.replace(/\/+$/, "")}/agreements?agreement=${encodeURIComponent(agreementId)}`;
}
