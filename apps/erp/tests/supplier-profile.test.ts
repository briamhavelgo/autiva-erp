import { describe, expect, it } from "vitest";
import { parseSupplierProfile, proposedItbisRetention, supplierBalances, supplierBalancesForHistory, supplierProposal } from "@/lib/supplier-profile";

const VALID_RNC = "131000045";

function raw(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    supplier_type: "formal",
    document_type: "rnc",
    document: VALID_RNC,
    contact_name: "",
    phone: "",
    phone_secondary: "",
    email: "",
    address: "",
    payment_terms_days: "",
    default_expense_type: "",
    itbis_retention_pct: "0",
    isr_retention_type: "",
    bank_name: "",
    bank_account_number: "",
    bank_account_type: "checking",
    is_active: "on",
    ...overrides
  };
}

describe("parseSupplierProfile", () => {
  it("acepta una ficha completa y normaliza el documento", () => {
    const result = parseSupplierProfile(raw({
      document: "1-31-00004-5",
      contact_name: " María Pérez ",
      phone: "809-555-0100",
      email: "compras@acme.do",
      payment_terms_days: "30",
      default_expense_type: "2",
      itbis_retention_pct: "30",
      isr_retention_type: "2",
      bank_name: "Banco Popular",
      bank_account_number: "123456789",
      bank_account_type: "savings"
    }));
    expect(result).toEqual({
      ok: true,
      data: {
        supplierType: "formal",
        documentType: "rnc",
        document: VALID_RNC,
        contactName: "María Pérez",
        phone: "809-555-0100",
        phoneSecondary: null,
        email: "compras@acme.do",
        address: null,
        paymentTermsDays: 30,
        defaultExpenseType: 2,
        itbisRetentionPct: 30,
        isrRetentionType: 2,
        isActive: true,
        bank: { bankName: "Banco Popular", accountNumber: "123456789", accountType: "savings" }
      }
    });
  });

  it("una ficha mínima no pide nada más que el tipo", () => {
    expect(parseSupplierProfile(raw({ document: "", document_type: "" }))).toMatchObject({
      ok: true,
      data: { document: null, documentType: null, paymentTermsDays: null, defaultExpenseType: null, itbisRetentionPct: 0, bank: null }
    });
  });

  it("un proveedor inactivo se guarda como inactivo", () => {
    expect(parseSupplierProfile(raw({ is_active: "" }))).toMatchObject({ ok: true, data: { isActive: false } });
  });

  it("valida el dígito verificador y la cantidad de dígitos", () => {
    expect(parseSupplierProfile(raw({ document: "131000046" }))).toEqual({ ok: false, error: "El RNC no es válido: revisa el dígito verificador" });
    expect(parseSupplierProfile(raw({ document: "1310" }))).toEqual({ ok: false, error: "El RNC debe tener 9 dígitos" });
    expect(parseSupplierProfile(raw({ document_type: "cedula", document: VALID_RNC }))).toEqual({ ok: false, error: "La cédula debe tener 11 dígitos" });
    expect(parseSupplierProfile(raw({ document_type: "" }))).toEqual({ ok: false, error: "Elige RNC o cédula" });
  });

  it("un proveedor del exterior no lleva RNC ni cédula", () => {
    expect(parseSupplierProfile(raw({ supplier_type: "foreign", document: "123" }))).toMatchObject({ ok: true, data: { document: null, documentType: null } });
  });

  it("rechaza retenciones, tipos y condiciones fuera de rango", () => {
    expect(parseSupplierProfile(raw({ itbis_retention_pct: "50" }))).toMatchObject({ ok: false });
    expect(parseSupplierProfile(raw({ default_expense_type: "12" }))).toEqual({ ok: false, error: "El tipo de gasto va de 1 a 11" });
    expect(parseSupplierProfile(raw({ isr_retention_type: "0" }))).toEqual({ ok: false, error: "El tipo de retención de ISR va de 1 a 9" });
    expect(parseSupplierProfile(raw({ payment_terms_days: "400" }))).toEqual({ ok: false, error: "La condición de pago no puede superar 365 días" });
    expect(parseSupplierProfile(raw({ payment_terms_days: "treinta" }))).toMatchObject({ ok: false });
    expect(parseSupplierProfile(raw({ supplier_type: "otro" }))).toMatchObject({ ok: false });
  });

  it("el banco y el número de cuenta van juntos", () => {
    expect(parseSupplierProfile(raw({ bank_name: "Banco Popular" }))).toEqual({ ok: false, error: "Indica el banco y el número de cuenta, o deja ambos vacíos" });
    expect(parseSupplierProfile(raw({ bank_account_number: "123" }))).toMatchObject({ ok: false });
  });

  it("valida el correo", () => {
    expect(parseSupplierProfile(raw({ email: "no-es-correo" }))).toEqual({ ok: false, error: "El correo no es válido" });
  });
});

