import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@autiva/database";

import type { Json } from "@autiva/database";

export interface InventoryGlLine {
  journal_line_id: string;
  entry_id: string;
  entry_date: string;
  description: string;
  source_type: string | null;
  source_id: string | null;
  reversal_of: string | null;
  account_id: string;
  account_code: string;
  account_name: string;
  vehicle_id: string | null;
  stock_no: string | null;
  vin: string | null;
  make: string | null;
  model: string | null;
  base_debit: string;
  base_credit: string;
}

export interface InventoryGlAmount {
  balanceCents: string;
  balance: string;
}

export interface InventoryGlDetail extends InventoryGlLine {
  amountCents: string;
  amount: string;
}

export interface InventoryGlReconciliation {
  accounts: Array<InventoryGlAmount & { accountId: string; code: string; name: string }>;
  totalCents: string;
  total: string;
  vehicles: Array<
    InventoryGlAmount & {
      vehicleId: string;
      stockNo: string | null;
      vin: string | null;
      make: string | null;
      model: string | null;
      lines: InventoryGlDetail[];
    }
  >;
  unassigned: InventoryGlAmount & { lines: InventoryGlDetail[] };
}

export async function fetchInventoryGlLines(
  supabase: SupabaseClient<Database>,
  dealerId: string,
  cutDate: string
): Promise<InventoryGlLine[]> {
  const { data, error } = await supabase.rpc(
    "get_vehicle_inventory_gl_reconciliation_payload_as_of_date",
    { p_dealer_id: dealerId, p_cut_date: cutDate }
  );
  if (error) throw error;

  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    typeof data.row_count !== "number" ||
    !Number.isSafeInteger(data.row_count) ||
    data.row_count < 0 ||
    !Array.isArray(data.lines) ||
    data.lines.length !== data.row_count ||
    !data.lines.every(isInventoryGlLine)
  ) {
    throw new Error("Respuesta de conciliación de inventario inválida o incompleta");
  }

  const lineIds = new Set(data.lines.map((line) => line.journal_line_id));
  if (lineIds.size !== data.lines.length) {
    throw new Error("Respuesta de conciliación de inventario duplicada");
  }

  return data.lines as InventoryGlLine[];
}

function isInventoryGlLine(value: Json | undefined): value is Json & InventoryGlLine {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return (
    typeof value.journal_line_id === "string" &&
    typeof value.entry_id === "string" &&
    typeof value.entry_date === "string" &&
    typeof value.description === "string" &&
    (typeof value.source_type === "string" || value.source_type === null) &&
    (typeof value.source_id === "string" || value.source_id === null) &&
    (typeof value.reversal_of === "string" || value.reversal_of === null) &&
    typeof value.account_id === "string" &&
    typeof value.account_code === "string" &&
    typeof value.account_name === "string" &&
    (typeof value.vehicle_id === "string" || value.vehicle_id === null) &&
    (typeof value.stock_no === "string" || value.stock_no === null) &&
    (typeof value.vin === "string" || value.vin === null) &&
    (typeof value.make === "string" || value.make === null) &&
    (typeof value.model === "string" || value.model === null) &&
    typeof value.base_debit === "string" &&
    typeof value.base_credit === "string"
  );
}

function toCents(value: string, label: string): bigint {
  if (typeof value !== "string" || !/^\d+(?:\.\d{1,2})?$/.test(value)) {
    throw new Error(`Importe inválido en ${label}`);
  }

  const [whole = "0", fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

function formatCents(cents: bigint): string {
  const sign = cents < 0n ? "-" : "";
  const absolute = cents < 0n ? -cents : cents;
  return `${sign}${absolute / 100n}.${(absolute % 100n).toString().padStart(2, "0")}`;
}

export function buildInventoryGlReconciliation(
  lines: readonly InventoryGlLine[],
  inventoryAccounts: ReadonlyArray<{ id: string; code: string; name: string }>
): InventoryGlReconciliation {
  const accounts = inventoryAccounts.map((account) => ({
    accountId: account.id,
    code: account.code,
    name: account.name,
    balanceCents: 0n
  }));
  const accountsById = new Map(accounts.map((account) => [account.accountId, account]));
  if (accountsById.size !== accounts.length) throw new Error("Cuenta de inventario duplicada");

  const vehiclesById = new Map<
    string,
    {
      vehicleId: string;
      stockNo: string | null;
      vin: string | null;
      make: string | null;
      model: string | null;
      balanceCents: bigint;
      lines: InventoryGlDetail[];
    }
  >();
  const unassigned = { balanceCents: 0n, lines: [] as InventoryGlDetail[] };

  for (const line of lines) {
    const account = accountsById.get(line.account_id);
    if (!account) throw new Error(`Cuenta de inventario desconocida: ${line.account_id}`);
    const amountCents = toCents(line.base_debit, `${line.account_id}.debit`) -
      toCents(line.base_credit, `${line.account_id}.credit`);
    const detail: InventoryGlDetail = {
      ...line,
      amountCents: amountCents.toString(),
      amount: formatCents(amountCents)
    };
    account.balanceCents += amountCents;

    if (line.vehicle_id === null) {
      unassigned.balanceCents += amountCents;
      unassigned.lines.push(detail);
      continue;
    }

    const vehicle = vehiclesById.get(line.vehicle_id) ?? {
      vehicleId: line.vehicle_id,
      stockNo: line.stock_no,
      vin: line.vin,
      make: line.make,
      model: line.model,
      balanceCents: 0n,
      lines: []
    };
    vehicle.balanceCents += amountCents;
    vehicle.lines.push(detail);
    vehiclesById.set(line.vehicle_id, vehicle);
  }

  // Orden legible para contabilidad: stock, luego VIN y por último el id interno; nunca por UUID a secas.
  const vehicleLabel = (vehicle: { stockNo: string | null; vin: string | null; vehicleId: string }) =>
    (vehicle.stockNo ?? "").trim() || (vehicle.vin ?? "").trim() || vehicle.vehicleId;
  const vehicleVin = (vehicle: { vin: string | null }) => (vehicle.vin ?? "").trim();
  const vehicleRows = [...vehiclesById.values()]
    .sort((left, right) =>
      vehicleLabel(left).localeCompare(vehicleLabel(right), "es", { numeric: true, sensitivity: "base" })
      || vehicleVin(left).localeCompare(vehicleVin(right), "es", { numeric: true, sensitivity: "base" })
      || left.vehicleId.localeCompare(right.vehicleId))
    .map(({ balanceCents, ...vehicle }) => ({
      ...vehicle,
      balanceCents: balanceCents.toString(),
      balance: formatCents(balanceCents)
    }));
  const accountRows = accounts.map(({ balanceCents, ...account }) => ({
    ...account,
    balanceCents: balanceCents.toString(),
    balance: formatCents(balanceCents)
  }));
  const totalCents = accounts.reduce((total, account) => total + account.balanceCents, 0n);

  return {
    accounts: accountRows,
    totalCents: totalCents.toString(),
    total: formatCents(totalCents),
    vehicles: vehicleRows,
    unassigned: {
      balanceCents: unassigned.balanceCents.toString(),
      balance: formatCents(unassigned.balanceCents),
      lines: unassigned.lines
    }
  };
}
