import { csvRows } from "@/lib/csv";
import { buildCashFlowStatement, type CashFlowMovement, type CashFlowStatement } from "@/lib/bank-reconciliation";

export type AccountingAccountType = "asset" | "liability" | "equity" | "income" | "expense";
export type AccountingStatement = "all" | "trial_balance" | "income" | "balance" | "cash_flow";
export type AccountingReportStructure = "simple" | "detailed";

export const ACCOUNTING_STATEMENTS: AccountingStatement[] = [
  "all",
  "trial_balance",
  "income",
  "balance",
  "cash_flow"
];

export function parseAccountingStatement(value: string | null | undefined): AccountingStatement {
  return ACCOUNTING_STATEMENTS.includes(value as AccountingStatement)
    ? value as AccountingStatement
    : "all";
}

export function parseAccountingStructure(value: string | null | undefined): AccountingReportStructure {
  return value === "simple" || value === "detailed" ? value : "detailed";
}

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
  cashAccountIds: Set<string>
): CashFlowStatement {
  const sourceTypes = new Map(entries.map((entry) => [entry.id, entry.source_type]));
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
      movements.push({ sourceType, debitCents, creditCents });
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
}

export interface AccountingReportLine {
  accountId: string;
  debit: string | number;
  credit: string | number;
}

export interface IncomeStatementRow {
  account: AccountingAccountMeta;
  amount: number;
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
  liabilityRows: BalanceSheetRow[];
  equityRows: BalanceSheetRow[];
  assets: number;
  liabilities: number;
  equity: number;
  netIncome: number;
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
        expenses.push({ account, amount: amount(value) });
        expenseTotal += value;
        // shortcut: clasificación por convención de códigos del seed, cambiar a campo explícito cuando el contador apruebe grupos propios
        if (account.code.startsWith("51")) costOfSales += value;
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
  const incomeRows: Array<Array<string | number>> = [
    [`Estado de resultados (${currency})`],
    [`Período: ${period}`],
    ["Tipo", "Código", "Cuenta", "Monto"],
    ...report.income.rows.map((row) => [row.label, "", "", row.amount])
  ];
  const balanceRows: Array<Array<string | number>> = [
    [`Situación financiera (${currency})`],
    [`Período: ${period}`],
    ["Tipo", "Código", "Cuenta", "Saldo"],
    ...report.balance.assetRows.map((row) => ["Activo", row.account.code, row.account.name, row.balance]),
    ...report.balance.liabilityRows.map((row) => ["Pasivo", row.account.code, row.account.name, row.balance]),
    ...report.balance.equityRows.map((row) => ["Patrimonio", row.account.code, row.account.name, row.balance]),
    ["Total activos", "", "", report.balance.assets],
    ["Total pasivos", "", "", report.balance.liabilities],
    ["Patrimonio + resultado", "", "", report.balance.equity],
    ["Balanceado", "", "", report.balance.balanced ? "Sí" : "No"]
  ];
  const accountsById = new Map(report.accounts.map((account) => [account.id, account]));
  const trialRows: Array<Array<string | number>> = [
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
  const cashFlowRows: Array<Array<string | number>> = [
    [`Flujo de efectivo (${currency})`],
    [`Período: ${period}`],
    ["Categoría", "Entradas", "Salidas", "Flujo neto"],
    ...(options.cashFlow?.rows ?? report.cashFlow?.rows ?? []).map((row) => [row.category, row.inflows, row.outflows, row.net]),
    ["Total flujo neto", "", "", options.cashFlow?.netCashFlow ?? report.cashFlow?.netCashFlow ?? 0]
  ];
  const formulaPrefix = /^[\t\r\n ]*[=+\-@]/;
  return [
    selected("income") ? csvRows(incomeRows, formulaPrefix) : null,
    selected("balance") ? csvRows(balanceRows, formulaPrefix) : null,
    selected("trial_balance") ? csvRows(trialRows, formulaPrefix) : null,
    selected("cash_flow") ? csvRows(cashFlowRows, formulaPrefix) : null
  ].filter((section): section is string => section !== null).join("\r\n\r\n");
}

export function buildBalanceSheet(accounts: AccountingAccountMeta[], lines: AccountingReportLine[]): BalanceSheet {
  const { byId, result } = balances(accounts, lines);
  const assets: BalanceSheetRow[] = [];
  const liabilities: BalanceSheetRow[] = [];
  const equity: BalanceSheetRow[] = [];
  let assetTotal = 0n;
  let liabilityTotal = 0n;
  let equityTotal = 0n;
  let incomeTotal = 0n;
  let expenseTotal = 0n;

  for (const [accountId, net] of result) {
    const account = byId.get(accountId)!;
    if (account.type === "asset") {
      if (net !== 0n) {
        assets.push({ account, balance: amount(net) });
        assetTotal += net;
      }
    } else if (account.type === "liability") {
      const value = -net;
      if (value !== 0n) {
        liabilities.push({ account, balance: amount(value) });
        liabilityTotal += value;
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

  assets.sort((a, b) => a.account.code.localeCompare(b.account.code));
  liabilities.sort((a, b) => a.account.code.localeCompare(b.account.code));
  equity.sort((a, b) => a.account.code.localeCompare(b.account.code));

  const netIncome = incomeTotal - expenseTotal;
  const equityWithResult = equityTotal + netIncome;
  return {
    assetRows: assets,
    liabilityRows: liabilities,
    equityRows: equity,
    assets: amount(assetTotal),
    liabilities: amount(liabilityTotal),
    equity: amount(equityWithResult),
    netIncome: amount(netIncome),
    balanced: assetTotal === liabilityTotal + equityWithResult
  };
}