describe("supplierProposal", () => {
  it("propone el tipo de gasto y la condición de pago de la ficha", () => {
    expect(supplierProposal({ paymentTermsDays: 30, defaultExpenseType: 2, itbisRetentionPct: 30, isrRetentionType: 2 })).toEqual({
      expenseType: "2", paymentTerms: "30", itbisRetentionPct: 30, isrRetentionType: 2
    });
  });

  it("0 días es de contado y los días que no tienen opción no proponen condición", () => {
    expect(supplierProposal({ paymentTermsDays: 0, defaultExpenseType: null, itbisRetentionPct: 0, isrRetentionType: null })).toMatchObject({ paymentTerms: "cash", expenseType: null });
    expect(supplierProposal({ paymentTermsDays: 20, defaultExpenseType: null, itbisRetentionPct: 0, isrRetentionType: null }).paymentTerms).toBeNull();
    expect(supplierProposal({ paymentTermsDays: null, defaultExpenseType: null, itbisRetentionPct: 0, isrRetentionType: null }).paymentTerms).toBeNull();
  });
});

describe("proposedItbisRetention", () => {
  it("calcula la sugerencia con dos decimales y no propone nada sin porcentaje", () => {
    expect(proposedItbisRetention(180, 30)).toBe(54);
    expect(proposedItbisRetention(180, 75)).toBe(135);
    expect(proposedItbisRetention(100.55, 30)).toBe(30.17);
    expect(proposedItbisRetention(180, 0)).toBe(0);
    expect(proposedItbisRetention(0, 30)).toBe(0);
    expect(proposedItbisRetention(Number.NaN, 30)).toBe(0);
  });
});

describe("supplierBalances", () => {
  it("suma lo pendiente de las cuentas abiertas por moneda", () => {
    expect(supplierBalances([
      { currency: "DOP", amount: 1000, settled: 400, status: "open" },
      { currency: "DOP", amount: 500, settled: 0, status: "open" },
      { currency: "USD", amount: 200, settled: 50, status: "open" },
      { currency: "DOP", amount: 900, settled: 900, status: "paid" },
      { currency: "DOP", amount: 300, settled: 0, status: "cancelled" }
    ])).toEqual([{ currency: "DOP", pending: 1100 }, { currency: "USD", pending: 150 }]);
  });

  it("no muestra monedas sin saldo ni saldos negativos", () => {
    expect(supplierBalances([{ currency: "DOP", amount: 100, settled: 100, status: "open" }, { currency: "USD", amount: 10, settled: 20, status: "open" }])).toEqual([]);
    expect(supplierBalances([])).toEqual([]);
  });

  it("oculta el total si el conteo indica más cuentas que las cargadas o no está disponible", () => {
    const loaded = [{ currency: "DOP", amount: 100, settled: 0, status: "open" }];
    expect(supplierBalancesForHistory(loaded, true)).toEqual([]);
    expect(supplierBalancesForHistory(loaded, false)).toEqual([{ currency: "DOP", pending: 100 }]);
  });
});
