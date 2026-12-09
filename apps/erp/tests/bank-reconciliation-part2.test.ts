import { describe, expect, it } from "vitest";
import { parseBankStatementCsv, parseBankStatementDate, suggestBankMatches } from "@/lib/bank-reconciliation";

describe("bank reconciliation part 2", () => {
  it("acepta fechas locales DD/MM/YYYY, MM/DD/YYYY e ISO, y montos con moneda o formato latino", () => {
    expect(parseBankStatementDate("25/11/2026", 1)).toBe("2026-11-25");
    expect(parseBankStatementDate("11/25/2026", 2)).toBe("2026-11-25");
    expect(parseBankStatementDate("05/11/2026", 3, "mdy")).toBe("2026-05-11");
    expect(parseBankStatementDate("05/11/2026", 4, "dmy")).toBe("2026-11-05");

    const parsed = parseBankStatementCsv({
      expectedCurrency: "DOP",
      content: [
        "fecha;descripcion;referencia;debito;credito;saldo",
        "25/11/2026;Cargo bancario;REF-01;RD$ 1.234,56;;10.000,00",
        "26/11/2026;Transferencia recibida;REF-02;;RD$ 2,500.00;12,500.00"
      ].join("\n")
    });
    expect(parsed.lines).toHaveLength(2);
    expect(parsed.lines[0]?.postedOn).toBe("2026-11-25");
    expect(parsed.lines[0]?.debitCents).toBe(123456);
    expect(parsed.lines[1]?.creditCents).toBe(250000);
  });

  it("empareja por criterios configurables de referencia, tolerancia de días y monto", () => {
    const suggestions = suggestBankMatches({
      dealerId: "d1",
      bankAccountId: "b1",
      lines: [
        {
          id: "l1",
          postedOn: "2026-11-10",
          description: "Transferencia cliente",
          reference: "TRF-9988",
          debitCents: 0,
          creditCents: 100000,
          currency: "DOP",
          status: "unmatched"
        }
      ],
      transactions: [
        {
          id: "tx-wrong-ref",
          dealerId: "d1",
          bankAccountId: "b1",
          type: "income",
          amountCents: 100000,
          currency: "DOP",
          date: "2026-11-10",
          note: "TRF-1111",
          counterparty: "Otro"
        },
        {
          id: "tx-right-ref",
          dealerId: "d1",
          bankAccountId: "b1",
          type: "income",
          amountCents: 100000,
          currency: "DOP",
          date: "2026-11-15",
          note: "Pago TRF-9988",
          counterparty: "Cliente A"
        }
      ],
      criteria: { dayTolerance: 6, matchByReference: true }
    });
    expect(suggestions[0]?.status).toBe("unique");
    expect(suggestions[0]?.candidates[0]?.id).toBe("tx-right-ref");
  });
});
