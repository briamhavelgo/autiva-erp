import { describe, expect, it } from "vitest";
import {
  ACCOUNTING_AUXILIARY_HEADERS,
  ACCOUNTING_CATALOG_TEMPLATE,
  ACCOUNTING_OPENING_HEADERS,
  accountingCsvTemplate,
  parseAccountingAuxiliaryCsv,
  parseAccountingOpeningCsv
} from "@/lib/accounting-imports";

const accounts = [
  { id: "cash", code: "1100", is_active: true, is_postable: true },
  { id: "capital", code: "3100", is_active: true, is_postable: true },
  { id: "inactive", code: "1200", is_active: false, is_postable: true },
  { id: "control", code: "1000", is_active: true, is_postable: false }
] as const;

const openingCsv = [
  ACCOUNTING_OPENING_HEADERS.join(","),
  "1100,100.00,0.00,DOP,",
  "3100,0.00,100.00,DOP,"
].join("\r\n");

const auxiliaryCsv = [
  ACCOUNTING_AUXILIARY_HEADERS.join(","),
  "accounts_receivable,AR-001,25.00,DOP,",
  "accounts_payable,AP-001,10.00,DOP,",
  "cash,CASH-001,0.00,DOP,",
  "bank,BANK-001,5.00,DOP,",
  "inventory,VIN-001,2.00,USD,40.000000"
].join("\r\n");

describe("accounting CSV imports", () => {
  it("provides header-only templates for catalog, opening and auxiliaries", () => {
    expect(ACCOUNTING_CATALOG_TEMPLATE).toContain("Identificador,Nombre,Grupo");
    expect(accountingCsvTemplate(ACCOUNTING_OPENING_HEADERS)).toBe(`${ACCOUNTING_OPENING_HEADERS.join(",")}\r\n`);
    expect(accountingCsvTemplate(ACCOUNTING_AUXILIARY_HEADERS)).toBe(`${ACCOUNTING_AUXILIARY_HEADERS.join(",")}\r\n`);
  });

  it("resolves opening account codes and checks base-currency totals", () => {
    const parsed = parseAccountingOpeningCsv(openingCsv, accounts);

    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toEqual([
      { account_id: "cash", debit: "100.00", credit: "0.00", currency: "DOP", exchange_rate: null },
      { account_id: "capital", debit: "0.00", credit: "100.00", currency: "DOP", exchange_rate: null }
    ]);
  });

  it("rejects an unbalanced opening and non-postable or inactive accounts", () => {
    const unbalanced = parseAccountingOpeningCsv(
      [ACCOUNTING_OPENING_HEADERS.join(","), "1100,100,0,DOP,", "3100,0,99,DOP,"].join("\n"),
      accounts
    );
    const invalidAccounts = parseAccountingOpeningCsv(
      [ACCOUNTING_OPENING_HEADERS.join(","), "1200,10,0,DOP,", "1000,0,10,DOP,"].join("\n"),
      accounts
    );

    expect(unbalanced.errors.some((issue) => /balanceada/i.test(issue.message))).toBe(true);
    expect(invalidAccounts.errors).toHaveLength(2);
    expect(invalidAccounts.rows).toEqual([]);
  });

  it("checks opening balance after converting foreign currency", () => {
    const parsed = parseAccountingOpeningCsv(
      [
        ACCOUNTING_OPENING_HEADERS.join(","),
        "1100,100,0,DOP,",
        "3100,0,100,USD,40"
      ].join("\n"),
      accounts
    );

    expect(parsed.errors.some((issue) => /moneda base/i.test(issue.message))).toBe(true);
  });

  it("accepts mixed-currency openings balanced in base currency", () => {
    const parsed = parseAccountingOpeningCsv(
      [
        ACCOUNTING_OPENING_HEADERS.join(","),
        "1100,4000,0,DOP,",
        "3100,0,100,USD,40"
      ].join("\n"),
      accounts
    );

    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(2);
  });

  it("requires a positive USD rate and allows a control account split by currency", () => {
    const parsed = parseAccountingOpeningCsv(
      [
        ACCOUNTING_OPENING_HEADERS.join(","),
        "1100,100,0,USD,0",
        "1100,0,100,DOP,"
      ].join("\n"),
      accounts
    );

    expect(parsed.errors.some((issue) => /tasa/i.test(issue.message))).toBe(true);
    expect(parsed.errors.some((issue) => /duplicad/i.test(issue.message))).toBe(false);
    expect(parsed.rows).toHaveLength(1);
  });

  it("parses all five auxiliary roles and converts USD using the supplied rate", () => {
    const parsed = parseAccountingAuxiliaryCsv(auxiliaryCsv);

    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toHaveLength(5);
    expect(parsed.rows.find((row) => row.role === "inventory")).toMatchObject({
      reference: "VIN-001",
      amount: "2.00",
      currency: "USD",
      exchange_rate: "40.000000"
    });
  });

  it("rejects missing auxiliary roles, duplicate references and negative balances", () => {
    const parsed = parseAccountingAuxiliaryCsv([
      ACCOUNTING_AUXILIARY_HEADERS.join(","),
      "accounts_receivable,AR-001,25,DOP,",
      "accounts_receivable,AR-001,-1,DOP,"
    ].join("\n"));

    expect(parsed.errors.some((issue) => /duplicad/i.test(issue.message))).toBe(true);
    expect(parsed.errors.some((issue) => /negativo|inválido/i.test(issue.message))).toBe(true);
    expect(parsed.errors.some((issue) => /faltan roles/i.test(issue.message))).toBe(true);
  });
});
