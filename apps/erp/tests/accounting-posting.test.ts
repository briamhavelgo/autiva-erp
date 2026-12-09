import { describe, expect, it } from "vitest";
import {
  buildPosting,
  postingKey,
  rolesForEventType,
  validatePosting,
  type PostingLine
} from "@/lib/accounting-posting";

import { EVENT_TYPE_LABELS } from "@/lib/accounting-recovery";

describe("rolesForEventType", () => {
  it("ofrece solo los roles que usa el evento; la liquidación se ofrece como caja o banco", () => {
    expect(rolesForEventType("transfer")).toEqual(["bank", "cash"]);
    expect(rolesForEventType("sale_cash")).toEqual(["cash", "bank", "sales_revenue", "tax_payable", "fees_payable"]);
    expect(rolesForEventType("commission_accrued")).toEqual(["commission_expense", "commission_payable"]);
    expect(rolesForEventType("commission_accrued")).not.toContain("sales_revenue");
  });

  it("un tipo desconocido no tiene roles", () => {
    expect(rolesForEventType("no_existe")).toEqual([]);
    expect(rolesForEventType("toString")).toEqual([]);
  });

  it("todos los eventos con etiqueta que se pueden configurar tienen al menos un rol", () => {
    const configurable = Object.keys(EVENT_TYPE_LABELS).filter((type) => !["source_reversal", "reversal", "adjustment"].includes(type));
    for (const type of configurable) expect(rolesForEventType(type).length, type).toBeGreaterThan(0);
  });
});

function line(overrides: Partial<PostingLine> & Pick<PostingLine, "role">): PostingLine {
  return {
    debit: "0.00",
    credit: "0.00",
    currency: "DOP",
    baseAmount: "0.00",
    ...overrides
  };
}

function sides(lines: PostingLine[]) {
  return lines.map(({ role, debit, credit }) => ({ role, debit, credit }));
}

describe("postingKey", () => {
  it("genera una clave estable por dealer, origen y rol de asiento", () => {
    const input = {
      dealerId: "dealer-1",
      sourceType: "sale_order",
      sourceId: "sale-1",
      role: "invoice" as const
    };

    expect(postingKey(input)).toBe("dealer-1:sale_order:sale-1:invoice");
    expect(postingKey(input)).toBe(postingKey({ ...input }));
  });

  it("separa los grupos del mismo origen por rol", () => {
    expect(postingKey({
      dealerId: "dealer-1",
      sourceType: "sale_order",
      sourceId: "sale-1",
      role: "invoice"
    })).not.toBe(postingKey({
      dealerId: "dealer-1",
      sourceType: "sale_order",
      sourceId: "sale-1",
      role: "cost"
    }));
  });

  it("rechaza componentes vacíos o con el separador de la clave", () => {
    expect(() => postingKey({
      dealerId: "",
      sourceType: "sale_order",
      sourceId: "sale-1",
      role: "invoice"
    })).toThrow();

    expect(() => postingKey({
      dealerId: "dealer-1",
      sourceType: "sale:order",
      sourceId: "sale-1",
      role: "invoice"
    })).toThrow();
  });
});

