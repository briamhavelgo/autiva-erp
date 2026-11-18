export interface ConsignmentInvoiceInput {
  salePrice: number;
  commissionRate: number;
  commissionAmount: number | null;
  vehicleLabel: string;
}

export interface ConsignmentInvoiceLine {
  description: string;
  qty: 1;
  unit_price: number;
  amount: number;
  itbis: number;
  itbis_rate: 18;
  is_exempt: false;
}

/**
 * Calcula la línea fiscal de comisión (ITBIS 18% incluido) al facturar la venta de una unidad consignada.
 */
export function buildConsignmentCommissionLine(
  input: ConsignmentInvoiceInput
): { ok: true; line: ConsignmentInvoiceLine; gross: number } | { ok: false; error: string } {
  const gross = input.commissionAmount != null
    ? Math.round(Number(input.commissionAmount) * 100) / 100
    : Math.round(((input.salePrice * Number(input.commissionRate)) / 100) * 100) / 100;

  if (!Number.isFinite(gross) || gross <= 0) {
    return { ok: false, error: "La consignación no tiene una comisión válida para facturar." };
  }

  const subtotal = Math.round((gross / 1.18) * 100) / 100;
  const itbis = Math.round((gross - subtotal) * 100) / 100;

  return {
    ok: true,
    gross,
    line: {
      description: `Comisión por venta en consignación — ${input.vehicleLabel}`,
      qty: 1,
      unit_price: subtotal,
      amount: subtotal,
      itbis,
      itbis_rate: 18,
      is_exempt: false
    }
  };
}
