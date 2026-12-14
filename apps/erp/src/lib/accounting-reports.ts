import { csvRows } from "@/lib/csv";
import { buildCashFlowStatement, type CashFlowMovement, type CashFlowStatement } from "@/lib/bank-reconciliation";

export type AccountingAccountType = "asset" | "liability" | "equity" | "income" | "expense";
export type AccountingStatement = "all" | "trial_balance" | "income" | "balance" | "cash_flow" | "equity_changes";
export type AccountingReportStructure = "simple" | "detailed";

export const ACCOUNTING_STATEMENTS: AccountingStatement[] = [
  "all",
  "trial_balance",
  "income",
  "balance",
  "cash_flow",
  "equity_changes"
];

export interface ComparativeMetric {
  current: number;
  previous: number;
  delta: number;
  deltaPct: number | null;
}

export function compareMetric(current: number, previous: number): ComparativeMetric {
  const delta = Math.round((current - previous) * 100) / 100;
  const deltaPct = previous === 0
    ? null
    : Math.round(((current - previous) / Math.abs(previous)) * 10000) / 100;
  return { current, previous, delta, deltaPct };
}

export interface EquityChangesStatement {
  openingEquity: number;
  netIncome: number;
  directMovements: BalanceSheetRow[];
  directTotal: number;
  closingEquity: number;
}

export function parseAccountingStatement(value: string | null | undefined): AccountingStatement {
  return ACCOUNTING_STATEMENTS.includes(value as AccountingStatement)
    ? value as AccountingStatement
    : "all";
}

export function parseAccountingStructure(value: string | null | undefined): AccountingReportStructure {
  return value === "simple" || value === "detailed" ? value : "detailed";
}

const NIC7_CASH_FLOW_LABELS: Record<string, string> = {
  operating: "Actividades de operación",
  investing: "Actividades de inversión",
  financing: "Actividades de financiamiento"
};

export function buildAccountingCashFlowStatement(
  lines: Array<{
    entry_id: string;
    account_id: string;
    debit: number;
    credit: number;
    base_debit?: number;
    base_credit?: number;
  }>,
  entries: Array<{ id: string; source_type: string | null }>,
  cashAccountIds: Set<string>,
  accounts: AccountingAccountMeta[] = []
): CashFlowStatement {
  const sourceTypes = new Map(entries.map((entry) => [entry.id, entry.source_type]));
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const entryCounterparts = new Map<string, Set<string>>();
  for (const line of lines) {
    if (cashAccountIds.has(line.account_id)) continue;
    const category = accountById.get(line.account_id)?.cash_flow_category;
    if (!category || category === "none" || category === "cash") continue;
    const set = entryCounterparts.get(line.entry_id) ?? new Set<string>();
    set.add(category);
    entryCounterparts.set(line.entry_id, set);
  }
  const movements: CashFlowMovement[] = [];
  const transfers = new Map<string, { debitCents: number; creditCents: number }>();
  for (const line of lines) {
    if (!cashAccountIds.has(line.account_id)) continue;
    const debitCents = Math.round((line.base_debit ?? line.debit) * 100);
    const creditCents = Math.round((line.base_credit ?? line.credit) * 100);
    const sourceType = sourceTypes.get(line.entry_id) ?? null;
    const isInternalTransfer = sourceType === "transaction_transfer"
      || sourceType === "petty_cash_replenishment"
      || sourceType === "petty_cash_replenishment:reversal";
    if (!isInternalTransfer) {
      const cats = entryCounterparts.get(line.entry_id);
      const nic7Category = cats && cats.size === 1 ? NIC7_CASH_FLOW_LABELS[[...cats][0]!] : undefined;
      movements.push({ sourceType: nic7Category ?? sourceType, debitCents, creditCents });
      continue;
    }
    const transfer = transfers.get(line.entry_id) ?? { debitCents: 0, creditCents: 0 };
    transfer.debitCents += debitCents;
    transfer.creditCents += creditCents;
    transfers.set(line.entry_id, transfer);
  }
  for (const transfer of transfers.values()) {
    const internalCents = Math.min(transfer.debitCents, transfer.creditCents);
    movements.push({
      sourceType: "transaction_transfer",
      debitCents: transfer.debitCents - internalCents,
      creditCents: transfer.creditCents - internalCents
    });
  }
  return buildCashFlowStatement(
    movements
  );
}