describe("buildPosting", () => {
  it("arma la venta propia a crédito con CxC, ingreso e ITBIS", () => {
    const lines = buildPosting(
      { type: "sale_credit", currency: "DOP" },
      { accounts_receivable: "1180000", sales_revenue: "1000000", tax_payable: "180000" }
    );

    expect(lines).toEqual([
      { role: "accounts_receivable", debit: "1180000.00", credit: "0.00", currency: "DOP", baseAmount: "1180000.00" },
      { role: "sales_revenue", debit: "0.00", credit: "1000000.00", currency: "DOP", baseAmount: "1000000.00" },
      { role: "tax_payable", debit: "0.00", credit: "180000.00", currency: "DOP", baseAmount: "180000.00" }
    ]);
    expect(() => validatePosting(lines)).not.toThrow();
  });

  it("omite el ITBIS cuando el importe no se suministra", () => {
    const lines = buildPosting(
      { type: "sale_credit", currency: "DOP" },
      { accounts_receivable: "1000000", sales_revenue: "1000000" }
    );

    expect(sides(lines)).toEqual([
      { role: "accounts_receivable", debit: "1000000.00", credit: "0.00" },
      { role: "sales_revenue", debit: "0.00", credit: "1000000.00" }
    ]);
  });

  it("arma la venta de contado contra banco y no contra caja", () => {
    const lines = buildPosting(
      { type: "sale_cash", currency: "DOP", settlement: "bank" },
      { bank: "1180000", sales_revenue: "1000000", tax_payable: "180000" }
    );

    expect(sides(lines)).toEqual([
      { role: "bank", debit: "1180000.00", credit: "0.00" },
      { role: "sales_revenue", debit: "0.00", credit: "1000000.00" },
      { role: "tax_payable", debit: "0.00", credit: "180000.00" }
    ]);
    expect(lines.some((item) => item.role === "cash")).toBe(false);
  });

  it("arma la venta de contado contra caja", () => {
    const lines = buildPosting(
      { type: "sale_cash", currency: "DOP", settlement: "cash" },
      { cash: "1180000", sales_revenue: "1000000", tax_payable: "180000" }
    );

    expect(sides(lines)[0]).toEqual({ role: "cash", debit: "1180000.00", credit: "0.00" });
  });

  it("exige medio de cobro explícito en eventos con caja o banco", () => {
    expect(() => buildPosting(
      { type: "sale_cash", currency: "DOP" },
      { cash: "1180000", sales_revenue: "1000000", tax_payable: "180000" }
    )).toThrow();
  });

  it("arma el costo de venta contra inventario", () => {
    const lines = buildPosting(
      { type: "cost_of_sale", currency: "DOP" },
      { cost_of_sales: "800000", inventory: "800000" }
    );

    expect(sides(lines)).toEqual([
      { role: "cost_of_sales", debit: "800000.00", credit: "0.00" },
      { role: "inventory", debit: "0.00", credit: "800000.00" }
    ]);
  });

  it("arma la compra a crédito con inventario, ITBIS acreditable y CxP", () => {
    const lines = buildPosting(
      { type: "purchase_credit", currency: "DOP" },
      { inventory: "700000", tax_receivable: "126000", accounts_payable: "826000" }
    );

    expect(sides(lines)).toEqual([
      { role: "inventory", debit: "700000.00", credit: "0.00" },
      { role: "tax_receivable", debit: "126000.00", credit: "0.00" },
      { role: "accounts_payable", debit: "0.00", credit: "826000.00" }
    ]);
  });

  it("arma el pago a proveedor separando la retención", () => {
    const lines = buildPosting(
      { type: "supplier_payment_withholding", currency: "DOP", settlement: "bank" },
      { accounts_payable: "826000", bank: "776000", withholding_payable: "50000" }
    );

    expect(sides(lines)).toEqual([
      { role: "accounts_payable", debit: "826000.00", credit: "0.00" },
      { role: "bank", debit: "0.00", credit: "776000.00" },
      { role: "withholding_payable", debit: "0.00", credit: "50000.00" }
    ]);
  });

  it("arma el cobro de cliente sin reconocer ingreso", () => {
    const lines = buildPosting(
      { type: "customer_collection", currency: "DOP", settlement: "bank" },
      { bank: "500000", accounts_receivable: "500000" }
    );

    expect(sides(lines)).toEqual([
      { role: "bank", debit: "500000.00", credit: "0.00" },
      { role: "accounts_receivable", debit: "0.00", credit: "500000.00" }
    ]);
    expect(lines.some((item) => item.role === "sales_revenue")).toBe(false);
  });

  it("registra la consignación como pasivo al propietario y comisión, sin ingreso propio", () => {
    const lines = buildPosting(
      { type: "consignment_sale", currency: "DOP" },
      { accounts_receivable: "1000000", consignment_payable: "950000", commission_income: "50000" }
    );

    expect(sides(lines)).toEqual([
      { role: "accounts_receivable", debit: "1000000.00", credit: "0.00" },
      { role: "consignment_payable", debit: "0.00", credit: "950000.00" },
      { role: "commission_income", debit: "0.00", credit: "50000.00" }
    ]);
    expect(lines.some((item) => item.role === "sales_revenue")).toBe(false);
  });

  it("devenga y paga la comisión del vendedor con roles distintos", () => {
    const accrued = buildPosting(
      { type: "commission_accrued", currency: "DOP" },
      { commission_expense: "30000", commission_payable: "30000" }
    );
    const paid = buildPosting(
      { type: "commission_paid", currency: "DOP", settlement: "bank" },
      { commission_payable: "30000", bank: "30000" }
    );

    expect(sides(accrued)).toEqual([
      { role: "commission_expense", debit: "30000.00", credit: "0.00" },
      { role: "commission_payable", debit: "0.00", credit: "30000.00" }
    ]);
    expect(sides(paid)).toEqual([
      { role: "commission_payable", debit: "30000.00", credit: "0.00" },
      { role: "bank", debit: "0.00", credit: "30000.00" }
    ]);
  });

  it("entrega un anticipo a un proveedor y luego lo aplica a su cuenta por pagar", () => {
    const delivered = buildPosting(
      { type: "supplier_advance", currency: "DOP", settlement: "bank" },
      { supplier_advance: "600", bank: "600" }
    );
    const applied = buildPosting(
      { type: "supplier_advance_application", currency: "DOP" },
      { accounts_payable: "400", supplier_advance: "400" }
    );

    expect(sides(delivered)).toEqual([
      { role: "supplier_advance", debit: "600.00", credit: "0.00" },
      { role: "bank", debit: "0.00", credit: "600.00" }
    ]);
    expect(sides(applied)).toEqual([
      { role: "accounts_payable", debit: "400.00", credit: "0.00" },
      { role: "supplier_advance", debit: "0.00", credit: "400.00" }
    ]);
  });

  it("revierte la compra con una nota de crédito de proveedor, ITBIS incluido", () => {
    const lines = buildPosting(
      { type: "supplier_credit_note", currency: "DOP" },
      { accounts_payable: "236", inventory: "200", tax_receivable: "36" }
    );

    expect(sides(lines)).toEqual([
      { role: "accounts_payable", debit: "236.00", credit: "0.00" },
      { role: "inventory", debit: "0.00", credit: "200.00" },
      { role: "tax_receivable", debit: "0.00", credit: "36.00" }
    ]);
  });

  it("separa el interés del ingreso por venta", () => {
    const lines = buildPosting(
      { type: "interest_income", currency: "DOP" },
      { accounts_receivable: "15000", interest_income: "15000" }
    );

    expect(sides(lines)).toEqual([
      { role: "accounts_receivable", debit: "15000.00", credit: "0.00" },
      { role: "interest_income", debit: "0.00", credit: "15000.00" }
    ]);
    expect(lines.some((item) => item.role === "sales_revenue")).toBe(false);
  });

  it("mueve efectivo entre caja y banco sin ingreso ni gasto", () => {
    const lines = buildPosting(
      { type: "transfer", currency: "DOP" },
      { bank: "200000", cash: "200000" }
    );

    expect(sides(lines)).toEqual([
      { role: "bank", debit: "200000.00", credit: "0.00" },
      { role: "cash", debit: "0.00", credit: "200000.00" }
    ]);
    expect(lines.some((item) => item.role === "sales_revenue")).toBe(false);
    expect(lines.some((item) => item.role === "commission_expense")).toBe(false);
  });

  it("compensa la venta con una nota de crédito", () => {
    const lines = buildPosting(
      { type: "credit_note", currency: "DOP" },
      { sales_revenue: "100000", tax_payable: "18000", accounts_receivable: "118000" }
    );

    expect(sides(lines)).toEqual([
      { role: "sales_revenue", debit: "100000.00", credit: "0.00" },
      { role: "tax_payable", debit: "18000.00", credit: "0.00" },
      { role: "accounts_receivable", debit: "0.00", credit: "118000.00" }
    ]);
  });

  it("invierte los lados del asiento original al reversar", () => {
    const lines = buildPosting(
      { type: "reversal", originalType: "sale_credit", currency: "DOP" },
      { accounts_receivable: "1180000", sales_revenue: "1000000", tax_payable: "180000" }
    );

    expect(sides(lines)).toEqual([
      { role: "accounts_receivable", debit: "0.00", credit: "1180000.00" },
      { role: "sales_revenue", debit: "1000000.00", credit: "0.00" },
      { role: "tax_payable", debit: "180000.00", credit: "0.00" }
    ]);
  });

  it("arma un ajuste con los roles elegidos y sus lados", () => {
    const lines = buildPosting(
      {
        type: "adjustment",
        currency: "DOP",
        debitRole: "commission_expense",
        creditRole: "commission_payable"
      },
      { commission_expense: "1000", commission_payable: "1000" }
    );

    expect(sides(lines)).toEqual([
      { role: "commission_expense", debit: "1000.00", credit: "0.00" },
      { role: "commission_payable", debit: "0.00", credit: "1000.00" }
    ]);
  });

  it("rechaza un ajuste con el mismo rol en ambos lados", () => {
    expect(() => buildPosting(
      { type: "adjustment", currency: "DOP", debitRole: "cash", creditRole: "cash" },
      { cash: "1000" }
    )).toThrow();
  });

  it("rechaza un evento sin el importe de un rol requerido", () => {
    expect(() => buildPosting(
      { type: "sale_credit", currency: "DOP" },
      { sales_revenue: "1000" }
    )).toThrow();
  });

  it("normaliza los importes a centavos sin punto flotante", () => {
    const lines = buildPosting(
      { type: "cost_of_sale", currency: "DOP" },
      { cost_of_sales: "1.005", inventory: "1.005" }
    );

    expect(sides(lines)).toEqual([
      { role: "cost_of_sales", debit: "1.01", credit: "0.00" },
      { role: "inventory", debit: "0.00", credit: "1.01" }
    ]);
  });
});

