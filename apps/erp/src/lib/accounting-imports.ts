import { ACCOUNTING_CATALOG_HEADERS, parseCsvRecords, type CsvRecord } from "@/lib/accounting-catalog-import";
import { ACCOUNTING_CONTROL_ROLES } from "@/lib/accounting-reconciliation";

export const ACCOUNTING_OPENING_HEADERS = [
  "Código",
  "Débito",
  "Crédito",
  "Moneda",
  "Tasa de cambio"
] as const;

export const ACCOUNTING_AUXILIARY_HEADERS = [
  "Rol",
  "Referencia",
  "Saldo",
  "Moneda",
  "Tasa de cambio"
] as const;

export const ACCOUNTING_AUXILIARY_ROLES = ACCOUNTING_CONTROL_ROLES;

export const ACCOUNTING_CATALOG_TEMPLATE = `${ACCOUNTING_CATALOG_HEADERS.join(",")}\r\n`;

export interface AccountingImportAccount {
  id: string;
  code: string;
  is_active: boolean;
  is_postable: boolean;
}

export interface AccountingImportIssue {
  line: number;
  message: string;
}

export interface AccountingOpeningImportLine {
  account_id: string;
  debit: string;
  credit: string;
  currency: "DOP" | "USD";
  exchange_rate: string | null;
}

export interface AccountingAuxiliaryImportLine {
  role: (typeof ACCOUNTING_AUXILIARY_ROLES)[number];
  reference: string;
  amount: string;
  currency: "DOP" | "USD";
  exchange_rate: string | null;
}

export interface AccountingImportParseResult<T> {
  rows: T[];
  errors: AccountingImportIssue[];
}

type Decimal = { text: string; units: bigint };
type Currency = "DOP" | "USD";

