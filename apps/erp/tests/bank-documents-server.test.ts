import { describe, expect, it } from "vitest";
import { loadBankDocuments } from "../src/lib/bank-documents-server";

function clientWithTransactions(
  transactions: Record<string, unknown>[],
  statementLines: Record<string, unknown>[] = []
) {
  return {
    from(table: string) {
      let rows = table === "transactions" ? transactions : statementLines;
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => {
          rows = rows.filter((row) => row[column] === value);
          return query;
        },
        in: (column: string, values: unknown[]) => {
          rows = rows.filter((row) => values.includes(row[column]));
          return query;
        },
        gte: () => query,
        lte: () => query,
        order: () => query,
        range: (from: number, to: number) => {
          const page = rows.slice(from, to + 1);
          return Promise.resolve({ data: page, error: null });
        },
        then: (resolve: (value: { data: unknown[]; error: null }) => unknown) =>
          Promise.resolve({ data: rows, error: null }).then(resolve)
      };
      return query;
    }
  };
}

describe("loadBankDocuments", () => {
  it("aplica el filtro de estado antes del tope y encuentra emitidos anteriores a 5000 documentos", async () => {
    const transactions = Array.from({ length: 5_001 }, (_, index) => ({
      id: `transaction-${index}`,
      dealer_id: "dealer-1",
      date: `2026-12-${String(8 - Math.floor(index / 1000)).padStart(2, "0")}`,
      created_at: `2026-12-08T12:00:${String(index % 60).padStart(2, "0")}Z`,
      document_kind: "check",
      bank_account_id: "account-1",
      document_number: String(index + 1),
      reference: null,
      counterparty: "Beneficiario",
      beneficiary_bank: null,
      beneficiary_account: null,
      concept_id: null,
      amount: 10,
      currency: "DOP",
      note: null,
      void_reason: null,
      delivered_at: index === 5_000 ? null : "2026-12-08T12:00:00Z",
      origin_type: "manual",
      record_status: "active",
      bank_accounts: { name: "Banco" },
      transaction_concepts: null
    }));

    const result = await loadBankDocuments(
      clientWithTransactions(transactions) as never,
      "dealer-1",
      { status: "issued" }
    );

    expect(result.rows.map(({ id }) => id)).toEqual(["transaction-5000"]);
    expect(result.truncated).toBe(false);
  });

  it("rechaza explícitamente más de 20.000 candidatos del filtro de estado", async () => {
    const transactions = Array.from({ length: 20_001 }, (_, index) => ({
      ...transaction(index),
    }));
    await expect(
      loadBankDocuments(clientWithTransactions(transactions) as never, "dealer-1", { status: "issued" })
    ).rejects.toThrow("Acota por fecha, cuenta u otros filtros");
  });

  it("no clasifica con líneas de conciliación truncadas por lote", async () => {
    const transactions = [transaction(1)];
    const statementLines = Array.from({ length: 5_001 }, (_, index) => ({
      id: `line-${index}`,
      dealer_id: "dealer-1",
      matched_transaction_id: "transaction-1",
      status: "matched"
    }));
    await expect(
      loadBankDocuments(clientWithTransactions(transactions, statementLines) as never, "dealer-1", { status: "issued" })
    ).rejects.toThrow("Acota por fecha, cuenta u otros filtros");
  });
});

function transaction(index: number) {
  return {
    id: `transaction-${index}`,
    dealer_id: "dealer-1",
    date: "2026-12-08",
    created_at: "2026-12-08T12:00:00Z",
    document_kind: "check",
    bank_account_id: "account-1",
    document_number: String(index),
    reference: null,
    counterparty: "Beneficiario",
    beneficiary_bank: null,
    beneficiary_account: null,
    concept_id: null,
    amount: 10,
    currency: "DOP",
    note: null,
    void_reason: null,
    delivered_at: null,
    origin_type: "manual",
    record_status: "active",
    bank_accounts: { name: "Banco" },
    transaction_concepts: null
  };
}
