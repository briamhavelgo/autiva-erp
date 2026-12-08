import { toCsv } from "@/lib/csv";

export type FinanceMovement = {
  id: string;
  date: string;
  created_at: string;
  type: string;
  document_kind?: string | null;
  amount: number;
  document_number: string | null;
  ncf?: string | null;
  reference: string | null;
  category: string | null;
  /** Nombre del concepto del catálogo (`transaction_concepts`) cuando el movimiento tiene `concept_id`. */
  concept_name?: string | null;
  note: string | null;
  counterparty: string | null;
  record_status: string;
  reconciled: boolean;
  reconciliationConflict?: boolean;
};

export type FinanceMovementExportRow = {
  id: string;
  date: string;
  type: string;
  number: string;
  reference: string;
  concept: string;
  counterparty: string;
  debit: number;
  credit: number;
  balance: number;
  status: "Activo" | "Anulado";
  reconciled: "Sí" | "No" | "En conflicto";
};

function assertIsoDate(value: string): void {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error("Fecha inválida");
  }
}

function signedCents(movement: FinanceMovement): number {
  const cents = Math.round(movement.amount * 100);
  return movement.type === "income" ? cents : -cents;
}

export function buildFinanceMovementExport(input: {
  openingBalanceCents: number;
  from: string;
  to: string;
  priorMovements: FinanceMovement[];
  movements: FinanceMovement[];
}): {
  openingBalance: number;
  closingBalance: number;
  currentBookBalance: number;
  rows: FinanceMovementExportRow[];
} {
  assertIsoDate(input.from);
  assertIsoDate(input.to);
  if (input.from.slice(0, 7) !== input.to.slice(0, 7) || input.from > input.to) {
    throw new Error("El rango debe pertenecer a un solo mes");
  }

  const openingCents = input.openingBalanceCents + input.priorMovements
    .filter((movement) => movement.record_status === "active" && movement.date < input.from)
    .reduce((sum, movement) => sum + signedCents(movement), 0);
  let balanceCents = openingCents;
  const rows = input.movements
    .filter((movement) => movement.date >= input.from && movement.date <= input.to)
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    .map((movement): FinanceMovementExportRow => {
      const cents = Math.round(movement.amount * 100);
      if (movement.record_status === "active") balanceCents += signedCents(movement);
      const movementTypeLabel = movement.document_kind === "bank_charge"
        ? "Cargo bancario"
        : movement.document_kind === "bank_credit"
          ? "Crédito bancario"
          : movement.document_kind === "check"
            ? "Cheque"
            : movement.document_kind === "transfer"
              ? "Transferencia"
              : movement.type;
      return {
        id: movement.id,
        date: movement.date,
        type: movementTypeLabel,
        number: movement.document_number ?? movement.ncf ?? "",
        reference: movement.reference ?? "",
        concept: movement.concept_name ?? movement.category ?? movement.note ?? "",
        counterparty: movement.counterparty ?? "",
        debit: movement.type === "expense" ? cents / 100 : 0,
        credit: movement.type === "income" ? cents / 100 : 0,
        balance: balanceCents / 100,
        status: movement.record_status === "active" ? "Activo" : "Anulado",
        reconciled: movement.reconciliationConflict ? "En conflicto" : movement.reconciled ? "Sí" : "No"
      };
    });
  const currentBookCents = input.openingBalanceCents + [...input.priorMovements, ...input.movements]
    .filter((movement) => movement.record_status === "active")
    .reduce((sum, movement) => sum + signedCents(movement), 0);

  return {
    openingBalance: openingCents / 100,
    closingBalance: balanceCents / 100,
    currentBookBalance: currentBookCents / 100,
    rows
  };
}

export function toFinanceMovementsCsv(rows: readonly FinanceMovementExportRow[]): string {
  return toCsv(
    ["Fecha", "Tipo", "Número", "Referencia", "Concepto", "Beneficiario", "Débito", "Crédito", "Saldo corrido", "Estado", "Conciliado"],
    rows.map(({ date, type, number, reference, concept, counterparty, debit, credit, balance, status, reconciled }) =>
      [date, type, number, reference, concept, counterparty, debit, credit, balance, status, reconciled]
    )
  );
}