function normalize(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function accountingCsvTemplate(headers: readonly string[]) {
  return `${headers.join(",")}\r\n`;
}

function tableRecords(text: string, headers: readonly string[]) {
  const parsed = parseCsvRecords(text);
  if (parsed.error) {
    return {
      records: [] as CsvRecord[],
      errors: [{ line: 1, message: parsed.error }]
    };
  }
  const header = parsed.records[0];
  if (!header) {
    return { records: [] as CsvRecord[], errors: [{ line: 1, message: "El archivo está vacío." }] };
  }
  const actual = header.values.map(normalize);
  const expected = headers.map(normalize);
  if (actual.length !== expected.length || expected.some((value, index) => actual[index] !== value)) {
    return {
      records: [] as CsvRecord[],
      errors: [{
        line: header.line,
        message: `Encabezados inválidos. Se esperaban: ${headers.join(", ")}.`
      }]
    };
  }
  const errors = parsed.records.slice(1)
    .filter((record) => record.values.length !== headers.length)
    .map((record) => ({
      line: record.line,
      message: `Número de columnas inválido: se esperaban ${headers.length} y llegaron ${record.values.length}.`
    }));
  return {
    records: parsed.records.slice(1).filter((record) => record.values.length === headers.length),
    errors
  };
}

function decimal(value: string, label: string, line: number, maxDecimals: number): { value?: Decimal; issue?: AccountingImportIssue } {
  const pattern = maxDecimals === 2 ? /^\d{1,16}(?:\.\d{1,2})?$/ : /^\d{1,12}(?:\.\d{1,6})?$/;
  if (!pattern.test(value)) {
    return { issue: { line, message: `${label} inválido: "${value}".` } };
  }
  const [whole = "0", fraction = ""] = value.split(".");
  const scale = 10n ** BigInt(maxDecimals);
  const units = BigInt(whole) * scale + BigInt(fraction.padEnd(maxDecimals, "0"));
  const fixed = `${whole}.${fraction.padEnd(maxDecimals, "0")}`;
  return { value: { text: fixed, units } };
}

function baseCents(amountCents: bigint, currency: Currency, rateMicros: bigint) {
  if (currency === "DOP") return amountCents;
  const numerator = amountCents * rateMicros;
  const quotient = numerator / 1_000_000n;
  return numerator % 1_000_000n >= 500_000n ? quotient + 1n : quotient;
}

function currencyAndRate(
  currencyValue: string,
  rateValue: string,
  line: number
): { currency?: Currency; rate?: Decimal | null; issue?: AccountingImportIssue } {
  const normalizedCurrency = currencyValue.trim().toUpperCase();
  if (normalizedCurrency !== "DOP" && normalizedCurrency !== "USD") {
    return { issue: { line, message: `Moneda inválida: "${currencyValue}". Use DOP o USD.` } };
  }
  if (normalizedCurrency === "DOP") {
    if (rateValue.trim()) return { issue: { line, message: "Deje vacía la tasa de cambio para DOP." } };
    return { currency: "DOP", rate: null };
  }
  const parsedRate = decimal(rateValue.trim(), "Tasa de cambio", line, 6);
  if (parsedRate.issue) return parsedRate;
  if (parsedRate.value!.units <= 0n) {
    return { issue: { line, message: "La tasa de cambio USD debe ser positiva." } };
  }
  return { currency: "USD", rate: parsedRate.value! };
}

export function parseAccountingOpeningCsv(
  text: string,
  accounts: readonly AccountingImportAccount[]
): AccountingImportParseResult<AccountingOpeningImportLine> {
  const parsed = tableRecords(text, ACCOUNTING_OPENING_HEADERS);
  const errors = [...parsed.errors];
  const rows: AccountingOpeningImportLine[] = [];
  const accountByCode = new Map(accounts.map((account) => [account.code.toLowerCase(), account]));
  let baseDebitTotal = 0n;
  let baseCreditTotal = 0n;

  for (const record of parsed.records) {
    const [codeRaw = "", debitRaw = "", creditRaw = "", currencyRaw = "", rateRaw = ""] = record.values;
    const code = codeRaw.trim();
    const account = accountByCode.get(code.toLowerCase());
    let invalid = false;
    if (!account || !account.is_active || !account.is_postable) {
      errors.push({ line: record.line, message: `La cuenta ${code || "(vacía)"} no existe, está inactiva o no es imputable.` });
      invalid = true;
    }
    const debit = decimal(debitRaw.trim(), "Débito", record.line, 2);
    const credit = decimal(creditRaw.trim(), "Crédito", record.line, 2);
    if (debit.issue) errors.push(debit.issue);
    if (credit.issue) errors.push(credit.issue);
    const exchange = currencyAndRate(currencyRaw, rateRaw, record.line);
    if (exchange.issue) errors.push(exchange.issue);
    if (!debit.value || !credit.value || !exchange.currency || exchange.issue) invalid = true;
    if (!invalid && debit.value && credit.value && exchange.currency) {
      if ((debit.value.units > 0n) === (credit.value.units > 0n)) {
        errors.push({ line: record.line, message: "Cada línea debe tener un único lado positivo." });
        invalid = true;
      }
    }
    if (invalid || !account || !debit.value || !credit.value || !exchange.currency) continue;
    rows.push({
      account_id: account.id,
      debit: debit.value.text,
      credit: credit.value.text,
      currency: exchange.currency,
      exchange_rate: exchange.rate?.text ?? null
    });
    const rate = exchange.rate?.units ?? 1_000_000n;
    baseDebitTotal += baseCents(debit.value.units, exchange.currency, rate);
    baseCreditTotal += baseCents(credit.value.units, exchange.currency, rate);
  }

  if (rows.length === 0 && errors.length === 0) errors.push({ line: 1, message: "El archivo no contiene líneas de apertura." });
  if (rows.length > 0 && baseDebitTotal !== baseCreditTotal) {
    errors.push({ line: 1, message: "La apertura no está balanceada en moneda base." });
  }
  return { rows, errors };
}

export function parseAccountingAuxiliaryCsv(
  text: string
): AccountingImportParseResult<AccountingAuxiliaryImportLine> {
  const parsed = tableRecords(text, ACCOUNTING_AUXILIARY_HEADERS);
  const errors = [...parsed.errors];
  const rows: AccountingAuxiliaryImportLine[] = [];
  const seen = new Set<string>();
  const roles = new Set<string>();

  for (const record of parsed.records) {
    const [roleRaw = "", referenceRaw = "", amountRaw = "", currencyRaw = "", rateRaw = ""] = record.values;
    const role = roleRaw.trim().toLowerCase();
    const reference = referenceRaw.trim();
    const key = `${role}:${reference.toLowerCase()}`;
    let invalid = false;
    if (!(ACCOUNTING_AUXILIARY_ROLES as readonly string[]).includes(role)) {
      errors.push({ line: record.line, message: `Rol inválido: "${roleRaw}".` });
      invalid = true;
    }
    if (!reference) {
      errors.push({ line: record.line, message: "Referencia requerida." });
      invalid = true;
    } else if (seen.has(key)) {
      errors.push({ line: record.line, message: `Referencia duplicada para el rol ${role}: ${reference}.` });
      invalid = true;
    }
    const amount = decimal(amountRaw.trim(), "Saldo", record.line, 2);
    if (amount.issue) errors.push(amount.issue);
    if (amount.value && amount.value.units < 0n) {
      errors.push({ line: record.line, message: "El saldo no puede ser negativo." });
      invalid = true;
    }
    const exchange = currencyAndRate(currencyRaw, rateRaw, record.line);
    if (exchange.issue) errors.push(exchange.issue);
    if (!amount.value || !exchange.currency || exchange.issue) invalid = true;
    if (invalid || !amount.value || !exchange.currency) continue;
    seen.add(key);
    roles.add(role);
    rows.push({
      role: role as AccountingAuxiliaryImportLine["role"],
      reference,
      amount: amount.value.text,
      currency: exchange.currency,
      exchange_rate: exchange.rate?.text ?? null
    });
  }

  const missingRoles = ACCOUNTING_AUXILIARY_ROLES.filter((role) => !roles.has(role));
  if (missingRoles.length > 0) {
    errors.push({ line: 1, message: `Faltan roles de auxiliar: ${missingRoles.join(", ")}.` });
  }
  return { rows, errors };
}
