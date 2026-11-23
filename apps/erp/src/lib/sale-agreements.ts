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

/** Datos del beneficio o regalo, en el orden en que se leen: cantidad, monto, kilometraje límite y vigencia. */
export function agreementBenefitParts(
  agreement: { benefit_quantity: number | null; benefit_amount: number | null; benefit_km_limit: number | null; valid_until: string | null },
  formatDate: (date: string) => string
): string[] {
  const money = (value: number) => value.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return [
    agreement.benefit_quantity !== null ? `Cantidad: ${agreement.benefit_quantity}` : null,
    agreement.benefit_amount !== null ? `Monto: RD$ ${money(agreement.benefit_amount)}` : null,
    agreement.benefit_km_limit !== null ? `Hasta ${agreement.benefit_km_limit.toLocaleString("es-DO")} km` : null,
    agreement.valid_until ? `Vigente hasta ${formatDate(agreement.valid_until)}` : null
  ].filter((part): part is string => part !== null);
}

/** La fecha original solo se muestra si el acuerdo se reprogramó. */
export function wasRescheduled(agreement: { original_committed_date: string; committed_date: string }): boolean {
  return agreement.original_committed_date !== agreement.committed_date;
}