export interface AccountingAccountMeta {
  id: string;
  code: string;
  name: string;
  type: AccountingAccountType;
  group_key?: string | null;
  is_current?: boolean | null;
  cash_flow_category?: string | null;
}

export interface AccountingReportLine {
  accountId: string;
  debit: string | number;
  credit: string | number;
}

export interface IncomeStatementRow {
  account: AccountingAccountMeta;
  amount: number;
  classification?: {
    label: string;
    explanation: string;
  };
}

export interface IncomeStatement {
  structure: AccountingReportStructure;
  rows: Array<{ label: string; amount: number }>;
  income: IncomeStatementRow[];
  expenses: IncomeStatementRow[];
  incomeTotal: number;
  expenseTotal: number;
  netIncome: number;
}

export interface BalanceSheetRow {
  account: AccountingAccountMeta;
  balance: number;
}

export interface BalanceSheet {
  assetRows: BalanceSheetRow[];
  currentAssets?: BalanceSheetRow[];
  nonCurrentAssets?: BalanceSheetRow[];
  liabilityRows: BalanceSheetRow[];
  currentLiabilities?: BalanceSheetRow[];
  nonCurrentLiabilities?: BalanceSheetRow[];
  equityRows: BalanceSheetRow[];
  orderRows?: BalanceSheetRow[];
  assets: number;
  currentAssetsTotal?: number;
  nonCurrentAssetsTotal?: number;
  liabilities: number;
  currentLiabilitiesTotal?: number;
  nonCurrentLiabilitiesTotal?: number;
  equity: number;
  netIncome: number;
  orderTotal?: number;
  balanced: boolean;
}

function cents(value: string | number, label: string): bigint {
  const raw = String(value).trim();
  if (!/^\d+(?:\.\d+)?$/.test(raw)) throw new Error(`Importe inválido en ${label}`);
  const [whole = "0", fraction = ""] = raw.split(".");
  let result = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));
  if (fraction.length > 2 && fraction.charAt(2) >= "5") result += 1n;
  return result;
}

function amount(centsValue: bigint): number {
  return Number(centsValue) / 100;
}

function expenseClassification(account: AccountingAccountMeta): {
  isCostOfSales: boolean;
  classification: NonNullable<IncomeStatementRow["classification"]>;
} {
  if (account.group_key === "cost") {
    return {
      isCostOfSales: true,
      classification: {
        label: "Costo de ventas · por grupo contable",
        explanation: "La cuenta está asignada explícitamente a Costo de ventas (group_key=cost)."
      }
    };
  }
  if ((!account.group_key || account.group_key === "expense") && account.code.startsWith("51")) {
    return {
      isCostOfSales: true,
      classification: {
        label: "Costo de ventas · por código 51*",
        explanation: "Entra por la regla de prefijo 51*; no está asignada explícitamente al grupo Costo de ventas."
      }
    };
  }
  return {
    isCostOfSales: false,
    classification: {
      label: "Gasto operativo",
      explanation: "No cumple la regla vigente de Costo de ventas."
    }
  };
}

function balances(accounts: AccountingAccountMeta[], lines: AccountingReportLine[]) {
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const result = new Map<string, bigint>();
  for (const line of lines) {
    if (!byId.has(line.accountId)) throw new Error(`Cuenta desconocida: ${line.accountId}`);
    const net = cents(line.debit, `${line.accountId}.debit`) - cents(line.credit, `${line.accountId}.credit`);
    result.set(line.accountId, (result.get(line.accountId) ?? 0n) + net);
  }
  return { byId, result };
}

