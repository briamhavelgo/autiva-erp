import { describe, expect, it } from "vitest";
import {
  buildBalanceSheet,
  buildIncomeStatement,
  parseAccountingStructure,
  toAccountingStatementsCsv,
  toTrialBalanceCsv,
  type AccountingAccountMeta
} from "@/lib/accounting-reports";

const accounts: AccountingAccountMeta[] = [
  { id: "cash", code: "1100", name: "Caja", type: "asset" },
  { id: "ar", code: "1200", name: "CxC", type: "asset" },
  { id: "ap", code: "2100", name: "CxP", type: "liability" },
  { id: "equity", code: "3100", name: "Capital", type: "equity" },
  { id: "income", code: "4100", name: "Ingresos", type: "income" },
  { id: "expense", code: "5100", name: "Costo", type: "expense" }
];

describe("accounting reports", () => {
  it("calcula resultados y el resultado incorporado al patrimonio", () => {
    const income = buildIncomeStatement(accounts, [
      { accountId: "income", debit: "0", credit: "1000" },
      { accountId: "expense", debit: "800", credit: "0" }
    ]);
    expect(income.incomeTotal).toBe(1000);
    expect(income.expenseTotal).toBe(800);
    expect(income.netIncome).toBe(200);

    const balance = buildBalanceSheet(accounts, [
      { accountId: "cash", debit: "1200", credit: "0" },
      { accountId: "ar", debit: "800", credit: "0" },
      { accountId: "ap", debit: "0", credit: "300" },
      { accountId: "equity", debit: "0", credit: "1500" },
      { accountId: "income", debit: "0", credit: "1000" },
      { accountId: "expense", debit: "800", credit: "0" }
    ]);
    expect(balance.assets).toBe(2000);
    expect(balance.liabilities).toBe(300);
    expect(balance.equity).toBe(1700);
    expect(balance.netIncome).toBe(200);
    expect(balance.balanced).toBe(true);
  });

  it("construye estructuras simple y detallada con utilidad neta idéntica", () => {
    const structuredAccounts: AccountingAccountMeta[] = [
      { id: "sales", code: "4101", name: "Ventas", type: "income" },
      { id: "otherIncome", code: "4901", name: "Otros ingresos", type: "income" },
      { id: "cogs", code: "5101", name: "Costo de ventas", type: "expense" },
      { id: "operating", code: "5201", name: "Gasto operativo", type: "expense" }
    ];
    const lines = [
      { accountId: "sales", debit: "0", credit: "1000" },
      { accountId: "otherIncome", debit: "0", credit: "100" },
      { accountId: "cogs", debit: "600", credit: "0" },
      { accountId: "operating", debit: "200", credit: "0" }
    ];
    const simple = buildIncomeStatement(structuredAccounts, lines, { structure: "simple" });
    const detailed = buildIncomeStatement(structuredAccounts, lines, { structure: "detailed" });

    expect(simple.structure).toBe("simple");
    expect(simple.rows.map((row) => row.label)).toEqual(["Ingresos totales", "Gastos totales", "Utilidad neta"]);
    expect(detailed.rows.map((row) => row.label)).toEqual([
      "Ventas netas", "Costo de ventas", "Utilidad bruta", "Gastos operativos",
      "Utilidad operativa", "Otros ingresos/egresos", "Utilidad neta"
    ]);
    expect(detailed.rows.map((row) => row.amount)).toEqual([1000, 600, 400, 200, 200, 100, 300]);
    expect(simple.netIncome).toBe(detailed.netIncome);
    expect(parseAccountingStructure("invalid")).toBe("detailed");
    expect(parseAccountingStructure(undefined)).toBe("detailed");
  });

  it("mantiene ventas netas 41* separadas de otros ingresos y la clasificación COGS existente", () => {
    const reportAccounts: AccountingAccountMeta[] = [
      { id: "sales", code: "4100", name: "Ventas", type: "income" },
      { id: "other-income", code: "4900", name: "Otros ingresos", type: "income" },
      { id: "cogs", code: "600", name: "Costo por grupo", type: "expense", group_key: "cost" },
      { id: "unclassified-51", code: "5101", name: "Costo sin grupo", type: "expense" },
      { id: "expense-51", code: "5102", name: "Costo grupo gasto", type: "expense", group_key: "expense" },
      { id: "operating", code: "5200", name: "Gasto operativo", type: "expense", group_key: "expense" }
    ];
    const income = buildIncomeStatement(reportAccounts, [
      { accountId: "sales", debit: "0", credit: "1000" },
      { accountId: "other-income", debit: "0", credit: "100" },
      { accountId: "cogs", debit: "600", credit: "0" },
      { accountId: "unclassified-51", debit: "50", credit: "0" },
      { accountId: "expense-51", debit: "40", credit: "0" },
      { accountId: "operating", debit: "200", credit: "0" }
    ], { structure: "detailed" });

    expect(income.rows.map(({ label, amount }) => [label, amount])).toContainEqual(["Ventas netas", 1000]);
    expect(income.rows.map(({ label, amount }) => [label, amount])).toContainEqual(["Costo de ventas", 690]);
    expect(income.rows.map(({ label, amount }) => [label, amount])).toContainEqual(["Gastos operativos", 200]);
  });

  it("explica si cada cuenta entra a Costo de ventas por grupo explícito o por prefijo 51*", () => {
    const reportAccounts: AccountingAccountMeta[] = [
      { id: "explicit-cost", code: "6100", name: "Costo explícito", type: "expense", group_key: "cost" },
      { id: "fallback-cost", code: "5101", name: "Costo por código", type: "expense", group_key: "expense" },
      { id: "operating", code: "5200", name: "Gasto operativo", type: "expense", group_key: "expense" }
    ];
    const income = buildIncomeStatement(reportAccounts, [
      { accountId: "explicit-cost", debit: "600", credit: "0" },
      { accountId: "fallback-cost", debit: "50", credit: "0" },
      { accountId: "operating", debit: "200", credit: "0" }
    ]);
    const classifications = Object.fromEntries(income.expenses.map(({ account, classification }) => [
      account.id,
      classification
    ]));

    expect(classifications).toEqual({
      "explicit-cost": {
        label: "Costo de ventas · por grupo contable",
        explanation: "La cuenta está asignada explícitamente a Costo de ventas (group_key=cost)."
      },
      "fallback-cost": {
        label: "Costo de ventas · por código 51*",
        explanation: "Entra por la regla de prefijo 51*; no está asignada explícitamente al grupo Costo de ventas."
      },
      operating: {
        label: "Gasto operativo",
        explanation: "No cumple la regla vigente de Costo de ventas."
      }
    });
    expect(income.rows.find(({ label }) => label === "Costo de ventas")?.amount).toBe(650);
    expect(income.rows.find(({ label }) => label === "Gastos operativos")?.amount).toBe(200);
  });

  it("exporta el balance de comprobación con cuentas y saldos", () => {
    const csv = toTrialBalanceCsv(
      [{ accountId: "cash", debit: 1200, credit: 0, balance: 1200 }],
      accounts
    );
    expect(csv.split("\r\n")[0]).toBe('"Código","Cuenta","Débito","Crédito","Saldo"');
    expect(csv).toContain('"1100","Caja","1200","0","1200"');
  });

  it("no oculta diferencias ni redondea centavos", () => {
    const balance = buildBalanceSheet(accounts, [
      { accountId: "cash", debit: "100.10", credit: "0" },
      { accountId: "equity", debit: "0", credit: "100.00" }
    ]);
    expect(balance.assets).toBe(100.1);
    expect(balance.equity).toBe(100);
    expect(balance.balanced).toBe(false);
  });

  it("exports all three statements together and neutralizes spreadsheet formulas in text fields", () => {
    const hostileAccounts = accounts.map((account) => account.id === "cash"
      ? { ...account, name: '=HYPERLINK("https://bad.example")' }
      : account);
    const lines = [
      { accountId: "cash", debit: "100.00", credit: "0.00" },
      { accountId: "equity", debit: "0.00", credit: "100.00" },
      { accountId: "income", debit: "0.00", credit: "10.00" },
      { accountId: "expense", debit: "5.00", credit: "0.00" }
    ];
    const income = buildIncomeStatement(hostileAccounts, lines);
    const balance = buildBalanceSheet(hostileAccounts, lines);
    const csv = toAccountingStatementsCsv({
      accounts: hostileAccounts,
      trial: {
        rows: [{ accountId: "cash", debitCents: 10000n, creditCents: 0n, balanceCents: 10000n }],
        totalDebitCents: 10000n,
        totalCreditCents: 10000n,
        balanced: true
      },
      income,
      balance
    }, "USD");

    expect(csv).toContain('"Estado de resultados (USD)"');
    expect(csv).toContain('"Situación financiera (USD)"');
    expect(csv).toContain('"Balance de comprobación (USD)"');
    expect(csv).toContain(`"'=HYPERLINK(""https://bad.example"")"`);
  });

  it("exports only the requested statement and defaults invalid or missing selections to all", () => {
    const report = {
      accounts,
      trial: {
        rows: [],
        totalDebitCents: 0n,
        totalCreditCents: 0n,
        balanced: true
      },
      income: buildIncomeStatement(accounts, []),
      balance: buildBalanceSheet(accounts, [])
    };

    const incomeCsv = toAccountingStatementsCsv(report, "DOP", {
      statement: "income",
      from: "2026-01-01",
      to: "2026-01-31"
    });
    expect(incomeCsv).toContain("Estado de resultados");
    expect(incomeCsv).toContain("2026-01-01");
    expect(incomeCsv).not.toContain("Situación financiera");
    expect(incomeCsv).not.toContain("Balance de comprobación");
    expect(toAccountingStatementsCsv(report, "DOP", { statement: "invalid" })).toContain("Situación financiera");
    expect(toAccountingStatementsCsv(report)).toContain("Balance de comprobación");
  });

  it("builds empty cash-flow totals without throwing", async () => {
    const { buildAccountingCashFlowStatement } = await import("@/lib/accounting-reports");
    expect(buildAccountingCashFlowStatement([], [], new Set())).toEqual({
      rows: [],
      totalInflows: 0,
      totalOutflows: 0,
      netCashFlow: 0
    });
  });

  it("exports the provided cash-flow statement with its period", () => {
    const report = {
      accounts,
      trial: {
        rows: [],
        totalDebitCents: 0n,
        totalCreditCents: 0n,
        balanced: true
      },
      income: buildIncomeStatement(accounts, []),
      balance: buildBalanceSheet(accounts, [])
    };
    const csv = toAccountingStatementsCsv(report, "DOP", {
      statement: "cash_flow",
      from: "2026-01-01",
      to: "2026-01-31",
      cashFlow: {
        rows: [{ category: "Operación", inflows: 100, outflows: 40, net: 60 }],
        totalInflows: 100,
        totalOutflows: 40,
        netCashFlow: 60
      }
    });

    expect(csv).toContain('"Flujo de efectivo (DOP)"');
    expect(csv).toContain('"Período: 2026-01-01 – 2026-01-31"');
    expect(csv).toContain('"Operación","100","40","60"');
    expect(csv).not.toContain("Estado de resultados");
  });

  it("mantiene balanceados los estados en operación propia y consignación C-14 sin inflar ingresos", () => {
    const extendedAccounts: AccountingAccountMeta[] = [
      ...accounts,
      { id: "inventory", code: "1400", name: "Inventario propio", type: "asset" },
      { id: "commission", code: "4200", name: "Ingresos por comisión", type: "income" },
      { id: "owner_payable", code: "2200", name: "Por pagar propietario consignación", type: "liability" }
    ];
    // Unidad propia (venta 1,200,000; costo 900,000) + consignación C-14 (cobro 1,000,000; comisión 50,000; propietario 950,000)
    const lines = [
      { accountId: "cash", debit: "2200000.00", credit: "0.00" },
      { accountId: "income", debit: "0.00", credit: "1200000.00" },
      { accountId: "expense", debit: "900000.00", credit: "0.00" },
      { accountId: "inventory", debit: "0.00", credit: "900000.00" },
      { accountId: "commission", debit: "0.00", credit: "50000.00" },
      { accountId: "owner_payable", debit: "0.00", credit: "950000.00" }
    ];
    const income = buildIncomeStatement(extendedAccounts, lines);
    const balance = buildBalanceSheet(extendedAccounts, lines);

    expect(income.incomeTotal).toBe(1250000);
    expect(income.expenseTotal).toBe(900000);
    expect(income.netIncome).toBe(350000);
    expect(balance.liabilities).toBe(950000);
    expect(balance.balanced).toBe(true);
  });

  it("separa corriente/no corriente, excluye cuentas de orden del total de activos y clasifica flujo NIC 7", () => {
    const classifiedAccounts: AccountingAccountMeta[] = [
      { id: "cash", code: "1101", name: "Banco", type: "asset", group_key: "asset", is_current: true, cash_flow_category: "cash" },
      { id: "fixed", code: "1501", name: "Mobiliario", type: "asset", group_key: "asset", is_current: false, cash_flow_category: "investing" },
      { id: "order", code: "8101", name: "Garantías", type: "asset", group_key: "order", is_current: null, cash_flow_category: "none" },
      { id: "ap", code: "2101", name: "CxP", type: "liability", group_key: "liability", is_current: true, cash_flow_category: "operating" },
      { id: "loan", code: "2501", name: "Préstamo LP", type: "liability", group_key: "liability", is_current: false, cash_flow_category: "financing" },
      { id: "sales", code: "4101", name: "Ventas", type: "income", group_key: "income", is_current: null, cash_flow_category: "operating" },
      { id: "cost", code: "6101", name: "Costo directo", type: "expense", group_key: "cost", is_current: null, cash_flow_category: "operating" }
    ];
    const balance = buildBalanceSheet(classifiedAccounts, [
      { accountId: "cash", debit: "1000", credit: "0" },
      { accountId: "fixed", debit: "500", credit: "0" },
      { accountId: "order", debit: "300", credit: "0" },
      { accountId: "ap", debit: "0", credit: "400" },
      { accountId: "loan", debit: "0", credit: "600" },
      { accountId: "sales", debit: "0", credit: "900" },
      { accountId: "cost", debit: "400", credit: "0" }
    ]);
    expect(balance.currentAssetsTotal).toBe(1000);
    expect(balance.nonCurrentAssetsTotal).toBe(500);
    expect(balance.assets).toBe(1500);
    expect(balance.orderTotal).toBe(300);
    expect(balance.orderRows).toHaveLength(1);
    expect(balance.currentLiabilitiesTotal).toBe(400);
    expect(balance.nonCurrentLiabilitiesTotal).toBe(600);
    expect(balance.balanced).toBe(true);

    const income = buildIncomeStatement(classifiedAccounts, [
      { accountId: "sales", debit: "0", credit: "900" },
      { accountId: "cost", debit: "400", credit: "0" }
    ], { structure: "detailed" });
    expect(income.rows.find((row) => row.label === "Costo de ventas")?.amount).toBe(400);
  });

  it("calcula variación de capital y comparación entre dos períodos", async () => {
    const { buildEquityChangesStatement, compareMetric } = await import("@/lib/accounting-reports");
    const eq = buildEquityChangesStatement(
      accounts,
      [
        { accountId: "income", debit: "0", credit: "500" },
        { accountId: "expense", debit: "200", credit: "0" },
        { accountId: "equity", debit: "0", credit: "100" }
      ],
      [
        { accountId: "equity", debit: "0", credit: "1000" }
      ]
    );
    expect(eq.openingEquity).toBe(1000);
    expect(eq.netIncome).toBe(300);
    expect(eq.directTotal).toBe(100);
    expect(eq.closingEquity).toBe(1400);

    expect(compareMetric(150, 100)).toEqual({ current: 150, previous: 100, delta: 50, deltaPct: 50 });
    expect(compareMetric(150, 0)).toEqual({ current: 150, previous: 0, delta: 150, deltaPct: null });
  });
});
