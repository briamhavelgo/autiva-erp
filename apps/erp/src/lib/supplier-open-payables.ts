// Aviso al emitir un cheque, una transferencia o un egreso a un proveedor: si tiene cuentas por pagar abiertas, el pago
// debe registrarse desde la cuenta por pagar (así se descuenta de la factura y no queda abierta para pagarla otra vez).

export interface SupplierOpenPayables {
  id: string;
  name: string;
  /** Cuentas por pagar abiertas con saldo pendiente. */
  openCount: number;
  /** Saldo pendiente por moneda. */
  totals: Array<{ currency: string; amount: number }>;
}

/** Pestaña de Finanzas donde se pagan las cuentas por pagar. */
export const PAYABLES_TAB_HREF = "/finance?tab=payables";

/** Pestañas de Finanzas que se pueden abrir con `?tab=`. */
export const FINANCE_TABS = ["accounts", "transactions", "cashboxes", "receivables", "payables", "commissions"] as const;
export type FinanceTab = (typeof FINANCE_TABS)[number];

export function financeTabFromParam(value: string | string[] | undefined): FinanceTab {
  const tab = Array.isArray(value) ? value[0] : value;
  return (FINANCE_TABS as readonly string[]).includes(tab ?? "") ? (tab as FinanceTab) : "accounts";
}

const cents = (value: number) => Math.round(value * 100) / 100;

/**
 * Resume por proveedor las cuentas por pagar abiertas con saldo. `settledByPayable` es lo ya aplicado a cada cuenta
 * (pagos más retenciones, como `get_payable_settlement_totals`). Conserva el orden de `suppliers`.
 */
export function summarizeOpenPayablesBySupplier(
  suppliers: ReadonlyArray<{ id: string; name: string }>,
  payables: ReadonlyArray<{ id: string; supplier_id: string | null; amount: number | string; currency: string }>,
  settledByPayable: ReadonlyMap<string, number>
): SupplierOpenPayables[] {
  const bySupplier = new Map<string, { count: number; totals: Map<string, number> }>();
  for (const payable of payables) {
    if (!payable.supplier_id) continue;
    const remaining = cents(Number(payable.amount) - (settledByPayable.get(payable.id) ?? 0));
    if (!(remaining > 0)) continue;
    const entry = bySupplier.get(payable.supplier_id) ?? { count: 0, totals: new Map<string, number>() };
    entry.count += 1;
    entry.totals.set(payable.currency, cents((entry.totals.get(payable.currency) ?? 0) + remaining));
    bySupplier.set(payable.supplier_id, entry);
  }
  return suppliers.map((supplier) => {
    const entry = bySupplier.get(supplier.id);
    return {
      id: supplier.id,
      name: supplier.name,
      openCount: entry?.count ?? 0,
      totals: entry ? [...entry.totals].map(([currency, amount]) => ({ currency, amount })) : []
    };
  });
}