export function buildIncomeStatement(
  accounts: AccountingAccountMeta[],
  lines: AccountingReportLine[],
  options: { structure?: string | null } = {}
): IncomeStatement {
  const { byId, result } = balances(accounts, lines);
  const income: IncomeStatementRow[] = [];
  const expenses: IncomeStatementRow[] = [];
  let incomeTotal = 0n;
  let expenseTotal = 0n;
  let costOfSales = 0n;
  let otherIncome = 0n;

  for (const [accountId, net] of result) {
    const account = byId.get(accountId)!;
    if (account.type === "income") {
      const value = -net;
      if (value !== 0n) {
        income.push({ account, amount: amount(value) });
        incomeTotal += value;
        // shortcut: clasificación por convención de códigos (41x ventas, 49x otros ingresos), cambiar cuando el contador apruebe grupos propios
        if (!account.code.startsWith("41")) otherIncome += value;
      }
    } else if (account.type === "expense") {
      const value = net;
      if (value !== 0n) {
        const { isCostOfSales, classification } = expenseClassification(account);
        expenses.push({ account, amount: amount(value), classification });
        expenseTotal += value;
        if (isCostOfSales) costOfSales += value;
      }
    }
  }

  income.sort((a, b) => a.account.code.localeCompare(b.account.code));
  expenses.sort((a, b) => a.account.code.localeCompare(b.account.code));
  const structure = parseAccountingStructure(options.structure);
  const netIncome = incomeTotal - expenseTotal;
  const salesTotal = incomeTotal - otherIncome;
  const otherIncomeAndExpenses = otherIncome;
  const rows = structure === "simple"
    ? [
        { label: "Ingresos totales", amount: amount(incomeTotal) },
        { label: "Gastos totales", amount: amount(expenseTotal) },
        { label: "Utilidad neta", amount: amount(netIncome) }
      ]
    : [
        { label: "Ventas netas", amount: amount(salesTotal) },
        { label: "Costo de ventas", amount: amount(costOfSales) },
        { label: "Utilidad bruta", amount: amount(salesTotal - costOfSales) },
        { label: "Gastos operativos", amount: amount(expenseTotal - costOfSales) },
        { label: "Utilidad operativa", amount: amount(salesTotal - expenseTotal) },
        { label: "Otros ingresos/egresos", amount: amount(otherIncomeAndExpenses) },
        { label: "Utilidad neta", amount: amount(netIncome) }
      ];
  return {
    structure,
    rows,
    income,
    expenses,
    incomeTotal: amount(incomeTotal),
    expenseTotal: amount(expenseTotal),
    netIncome: amount(netIncome)
  };
}

export interface TrialBalanceCsvRow {
  accountId: string;
  debit: number;
  credit: number;
  balance: number;
}

export function toTrialBalanceCsv(rows: TrialBalanceCsvRow[], accounts: AccountingAccountMeta[]): string {
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const header = ["Código", "Cuenta", "Débito", "Crédito", "Saldo"];
  const lines = rows.map((row) => {
    const account = byId.get(row.accountId);
    return [account?.code ?? row.accountId, account?.name ?? "", row.debit, row.credit, row.balance];
  });
  return csvRows([header, ...lines], /^[\t\r\n ]*[=+\-@]/);
}

export function buildEquityChangesStatement(
  accounts: AccountingAccountMeta[],
  periodLines: AccountingReportLine[],
  priorLines: AccountingReportLine[] = []
): EquityChangesStatement {
  const prior = buildBalanceSheet(accounts, priorLines);
  const periodIncome = buildIncomeStatement(accounts, periodLines);
  const { byId, result } = balances(accounts, periodLines);
  const directMovements: BalanceSheetRow[] = [];
  let directCents = 0n;
  for (const [accountId, net] of result) {
    const account = byId.get(accountId)!;
    if (account.type === "equity" && net !== 0n) {
      const value = -net;
      directMovements.push({ account, balance: amount(value) });
      directCents += value;
    }
  }
  directMovements.sort((a, b) => a.account.code.localeCompare(b.account.code));
  const openingEquity = prior.equity;
  const directTotal = amount(directCents);
  const closingEquity = Math.round((openingEquity + periodIncome.netIncome + directTotal) * 100) / 100;
  return {
    openingEquity,
    netIncome: periodIncome.netIncome,
    directMovements,
    directTotal,
    closingEquity
  };
}

