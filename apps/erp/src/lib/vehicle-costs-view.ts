import type { Currency } from "@autiva/database";

export interface LedgerVehicleCost {
  id: string;
  type: string;
  amount: number | null | undefined;
  currency: Currency;
  date: string | null | undefined;
  note?: string | null;
  source_type?: string | null;
}

export interface VehicleCostComponentForView {
  id: string;
  concept: string;
  amount: number | null | undefined;
  currency: Currency;
  base_amount: number | null | undefined;
  capitalization: string;
  validation_status: string;
  incurred_at: string;
  document_ref?: string | null;
  notes?: string | null;
}

export interface AccumulatedVehicleCostRow {
  id: string;
  type: string;
  amount: number;
  currency: Currency;
  date: string | null;
  note: string | null;
  source_type: string | null;
  origin: "ledger" | "component";
  capitalization: string | null;
  validation_status: string | null;
}

export interface ProjectedProfitabilityCost {
  id?: string;
  amount: number;
  currency: Currency;
  type?: string;
  source_type?: string | null;
}

function isPurchaseLedgerRow(cost: Pick<LedgerVehicleCost, "type" | "source_type">) {
  const type = cost.type.trim().toLowerCase();
  return cost.source_type === "vehicle_purchase" || type === "compra" || type === "purchase";
}

export function buildAccumulatedVehicleCosts(
  ledgerCosts: readonly LedgerVehicleCost[],
  components: readonly VehicleCostComponentForView[],
  conceptLabels: Record<string, string>
): AccumulatedVehicleCostRow[] {
  const hasPurchaseLedgerRow = ledgerCosts.some(isPurchaseLedgerRow);
  const ledgerRows: AccumulatedVehicleCostRow[] = ledgerCosts.map((cost) => ({
    id: `cost:${cost.id}`,
    type: cost.type,
    amount: Number(cost.amount) || 0,
    currency: cost.currency,
    date: cost.date ?? null,
    note: cost.note ?? null,
    source_type: cost.source_type ?? null,
    origin: "ledger",
    capitalization: null,
    validation_status: null
  }));
  const componentRows: AccumulatedVehicleCostRow[] = components
    .filter((component) => !(hasPurchaseLedgerRow && component.concept === "purchase"))
    .map((component) => ({
      id: `component:${component.id}`,
      type: conceptLabels[component.concept] ?? component.concept,
      amount: Number(component.amount) || 0,
      currency: component.currency,
      date: component.incurred_at ?? null,
      note: [component.document_ref, component.notes].filter(Boolean).join(" · ") || null,
      source_type: "vehicle_cost_component",
      origin: "component" as const,
      capitalization: component.capitalization,
      validation_status: component.validation_status
    }));

  return [...ledgerRows, ...componentRows].sort((left, right) => {
    const byDate = (right.date ?? "").localeCompare(left.date ?? "");
    return byDate || left.id.localeCompare(right.id);
  });
}

export function summarizeAccumulatedVehicleCosts(rows: readonly AccumulatedVehicleCostRow[]) {
  const totals: Partial<Record<Currency, number>> = {};
  for (const row of rows) {
    if (row.capitalization === "exclude") continue;
    totals[row.currency] = (totals[row.currency] ?? 0) + row.amount;
  }
  return totals;
}

export function buildProjectedProfitabilityCosts(
  ledgerCosts: readonly LedgerVehicleCost[],
  components: readonly VehicleCostComponentForView[],
  conceptLabels: Record<string, string>
): ProjectedProfitabilityCost[] {
  const ledgerRows: ProjectedProfitabilityCost[] = ledgerCosts.map((cost) => ({
    id: cost.id,
    amount: Number(cost.amount) || 0,
    currency: cost.currency,
    type: cost.type,
    source_type: cost.source_type ?? null
  }));
  const componentRows: ProjectedProfitabilityCost[] = components
    .filter((component) => component.capitalization !== "exclude" && component.concept !== "purchase")
    .map((component) => ({
      id: component.id,
      amount: Number(component.base_amount) || 0,
      currency: "DOP",
      type: conceptLabels[component.concept] ?? component.concept,
      source_type: "vehicle_cost_component"
    }));
  return [...ledgerRows, ...componentRows];
}
