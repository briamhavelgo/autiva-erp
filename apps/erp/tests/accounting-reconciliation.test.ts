import { describe, expect, it } from "vitest";
import {
  detectDuplicateSources,
  isBalanced,
  missingRequiredEvents,
  reconcileAuxiliaryControls,
  reconcileInvoiceTotals,
  trialBalance,
  type InvoiceTotalInput,
  type PostedInvoiceLine,
  type ReconciliationSource,
  type TrialBalanceLine
} from "@/lib/accounting-reconciliation";

function source(
  overrides: Partial<ReconciliationSource> & Pick<ReconciliationSource, "sourceId">
): ReconciliationSource {
  return {
    dealerId: "dealer-1",
    sourceType: "sale_order",
    postingRole: "invoice",
    ...overrides
  };
}

function postedLine(
  overrides: Partial<PostedInvoiceLine> & Pick<PostedInvoiceLine, "role">
): PostedInvoiceLine {
  return {
    dealerId: "dealer-1",
    sourceType: "invoice",
    sourceId: "inv-1",
    debit: "0.00",
    credit: "0.00",
    ...overrides
  };
}

const invoice: InvoiceTotalInput = {
  dealerId: "dealer-1",
  sourceType: "invoice",
  sourceId: "inv-1",
  total: "1180000.00"
};

describe("trialBalance", () => {
  it("agrupa por cuenta y suma débitos y créditos en centavos", () => {
    const lines: TrialBalanceLine[] = [
      { accountId: "cash", debit: "100000.00", credit: "0.00" },
      { accountId: "cash", debit: "25000.50", credit: "0.00" },
      { accountId: "sales_revenue", debit: "0.00", credit: "125000.50" }
    ];

    const result = trialBalance(lines);

    expect(result.rows).toEqual([
      { accountId: "cash", debitCents: 12500050n, creditCents: 0n, balanceCents: 12500050n },
      {
        accountId: "sales_revenue",
        debitCents: 0n,
        creditCents: 12500050n,
        balanceCents: -12500050n
      }
    ]);
    expect(result.totalDebitCents).toBe(12500050n);
    expect(result.totalCreditCents).toBe(12500050n);
    expect(result.balanced).toBe(true);
  });

  it("reporta el desbalance sin ajustarlo", () => {
    const result = trialBalance([
      { accountId: "accounts_receivable", debit: "100.00", credit: "0.00" },
      { accountId: "sales_revenue", debit: "0.00", credit: "99.99" }
    ]);

    expect(result.totalDebitCents).toBe(10000n);
    expect(result.totalCreditCents).toBe(9999n);
    expect(result.balanced).toBe(false);
  });

  it("normaliza cada línea a centavos antes de sumar", () => {
    const result = trialBalance([
      { accountId: "cash", debit: "0.005", credit: "0" },
      { accountId: "cash", debit: "0.005", credit: "0" },
      { accountId: "sales_revenue", debit: "0", credit: "0.02" }
    ]);

    expect(result.rows[0]?.debitCents).toBe(2n);
    expect(result.balanced).toBe(true);
  });

  it.each(["-1.00", "NaN", "Infinity", "-Infinity", "", "abc", "1,00", "1."])(
    "rechaza el importe %s",
    (amount) => {
      expect(() =>
        trialBalance([{ accountId: "cash", debit: amount, credit: "0.00" }])
      ).toThrow("Importe inválido");
    }
  );

  it("rechaza importes nulos", () => {
    expect(() =>
      trialBalance([
        { accountId: "cash", debit: null as unknown as string, credit: "0.00" }
      ])
    ).toThrow("Importe inválido");
  });
});

describe("reconcileAuxiliaryControls", () => {
  it("reconciles at a dealer-specific cutoff with exact cent tolerance", () => {
    const input = {
      dealerId: "dealer-a",
      mappings: [
        { dealerId: "dealer-a", role: "accounts_receivable" as const, accountId: "ar" },
        { dealerId: "dealer-a", role: "accounts_payable" as const, accountId: "ap" }
      ],
      auxiliary: [
        { dealerId: "dealer-a", role: "accounts_receivable" as const, baseAmount: "100.00" },
        { dealerId: "dealer-a", role: "accounts_payable" as const, baseAmount: "50.00" },
        { dealerId: "dealer-b", role: "accounts_receivable" as const, baseAmount: "900.00" }
      ],
      control: [
        { dealerId: "dealer-a", accountId: "ar", debit: "100.00", credit: "0.00" },
        { dealerId: "dealer-a", accountId: "ap", debit: "0.00", credit: "49.99" },
        { dealerId: "dealer-b", accountId: "ar", debit: "900.00", credit: "0.00" }
      ]
    };

    const rows = reconcileAuxiliaryControls(input);

    expect(rows.find((row) => row.role === "accounts_receivable")).toMatchObject({
      auxiliaryCents: 10000n,
      controlCents: 10000n,
      differenceCents: 0n,
      balanced: true
    });
    expect(rows.find((row) => row.role === "accounts_payable")).toMatchObject({
      auxiliaryCents: 5000n,
      controlCents: 4999n,
      differenceCents: -1n,
      balanced: false
    });
    expect(rows.filter((row) => row.role !== "accounts_receivable" && row.role !== "accounts_payable").every((row) => !row.balanced)).toBe(true);
  });
});

