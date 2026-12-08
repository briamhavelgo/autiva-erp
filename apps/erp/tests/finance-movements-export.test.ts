import { describe, expect, it } from "vitest";
import { buildFinanceMovementExport, toFinanceMovementsCsv } from "@/lib/finance-movements-export";
import { readPaginatedRows } from "@/lib/read-paginated-rows";

const movement = (overrides: Partial<Parameters<typeof buildFinanceMovementExport>[0]["movements"][number]> = {}) => ({
  id: "movement-1",
  date: "2026-03-01",
  created_at: "2026-03-01T09:00:00.000Z",
  type: "income",
  amount: 100,
  document_number: null,
  reference: null,
  category: "Venta",
  note: null,
  counterparty: null,
  record_status: "active",
  reconciled: false,
  ...overrides
});

describe("finance monthly movement export", () => {
  it("starts from opening plus prior active movements and keeps an independent month-end balance", () => {
    const result = buildFinanceMovementExport({
      openingBalanceCents: 100_000,
      from: "2026-03-01",
      to: "2026-03-31",
      priorMovements: [
        movement({ id: "prior-income", date: "2026-01-01", amount: 500 }),
        movement({ id: "prior-expense", date: "2026-02-01", type: "expense", amount: 200 }),
        movement({ id: "prior-void", date: "2026-02-02", amount: 90, record_status: "voided" })
      ],
      movements: [
        movement({ id: "current-income" }),
        movement({ id: "future", date: "2026-04-01", type: "expense", amount: 300 })
      ]
    });

    expect(result.openingBalance).toBe(1300);
    expect(result.rows.map(({ id, balance }) => [id, balance])).toEqual([["current-income", 1400]]);
    expect(result.closingBalance).toBe(1400);
    expect(result.currentBookBalance).toBe(1100);
    expect(result.closingBalance).not.toBe(result.currentBookBalance);
  });

  it("orders same-day movements by creation time then id, and does not apply voided rows", () => {
    const result = buildFinanceMovementExport({
      openingBalanceCents: 0,
      from: "2026-03-01",
      to: "2026-03-31",
      priorMovements: [],
      movements: [
        movement({ id: "z", amount: 5 }),
        movement({ id: "b", created_at: "2026-03-01T08:00:00Z", amount: 10 }),
        movement({ id: "a", created_at: "2026-03-01T08:00:00Z", type: "expense", amount: 3 }),
        movement({ id: "void", type: "expense", amount: 100, record_status: "voided", reconciled: true })
      ]
    });

    expect(result.rows.map(({ id }) => id)).toEqual(["a", "b", "void", "z"]);
    expect(result.rows.map(({ balance, status }) => [balance, status])).toEqual([
      [-3, "Activo"], [7, "Activo"], [7, "Anulado"], [12, "Activo"]
    ]);
    expect(result.rows[2]?.reconciled).toBe("Sí");
  });

  it("marks historical duplicate matches as conflicts without changing normal reconciliation labels", () => {
    const result = buildFinanceMovementExport({
      openingBalanceCents: 0,
      from: "2026-03-01",
      to: "2026-03-31",
      priorMovements: [],
      movements: [
        movement({ id: "conflict", reconciled: false, reconciliationConflict: true }),
        movement({ id: "matched", reconciled: true }),
        movement({ id: "unmatched" })
      ]
    });

    expect(result.rows.map(({ reconciled }) => reconciled)).toEqual(["En conflicto", "Sí", "No"]);
    expect(toFinanceMovementsCsv(result.rows)).toContain('"En conflicto"');
  });

  it("rejects invalid dates and non-monthly ranges", () => {
    expect(() => buildFinanceMovementExport({
      openingBalanceCents: 0, from: "2026-02-30", to: "2026-03-31", priorMovements: [], movements: []
    })).toThrow(/fecha/i);
    expect(() => buildFinanceMovementExport({
      openingBalanceCents: 0, from: "2026-02-01", to: "2026-03-31", priorMovements: [], movements: []
    })).toThrow(/mes/i);
  });

  it("keeps all paginated rows beyond 1,000 and protects spreadsheet formulas in CSV text", async () => {
    const source = Array.from({ length: 1250 }, (_, index) => movement({
      id: `movement-${String(index).padStart(4, "0")}`,
      date: "2026-03-01",
      created_at: `2026-03-01T09:${String(Math.floor(index / 60)).padStart(2, "0")}:${String(index % 60).padStart(2, "0")}.000Z`,
      amount: 1
    }));
    const paged = await readPaginatedRows(async (from, to) => ({
      data: source.slice(from, to + 1),
      error: null
    }));
    const result = buildFinanceMovementExport({
      openingBalanceCents: 50_000,
      from: "2026-03-01",
      to: "2026-03-31",
      priorMovements: [],
      movements: paged
    });

    expect(result.rows).toHaveLength(1250);
    expect(new Set(result.rows.map(({ id }) => id)).size).toBe(1250);
    expect(result.rows.at(-1)?.balance).toBe(1750);
    const unsafe = buildFinanceMovementExport({
      openingBalanceCents: 0, from: "2026-03-01", to: "2026-03-31", priorMovements: [],
      movements: [movement({ category: "=SUM(A1:A2)" })]
    });
    expect(toFinanceMovementsCsv(unsafe.rows)).toContain("'=SUM(A1:A2)");
  });

  it("identifica cargos y créditos bancarios y usa NCF cuando no hay document_number", () => {
    const result = buildFinanceMovementExport({
      openingBalanceCents: 0,
      from: "2026-03-01",
      to: "2026-03-31",
      priorMovements: [],
      movements: [
        movement({ id: "chg", type: "expense", document_kind: "bank_charge", ncf: "B0100000010", amount: 50 }),
        movement({ id: "crd", type: "income", document_kind: "bank_credit", ncf: null, amount: 75 })
      ]
    });

    expect(result.rows.map(({ type, number, debit, credit }) => ({ type, number, debit, credit }))).toEqual([
      { type: "Cargo bancario", number: "B0100000010", debit: 50, credit: 0 },
      { type: "Crédito bancario", number: "", debit: 0, credit: 75 }
    ]);
  });

  it("muestra el nombre del concepto del catálogo en la columna Concepto, antes que la categoría o la nota", () => {
    const result = buildFinanceMovementExport({
      openingBalanceCents: 0,
      from: "2026-03-01",
      to: "2026-03-31",
      priorMovements: [],
      movements: [
        movement({ id: "a", created_at: "2026-03-01T09:00:00.000Z", type: "expense", category: null, note: "Detalle libre", concept_name: "Mantenimiento" }),
        movement({ id: "b", created_at: "2026-03-01T10:00:00.000Z", type: "expense", category: null, note: "Solo nota", concept_name: null }),
        movement({ id: "c", created_at: "2026-03-01T11:00:00.000Z", type: "expense", category: "Categoría vieja", note: null }),
        movement({ id: "d", created_at: "2026-03-01T12:00:00.000Z", type: "expense", category: null, note: null })
      ]
    });

    expect(result.rows.map(({ concept }) => concept)).toEqual(["Mantenimiento", "Solo nota", "Categoría vieja", ""]);
  });
});
