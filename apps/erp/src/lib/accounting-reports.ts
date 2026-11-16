export type AccountingAccountType = "asset" | "liability" | "equity" | "income" | "expense";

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

export function buildIncomeStatement(accounts: AccountingAccountMeta[], lines: AccountingReportLine[]): IncomeStatement {
  const { byId, result } = balances(accounts, lines);
  const income: IncomeStatementRow[] = [];
  const expenses: IncomeStatementRow[] = [];
  let incomeTotal = 0n;
  let expenseTotal = 0n;

  for (const [accountId, net] of result) {
    const account = byId.get(accountId)!;
    if (account.type === "income") {
      const value = -net;
      if (value !== 0n) {
        income.push({ account, amount: amount(value) });
        incomeTotal += value;
      }
    } else if (account.type === "expense") {
      const value = net;
      if (value !== 0n) {
        expenses.push({ account, amount: amount(value) });
        expenseTotal += value;
      }
    }
  }

  income.sort((a, b) => a.account.code.localeCompare(b.account.code));
  expenses.sort((a, b) => a.account.code.localeCompare(b.account.code));
  return {
    income,
    expenses,
    incomeTotal: amount(incomeTotal),
    expenseTotal: amount(expenseTotal),
    netIncome: amount(incomeTotal - expenseTotal)
  };
}

export interface TrialBalanceCsvRow {
  accountId: string;
  debit: number;
  credit: number;
  balance: number;
}

function csvCell(value: string | number): string {
  const raw = String(value);
  const safe = typeof value === "string" && /^[\t\r\n ]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

function csvRows(rows: Array<Array<string | number>>) {
  return rows.map((line) => line.map(csvCell).join(",")).join("\r\n");
}

export function toTrialBalanceCsv(rows: TrialBalanceCsvRow[], accounts: AccountingAccountMeta[]): string {
  const byId = new Map(accounts.map((account) => [account.id, account]));
  const header = ["Código", "Cuenta", "Débito", "Crédito", "Saldo"];
  const lines = rows.map((row) => {
    const account = byId.get(row.accountId);
    return [account?.code ?? row.accountId, account?.name ?? "", row.debit, row.credit, row.balance];
  });
  return csvRows([header, ...lines]);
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
}, currency = "DOP"): string {
  const incomeRows: Array<Array<string | number>> = [
    [`Estado de resultados (${currency})`],
    ["Tipo", "Código", "Cuenta", "Monto"],
    ...report.income.income.map((row) => ["Ingreso", row.account.code, row.account.name, row.amount]),
    ...report.income.expenses.map((row) => ["Gasto", row.account.code, row.account.name, row.amount]),
    ["Total ingresos", "", "", report.income.incomeTotal],
    ["Total gastos y costo", "", "", report.income.expenseTotal],
    ["Resultado neto", "", "", report.income.netIncome]
  ];
  const balanceRows: Array<Array<string | number>> = [
    [`Situación financiera (${currency})`],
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
  return [csvRows(incomeRows), csvRows(balanceRows), csvRows(trialRows)].join("\r\n\r\n");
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
