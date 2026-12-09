import { describe, expect, it } from "vitest";
import { buildCashFlowStatement, parseBankStatementCsv, splitNewStatementLines, statementLineContentKey, suggestBankMatches } from "@/lib/bank-reconciliation";

describe("bank reconciliation and cash flow (#48)", () => {
  it("parses valid CSV with comma or semicolon delimiters and computes deterministic SHA-256", () => {
    const csv = [
      "fecha;descripcion;referencia;debito;credito;saldo;moneda",
      "2026-11-10;Deposito cliente;REF-001;0;150000.50;500000.50;DOP",
      "2026-11-11;Pago suplidor;REF-002;25000.00;0;475000.50;DOP"
    ].join("\n");

    const parsed = parseBankStatementCsv({ content: csv, expectedCurrency: "DOP" });
    expect(parsed.delimiter).toBe(";");
    expect(parsed.lines).toHaveLength(2);
    expect(parsed.totalCreditCents).toBe(15000050);
    expect(parsed.totalDebitCents).toBe(2500000);
    expect(parsed.fileSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("rejects mismatched currency, invalid dates, and simultaneous debit/credit", () => {
    expect(() =>
      parseBankStatementCsv({
        content: "date,description,debit,credit,currency\n2026-11-10,Pago,100,0,USD",
        expectedCurrency: "DOP"
      })
    ).toThrow(/moneda/i);

    expect(() =>
      parseBankStatementCsv({
        content: "date,description,debit,credit\n2026-02-30,Pago,100,0",
        expectedCurrency: "DOP"
      })
    ).toThrow(/fecha/i);

    expect(() =>
      parseBankStatementCsv({
        content: "date,description,debit,credit\n2026-11-10,Pago,100,50",
        expectedCurrency: "DOP"
      })
    ).toThrow(/exactamente un monto/i);
  });

  it("flags ambiguous matches instead of auto-reconciling and isolates by dealer/bank", () => {
    const suggestions = suggestBankMatches({
      dealerId: "dealer-a",
      bankAccountId: "bank-1",
      lines: [
        { id: "l1", postedOn: "2026-11-10", debitCents: 0, creditCents: 100000, currency: "DOP", status: "unmatched" },
        { id: "l2", postedOn: "2026-11-12", debitCents: 50000, creditCents: 0, currency: "DOP", status: "unmatched" }
      ],
      transactions: [
        { id: "tx-other-dealer", dealerId: "dealer-b", bankAccountId: "bank-1", type: "income", amountCents: 100000, currency: "DOP", date: "2026-11-10", note: null, counterparty: null },
        { id: "tx-1", dealerId: "dealer-a", bankAccountId: "bank-1", type: "income", amountCents: 100000, currency: "DOP", date: "2026-11-11", note: "Cobro A", counterparty: null },
        { id: "tx-2", dealerId: "dealer-a", bankAccountId: "bank-1", type: "expense", amountCents: 50000, currency: "DOP", date: "2026-11-12", note: "Pago 1", counterparty: null },
        { id: "tx-3", dealerId: "dealer-a", bankAccountId: "bank-1", type: "expense", amountCents: 50000, currency: "DOP", date: "2026-11-13", note: "Pago 2", counterparty: null }
      ]
    });

    expect(suggestions[0]).toMatchObject({ lineId: "l1", status: "unique" });
    expect(suggestions[0]?.candidates.map((c) => c.id)).toEqual(["tx-1"]);
    expect(suggestions[1]).toMatchObject({ lineId: "l2", status: "ambiguous" });
    expect(suggestions[1]?.candidates).toHaveLength(2);
  });

  it("excludes voided and already reconciled transactions from candidates", () => {
    const suggestions = suggestBankMatches({
      dealerId: "dealer-a",
      bankAccountId: "bank-1",
      lines: [{ id: "l1", postedOn: "2026-11-10", debitCents: 0, creditCents: 100000, currency: "DOP", status: "unmatched" }],
      transactions: [
        { id: "voided", dealerId: "dealer-a", bankAccountId: "bank-1", type: "income", amountCents: 100000, currency: "DOP", date: "2026-11-10", note: null, counterparty: null, recordStatus: "voided" },
        { id: "matched", dealerId: "dealer-a", bankAccountId: "bank-1", type: "income", amountCents: 100000, currency: "DOP", date: "2026-11-10", note: null, counterparty: null, reconciled: true },
        { id: "active", dealerId: "dealer-a", bankAccountId: "bank-1", type: "income", amountCents: 100000, currency: "DOP", date: "2026-11-10", note: null, counterparty: null, recordStatus: "active" }
      ]
    });

    expect(suggestions[0]?.candidates.map(({ id }) => id)).toEqual(["active"]);
  });

  it("builds cash flow statement grouped by movement source", () => {
    const statement = buildCashFlowStatement([
      { sourceType: "payment_collection", debitCents: 500000, creditCents: 0 },
      { sourceType: "supplier_tax_payment", debitCents: 0, creditCents: 120000 },
      { sourceType: "transaction_transfer", debitCents: 100000, creditCents: 30000 }
    ]);

    expect(statement.totalInflows).toBe(6000);
    expect(statement.totalOutflows).toBe(1500);
    expect(statement.netCashFlow).toBe(4500);
    expect(statement.rows).toHaveLength(3);
  });

  it("muestra los anticipos a proveedores con su propio nombre y no con el código interno", () => {
    const statement = buildCashFlowStatement([
      { sourceType: "supplier_advance", debitCents: 0, creditCents: 25000 }
    ]);

    expect(statement.rows).toEqual([{ category: "Anticipos a proveedores", inflows: 0, outflows: 250, net: -250 }]);
  });

  it("clasifica el reverso de un anticipo dentro de anticipos a proveedores", () => {
    const statement = buildCashFlowStatement([
      { sourceType: "supplier_advance:reversal", debitCents: 25000, creditCents: 0 }
    ]);

    expect(statement.rows).toEqual([{ category: "Anticipos a proveedores", inflows: 250, outflows: 0, net: 250 }]);
  });
});

describe("líneas de extracto ya importadas (H-3)", () => {
  const line = (over: Partial<{ postedOn: string; description: string; reference: string | null; debitCents: number; creditCents: number }> = {}) => ({
    postedOn: "2026-12-09", description: "CARGO", reference: "REF-1", debitCents: 5555, creditCents: 0, currency: "DOP", ...over
  });

  it("la clave no depende de la posición de la línea ni de espacios sobrantes", () => {
    expect(statementLineContentKey(line())).toBe(statementLineContentKey(line({ description: " CARGO " })));
    expect(statementLineContentKey(line())).not.toBe(statementLineContentKey(line({ debitCents: 5556 })));
  });

  it("descarta todas las líneas cuando el extracto ya está en la cuenta", () => {
    const result = splitNewStatementLines([line(), line({ reference: "REF-2", creditCents: 9999, debitCents: 0 })], [line(), line({ reference: "REF-2", creditCents: 9999, debitCents: 0 })]);
    expect(result.fresh).toEqual([]);
    expect(result.skipped).toBe(2);
  });

  it("solo deja pasar los movimientos nuevos de un extracto que se solapa", () => {
    const nuevo = line({ postedOn: "2026-12-10", reference: "REF-3" });
    const result = splitNewStatementLines([line(), nuevo], [line()]);
    expect(result.fresh).toEqual([nuevo]);
    expect(result.skipped).toBe(1);
  });

  it("no confunde campos distintos que contienen | al deduplicar un solapamiento", () => {
    const first = line({ description: "CARGO|SERVICIO", reference: "REF" });
    const second = line({ description: "CARGO", reference: "SERVICIO|REF" });

    const result = splitNewStatementLines([first, second], [first]);

    expect(statementLineContentKey(first)).not.toBe(statementLineContentKey(second));
    expect(result.fresh).toEqual([second]);
    expect(result.skipped).toBe(1);
  });

  it("respeta las repeticiones legítimas: dos cargos idénticos con uno ya importado deja entrar el segundo", () => {
    const result = splitNewStatementLines([line(), line()], [line()]);
    expect(result.fresh).toHaveLength(1);
    expect(result.skipped).toBe(1);
  });

  it("sin líneas existentes entran todas", () => {
    const result = splitNewStatementLines([line(), line({ reference: "REF-9" })], []);
    expect(result.fresh).toHaveLength(2);
    expect(result.skipped).toBe(0);
  });
});
