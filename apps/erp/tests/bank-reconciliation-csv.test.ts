import { describe, expect, it } from "vitest";
import { buildBankReconciliationSummary } from "@/lib/bank-reconciliation-summary";
import { buildBankReconciliationExportData, toBankReconciliationCsv } from "@/lib/bank-reconciliation-export";

describe("bank reconciliation CSV", () => {
  it("exports account metadata and decimal money as numeric CSV cells without weakening text formula protection", () => {
    const summary = buildBankReconciliationSummary({
      month: "2026-05",
      account: { id: "account-1", currency: "DOP", openingBalanceCents: 0 },
      transactions: [
        { id: "income", date: "2026-05-01", createdAt: "2026-05-01T12:00:00Z", type: "income", amount: 1.25, recordStatus: "active" },
        { id: "expense", date: "2026-05-02", createdAt: "2026-05-02T12:00:00Z", type: "expense", amount: 3.5, recordStatus: "active", note: "=formula" }
      ],
      statementLines: [],
      bridgeMatchedTransactionIds: [],
      reconciliation: null
    }, "2026-05-31");
    const csv = toBankReconciliationCsv(buildBankReconciliationExportData(summary), {
      accountName: "Cuenta demo",
      currency: "DOP"
    });

    expect(csv).toContain('"Resumen","Cuenta","Cuenta demo"');
    expect(csv).toContain('"Resumen","Moneda","DOP"');
    expect(csv).toContain('"Saldo en libros","-2.25"');
    expect(csv).toContain('"Detalle del mes","2026-05-01","Movimiento bancario","Ingreso","sin vínculo","1.25"');
    expect(csv).toContain('"Detalle del mes","2026-05-02","\'=formula","Egreso","sin vínculo","-3.5"');
    expect(csv).toContain('"Saldo en banco","N/D"');
  });
});