describe("validatePosting", () => {
  it("acepta un asiento balanceado", () => {
    expect(() => validatePosting([
      line({ role: "cash", debit: "100.00", baseAmount: "100.00" }),
      line({ role: "sales_revenue", credit: "100.00", baseAmount: "100.00" })
    ])).not.toThrow();
  });

  it("rechaza un asiento vacío", () => {
    expect(() => validatePosting([])).toThrow();
  });

  it("rechaza un asiento desbalanceado", () => {
    expect(() => validatePosting([
      line({ role: "cash", debit: "100.00", baseAmount: "100.00" }),
      line({ role: "sales_revenue", credit: "99.99", baseAmount: "99.99" })
    ])).toThrow();
  });

  it("rechaza líneas sin un único lado positivo", () => {
    expect(() => validatePosting([
      line({ role: "cash" })
    ])).toThrow();

    expect(() => validatePosting([
      line({ role: "cash", debit: "1.00", credit: "1.00", baseAmount: "1.00" })
    ])).toThrow();
  });

  it.each(["-1.00", "NaN", "Infinity"])("rechaza el importe %s", (amount) => {
    expect(() => validatePosting([
      line({ role: "cash", debit: amount, baseAmount: "1.00" }),
      line({ role: "sales_revenue", credit: "1.00", baseAmount: "1.00" })
    ])).toThrow();
  });

  it("rechaza un importe base en cero o desbalanceado", () => {
    expect(() => validatePosting([
      line({ role: "cash", debit: "100.00", baseAmount: "0.00" }),
      line({ role: "sales_revenue", credit: "100.00", baseAmount: "100.00" })
    ])).toThrow();

    expect(() => validatePosting([
      line({ role: "cash", debit: "100.00", baseAmount: "100.00" }),
      line({ role: "sales_revenue", credit: "100.00", baseAmount: "101.00" })
    ])).toThrow();
  });

  it("rechaza roles duplicados", () => {
    expect(() => validatePosting([
      line({ role: "cash", debit: "100.00", baseAmount: "100.00" }),
      line({ role: "cash", credit: "100.00", baseAmount: "100.00" })
    ])).toThrow();
  });

  it("separa fees_payable en venta a crédito, venta de contado y consignación", () => {
    const creditLines = buildPosting(
      { type: "sale_credit", currency: "DOP" },
      { accounts_receivable: "1205000", sales_revenue: "1000000", tax_payable: "180000", fees_payable: "25000" }
    );
    expect(sides(creditLines)).toEqual([
      { role: "accounts_receivable", debit: "1205000.00", credit: "0.00" },
      { role: "sales_revenue", debit: "0.00", credit: "1000000.00" },
      { role: "tax_payable", debit: "0.00", credit: "180000.00" },
      { role: "fees_payable", debit: "0.00", credit: "25000.00" }
    ]);
    expect(() => validatePosting(creditLines)).not.toThrow();

    const consignmentLines = buildPosting(
      { type: "consignment_sale", currency: "DOP" },
      { accounts_receivable: "1025000", consignment_payable: "950000", commission_income: "50000", fees_payable: "25000" }
    );
    expect(sides(consignmentLines)).toEqual([
      { role: "accounts_receivable", debit: "1025000.00", credit: "0.00" },
      { role: "consignment_payable", debit: "0.00", credit: "950000.00" },
      { role: "commission_income", debit: "0.00", credit: "50000.00" },
      { role: "fees_payable", debit: "0.00", credit: "25000.00" }
    ]);
    expect(() => validatePosting(consignmentLines)).not.toThrow();
  });
});