describe("isBalanced", () => {
  it("compara la suma exacta en centavos", () => {
    expect(isBalanced(["100.00", "25.50"], ["125.50"])).toBe(true);
    expect(isBalanced(["100.00"], ["99.99"])).toBe(false);
  });

  it("rechaza importes inválidos en vez de considerarlos cero", () => {
    expect(() => isBalanced(["-1.00"], ["0.00"])).toThrow("Importe inválido");
    expect(() => isBalanced([], ["NaN"])).toThrow("Importe inválido");
  });
});

describe("detectDuplicateSources", () => {
  it("detecta la clave repetida por dealer, origen y rol de asiento", () => {
    const repeated = source({ sourceId: "sale-1", postingRole: "invoice" });

    const duplicates = detectDuplicateSources([
      repeated,
      { ...repeated },
      source({ sourceId: "sale-1", postingRole: "cost" }),
      source({ sourceId: "sale-2", postingRole: "invoice" }),
      { ...repeated, dealerId: "dealer-2" }
    ]);

    expect(duplicates).toEqual(["dealer-1:sale_order:sale-1:invoice"]);
  });

  it("no marca como duplicado el mismo origen con otro rol o dealer", () => {
    expect(
      detectDuplicateSources([
        source({ sourceId: "sale-1", postingRole: "invoice" }),
        source({ sourceId: "sale-1", postingRole: "cost" }),
        source({ sourceId: "sale-1", postingRole: "invoice", dealerId: "dealer-2" })
      ])
    ).toEqual([]);
  });

  it("devuelve una lista vacía cuando no hay entradas", () => {
    expect(detectDuplicateSources([])).toEqual([]);
  });
});

describe("missingRequiredEvents", () => {
  it("devuelve los eventos esperados que no existen, conservando su orden", () => {
    const invoiceA = source({ sourceId: "sale-1", postingRole: "invoice" });
    const costA = source({ sourceId: "sale-1", postingRole: "cost" });
    const invoiceB = source({ sourceId: "sale-2", postingRole: "invoice" });

    expect(
      missingRequiredEvents([invoiceA, costA, invoiceB], [invoiceB, invoiceA])
    ).toEqual([costA]);
  });

  it("no considera existente un evento de otro dealer o rol", () => {
    const expected = source({ sourceId: "sale-1", postingRole: "invoice" });

    expect(
      missingRequiredEvents(
        [expected],
        [source({ sourceId: "sale-1", postingRole: "invoice", dealerId: "dealer-2" })]
      )
    ).toEqual([expected]);

    expect(
      missingRequiredEvents(
        [expected],
        [source({ sourceId: "sale-1", postingRole: "cost" })]
      )
    ).toEqual([expected]);
  });

  it("no reporta faltantes cuando todos los eventos existen", () => {
    const expected = [
      source({ sourceId: "sale-1", postingRole: "invoice" }),
      source({ sourceId: "sale-1", postingRole: "cost" })
    ];

    expect(missingRequiredEvents(expected, expected)).toEqual([]);
  });
});