export function toAccountingStatementsCsv(report: {
  accounts: AccountingAccountMeta[];
  trial: {
    rows: Array<{ accountId: string; debitCents: bigint; creditCents: bigint; balanceCents: bigint }>;
    totalDebitCents: bigint;
    totalCreditCents: bigint;
    balanced: boolean;
  };
  income: IncomeStatement;
  balance: BalanceSheet;
  cashFlow?: CashFlowStatement;
  equityChanges?: EquityChangesStatement;
  dealerHeader?: { name: string; rnc?: string | null };
  comparison?: {
    periodLabel: string;
    income: IncomeStatement;
    balance: BalanceSheet;
    cashFlow?: CashFlowStatement;
    equityChanges?: EquityChangesStatement;
  };
}, currency = "DOP", options: {
  statement?: string | null;
  structure?: string | null;
  from?: string;
  to?: string;
  cashFlow?: CashFlowStatement;
} = {}): string {
  const statement = parseAccountingStatement(options.statement);
  const period = options.from || options.to
    ? `${options.from || "Inicio"} – ${options.to || "Actualidad"}`
    : "Todos";
  const selected = (key: AccountingStatement) => statement === "all" || statement === key;
  const headerPrefix: Array<Array<string | number>> = report.dealerHeader
    ? [
        [report.dealerHeader.name],
        ...(report.dealerHeader.rnc ? [[`RNC: ${report.dealerHeader.rnc}`]] : []),
        [`Emitido: ${new Date().toISOString().slice(0, 10)}`]
      ]
    : [];
  const compIncomeByLabel = new Map((report.comparison?.income.rows ?? []).map((row) => [row.label, row.amount]));
  const compIncomeAccount = new Map(
    [...(report.comparison?.income.income ?? []), ...(report.comparison?.income.expenses ?? [])]
      .map((row) => [row.account.id, row.amount])
  );
  const incomeHeader = report.comparison
    ? ["Tipo", "Código", "Cuenta", "Monto", `Comparativo (${report.comparison.periodLabel})`, "Variación", "Var. %"]
    : ["Tipo", "Código", "Cuenta", "Monto"];
  const incomeAccountRows: Array<Array<string | number>> = report.income.structure === "detailed"
    ? [
        ...report.income.income.map((row) => {
          const prev = compIncomeAccount.get(row.account.id) ?? 0;
          const cmp = compareMetric(row.amount, prev);
          return report.comparison
            ? ["Ingreso", row.account.code, row.account.name, row.amount, cmp.previous, cmp.delta, cmp.deltaPct ?? "N/A"]
            : ["Ingreso", row.account.code, row.account.name, row.amount];
        }),
        ...report.income.expenses.map((row) => {
          const prev = compIncomeAccount.get(row.account.id) ?? 0;
          const cmp = compareMetric(row.amount, prev);
          return report.comparison
            ? ["Costo/Gasto", row.account.code, row.account.name, row.amount, cmp.previous, cmp.delta, cmp.deltaPct ?? "N/A"]
            : ["Costo/Gasto", row.account.code, row.account.name, row.amount];
        })
      ]
    : [];
  const incomeRows: Array<Array<string | number>> = [
    ...headerPrefix,
    [`Estado de resultados (${currency})`],
    [`Período: ${period}`],
    incomeHeader,
    ...report.income.rows.map((row) => {
      if (!report.comparison) return [row.label, "", "", row.amount];
      const cmp = compareMetric(row.amount, compIncomeByLabel.get(row.label) ?? 0);
      return [row.label, "", "", row.amount, cmp.previous, cmp.delta, cmp.deltaPct ?? "N/A"];
    }),
    ...incomeAccountRows
  ];
  const balanceHeader = report.comparison
    ? ["Tipo", "Código", "Cuenta", "Saldo", `Comparativo (${report.comparison.periodLabel})`, "Variación", "Var. %"]
    : ["Tipo", "Código", "Cuenta", "Saldo"];
  const compBalanceMap = new Map(
    [
      ...(report.comparison?.balance.assetRows ?? []),
      ...(report.comparison?.balance.liabilityRows ?? []),
      ...(report.comparison?.balance.equityRows ?? [])
    ].map((row) => [row.account.id, row.balance])
  );
  const mapBalanceRow = (kind: string, row: BalanceSheetRow): Array<string | number> => {
    if (!report.comparison) return [kind, row.account.code, row.account.name, row.balance];
    const cmp = compareMetric(row.balance, compBalanceMap.get(row.account.id) ?? 0);
    return [kind, row.account.code, row.account.name, row.balance, cmp.previous, cmp.delta, cmp.deltaPct ?? "N/A"];
  };
  const currentAssets = report.balance.currentAssets ?? report.balance.assetRows;
  const nonCurrentAssets = report.balance.nonCurrentAssets ?? [];
  const currentLiabilities = report.balance.currentLiabilities ?? report.balance.liabilityRows;
  const nonCurrentLiabilities = report.balance.nonCurrentLiabilities ?? [];
  const orderRows = report.balance.orderRows ?? [];
  const balanceRows: Array<Array<string | number>> = [
    ...headerPrefix,
    [`Situación financiera (${currency})`],
    [`Período: ${period}`],
    balanceHeader,
    ...currentAssets.map((row) => mapBalanceRow("Activo corriente", row)),
    ...nonCurrentAssets.map((row) => mapBalanceRow("Activo no corriente", row)),
    ...currentLiabilities.map((row) => mapBalanceRow("Pasivo corriente", row)),
    ...nonCurrentLiabilities.map((row) => mapBalanceRow("Pasivo no corriente", row)),
    ...report.balance.equityRows.map((row) => mapBalanceRow("Patrimonio", row)),
    ...orderRows.map((row) => ["De orden", row.account.code, row.account.name, row.balance]),
    ["Total activos", "", "", report.balance.assets],
    ["Total pasivos", "", "", report.balance.liabilities],
    ["Patrimonio + resultado", "", "", report.balance.equity],
    ...(orderRows.length > 0 ? [["Total cuentas de orden", "", "", report.balance.orderTotal ?? 0]] : []),
    ["Balanceado", "", "", report.balance.balanced ? "Sí" : "No"]
  ];
  const accountsById = new Map(report.accounts.map((account) => [account.id, account]));
  const trialRows: Array<Array<string | number>> = [
    ...headerPrefix,
    [`Balance de comprobación (${currency})`],
    [`Período: ${period}`],
    ["Código", "Cuenta", "Débito", "Crédito", "Saldo"],
    ...report.trial.rows.map((row) => {
      const account = accountsById.get(row.accountId);
      return [
        account?.code ?? row.accountId,
        account?.name ?? "",
        Number(row.debitCents) / 100,
        Number(row.creditCents) / 100,
        Number(row.balanceCents) / 100
      ];
    }),
    [
      "Totales",
      "",
      Number(report.trial.totalDebitCents) / 100,
      Number(report.trial.totalCreditCents) / 100,
      report.trial.balanced ? "OK" : "Diferencia"
    ]
  ];
  const activeCashFlow = options.cashFlow ?? report.cashFlow;
  const cashFlowRows: Array<Array<string | number>> = [
    ...headerPrefix,
    [`Flujo de efectivo (${currency})`],
    [`Período: ${period}`],
    ["Categoría", "Entradas", "Salidas", "Flujo neto"],
    ...(activeCashFlow?.rows ?? []).map((row) => [row.category, row.inflows, row.outflows, row.net]),
    ["Total flujo neto", "", "", activeCashFlow?.netCashFlow ?? 0]
  ];
  const equityChangesRows: Array<Array<string | number>> | null = report.equityChanges
    ? [
        ...headerPrefix,
        [`Variación de capital (${currency})`],
        [`Período: ${period}`],
        ["Concepto", "Código", "Cuenta", "Monto"],
        ["Patrimonio inicial", "", "", report.equityChanges.openingEquity],
        ["Resultado neto del período", "", "", report.equityChanges.netIncome],
        ...report.equityChanges.directMovements.map((row) => ["Movimiento directo", row.account.code, row.account.name, row.balance]),
        ["Patrimonio final", "", "", report.equityChanges.closingEquity]
      ]
    : null;
  const formulaPrefix = /^[\t\r\n ]*[=+\-@]/;
  return [
    selected("income") ? csvRows(incomeRows, formulaPrefix) : null,
    selected("balance") ? csvRows(balanceRows, formulaPrefix) : null,
    selected("trial_balance") ? csvRows(trialRows, formulaPrefix) : null,
    selected("cash_flow") ? csvRows(cashFlowRows, formulaPrefix) : null,
    selected("equity_changes") && equityChangesRows ? csvRows(equityChangesRows, formulaPrefix) : null
  ].filter((section): section is string => section !== null).join("\r\n\r\n");
}

export function buildBalanceSheet(accounts: AccountingAccountMeta[], lines: AccountingReportLine[]): BalanceSheet {
  const { byId, result } = balances(accounts, lines);
  const assets: BalanceSheetRow[] = [];
  const currentAssets: BalanceSheetRow[] = [];
  const nonCurrentAssets: BalanceSheetRow[] = [];
  const liabilities: BalanceSheetRow[] = [];
  const currentLiabilities: BalanceSheetRow[] = [];
  const nonCurrentLiabilities: BalanceSheetRow[] = [];
  const equity: BalanceSheetRow[] = [];
  const orderRows: BalanceSheetRow[] = [];
  let assetTotal = 0n;
  let currentAssetsCents = 0n;
  let nonCurrentAssetsCents = 0n;
  let liabilityTotal = 0n;
  let currentLiabilitiesCents = 0n;
  let nonCurrentLiabilitiesCents = 0n;
  let equityTotal = 0n;
  let incomeTotal = 0n;
  let expenseTotal = 0n;
  let orderCents = 0n;

  for (const [accountId, net] of result) {
    const account = byId.get(accountId)!;
    if (account.group_key === "order") {
      if (net !== 0n) {
        orderRows.push({ account, balance: amount(net) });
        orderCents += net;
      }
    } else if (account.type === "asset") {
      if (net !== 0n) {
        const row = { account, balance: amount(net) };
        assets.push(row);
        assetTotal += net;
        if (account.is_current === false) {
          nonCurrentAssets.push(row);
          nonCurrentAssetsCents += net;
        } else {
          currentAssets.push(row);
          currentAssetsCents += net;
        }
      }
    } else if (account.type === "liability") {
      const value = -net;
      if (value !== 0n) {
        const row = { account, balance: amount(value) };
        liabilities.push(row);
        liabilityTotal += value;
        if (account.is_current === false) {
          nonCurrentLiabilities.push(row);
          nonCurrentLiabilitiesCents += value;
        } else {
          currentLiabilities.push(row);
          currentLiabilitiesCents += value;
        }
      }
    } else if (account.type === "equity") {
      const value = -net;
      if (value !== 0n) {
        equity.push({ account, balance: amount(value) });
        equityTotal += value;
      }
    } else if (account.type === "income") {
      incomeTotal += -net;
    } else {
      expenseTotal += net;
    }
  }

  const sortByCode = (a: BalanceSheetRow, b: BalanceSheetRow) => a.account.code.localeCompare(b.account.code);
  assets.sort(sortByCode);
  currentAssets.sort(sortByCode);
  nonCurrentAssets.sort(sortByCode);
  liabilities.sort(sortByCode);
  currentLiabilities.sort(sortByCode);
  nonCurrentLiabilities.sort(sortByCode);
  equity.sort(sortByCode);
  orderRows.sort(sortByCode);

  const netIncome = incomeTotal - expenseTotal;
  const equityWithResult = equityTotal + netIncome;
  return {
    assetRows: assets,
    currentAssets,
    nonCurrentAssets,
    liabilityRows: liabilities,
    currentLiabilities,
    nonCurrentLiabilities,
    equityRows: equity,
    orderRows,
    assets: amount(assetTotal),
    currentAssetsTotal: amount(currentAssetsCents),
    nonCurrentAssetsTotal: amount(nonCurrentAssetsCents),
    liabilities: amount(liabilityTotal),
    currentLiabilitiesTotal: amount(currentLiabilitiesCents),
    nonCurrentLiabilitiesTotal: amount(nonCurrentLiabilitiesCents),
    equity: amount(equityWithResult),
    netIncome: amount(netIncome),
    orderTotal: amount(orderCents),
    balanced: assetTotal === liabilityTotal + equityWithResult
  };
}