describe("reconcileInvoiceTotals", () => {
  it("concilia el total de la factura con neto e ITBIS contabilizados", () => {
    const rows = reconcileInvoiceTotals(
      [invoice],
      [
        postedLine({ role: "accounts_receivable", debit: "1180000.00" }),
        postedLine({ role: "sales_revenue", credit: "1000000.00" }),
        postedLine({ role: "tax_payable", credit: "180000.00" }),
        postedLine({ role: "cost_of_sales", debit: "800000.00" }),
        postedLine({ role: "inventory", credit: "800000.00" })
      ]
    );

    expect(rows).toEqual([
      {
        dealerId: "dealer-1",
        sourceType: "invoice",
        sourceId: "inv-1",
        invoiceTotalCents: 118000000n,
        postedCents: 118000000n,
        differenceCents: 0n
      }
    ]);
  });

  it("no multiplica la factura por múltiples cobros del mismo origen", () => {
    const collection = (amount: string): PostedInvoiceLine[] => [
      postedLine({ role: "bank", debit: amount }),
      postedLine({ role: "accounts_receivable", credit: amount })
    ];

    const rows = reconcileInvoiceTotals(
      [invoice],
      [
        postedLine({ role: "sales_revenue", credit: "1000000.00" }),
        postedLine({ role: "tax_payable", credit: "180000.00" }),
        ...collection("590000.00"),
        ...collection("590000.00")
      ]
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]?.postedCents).toBe(118000000n);
    expect(rows[0]?.differenceCents).toBe(0n);
  });

  it("expone diferencias positivas y negativas sin ocultarlas", () => {
    const rows = reconcileInvoiceTotals(
      [
        { ...invoice, sourceId: "inv-missing-tax", total: "1180000.00" },
        { ...invoice, sourceId: "inv-over", total: "1000000.00" }
      ],
      [
        postedLine({
          sourceId: "inv-missing-tax",
          role: "sales_revenue",
          credit: "1000000.00"
        }),
        postedLine({ sourceId: "inv-over", role: "sales_revenue", credit: "900000.00" }),
        postedLine({ sourceId: "inv-over", role: "tax_payable", credit: "180000.00" })
      ]
    );

    expect(rows.map((row) => row.differenceCents)).toEqual([18000000n, -8000000n]);
  });

  it("resta los débitos que reducen el neto y el ITBIS contabilizado", () => {
    const rows = reconcileInvoiceTotals(
      [{ ...invoice, sourceId: "inv-credit-note", total: "106200.00" }],
      [
        postedLine({ sourceId: "inv-credit-note", role: "sales_revenue", credit: "100000.00" }),
        postedLine({ sourceId: "inv-credit-note", role: "sales_revenue", debit: "10000.00" }),
        postedLine({ sourceId: "inv-credit-note", role: "tax_payable", credit: "18000.00" }),
        postedLine({ sourceId: "inv-credit-note", role: "tax_payable", debit: "1800.00" })
      ]
    );

    expect(rows[0]?.postedCents).toBe(10620000n);
    expect(rows[0]?.differenceCents).toBe(0n);
  });

  it("deja visible una diferencia de redondeo de un centavo", () => {
    const rows = reconcileInvoiceTotals(
      [{ ...invoice, sourceId: "inv-rounding", total: "100.00" }],
      [
        postedLine({ sourceId: "inv-rounding", role: "sales_revenue", credit: "66.67" }),
        postedLine({ sourceId: "inv-rounding", role: "tax_payable", credit: "33.32" })
      ]
    );

    expect(rows[0]?.differenceCents).toBe(1n);
  });

  it("separa orígenes por dealer y tipo de origen", () => {
    const rows = reconcileInvoiceTotals(
      [
        { ...invoice, sourceId: "shared", total: "500.00" },
        { ...invoice, sourceType: "sale_order", sourceId: "shared", total: "500.00" },
        { ...invoice, dealerId: "dealer-2", sourceId: "shared", total: "500.00" }
      ],
      [
        postedLine({
          dealerId: "dealer-1",
          sourceType: "invoice",
          sourceId: "shared",
          role: "sales_revenue",
          credit: "500.00"
        })
      ]
    );

    expect(rows.map((row) => row.postedCents)).toEqual([50000n, 0n, 0n]);
    expect(rows.map((row) => row.differenceCents)).toEqual([0n, 50000n, 50000n]);
  });

  it.each(["-1.00", "NaN", "Infinity", "-Infinity", "", "abc"])(
    "rechaza el total de factura %s",
    (total) => {
      expect(() => reconcileInvoiceTotals([{ ...invoice, total }], [])).toThrow(
        "Importe inválido"
      );
    }
  );

  it("rechaza un total de factura nulo", () => {
    expect(() =>
      reconcileInvoiceTotals([{ ...invoice, total: null as unknown as string }], [])
    ).toThrow("Importe inválido");
  });

  it.each(["-1.00", "NaN", "Infinity", "-Infinity"])(
    "rechaza el importe contabilizado %s",
    (amount) => {
      expect(() =>
        reconcileInvoiceTotals(
          [],
          [postedLine({ role: "sales_revenue", debit: amount })]
        )
      ).toThrow("Importe inválido");
    }
  );
});
