import { describe, expect, it } from "vitest";
import {
  buildPayablesStatementRows,
  batchShortCode,
  drLocalDate,
  groupPayablesAging,
  toPayablesAgingCsv,
  toPayablesStatementCsv,
  type PayablePaymentSource,
  type PayableSource,
  type SupplierAdvanceSource
} from "@/lib/payables-reports";

function payable(overrides: Partial<PayableSource> & Pick<PayableSource, "id">): PayableSource {
  return {
    supplier_id: "s1",
    supplier: "Repuestos del Caribe",
    description: null,
    currency: "DOP",
    amount: 1000,
    due_date: null,
    created_at: "2026-12-01T15:00:00.000Z",
    ...overrides
  };
}

function advance(overrides: Partial<SupplierAdvanceSource> & Pick<SupplierAdvanceSource, "id">): SupplierAdvanceSource {
  return {
    supplier_id: "s1",
    supplier: "Repuestos del Caribe",
    currency: "DOP",
    date: "2026-12-05",
    amount: 500,
    applied: 0,
    method: "transfer",
    ...overrides
  };
}

describe("drLocalDate", () => {
  it("usa la fecha de República Dominicana (UTC-4), no la de UTC", () => {
    // 1 dic 2026 02:00 UTC = 30 nov 2026 22:00 en Santo Domingo.
    expect(drLocalDate("2026-12-01T02:00:00.000Z")).toBe("2026-11-30");
    expect(drLocalDate("2026-12-01T04:00:00.000Z")).toBe("2026-12-01");
  });
});

describe("groupPayablesAging", () => {
  const asOf = "2026-12-31";

  it("reparte el saldo en los tramos de 0-30, 31-60, 61-90 y más de 90 días", () => {
    const rows = groupPayablesAging(
      [
        payable({ id: "a", created_at: "2026-12-20T15:00:00.000Z", amount: 100 }),
        payable({ id: "b", created_at: "2026-11-15T15:00:00.000Z", amount: 200 }),
        payable({ id: "c", created_at: "2026-10-15T15:00:00.000Z", amount: 300 }),
        payable({ id: "d", created_at: "2026-08-01T15:00:00.000Z", amount: 400 })
      ],
      new Map(),
      asOf
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ age_0_30: 100, age_31_60: 200, age_61_90: 300, age_over_90: 400, balance_amount: 1000 });
  });

  it("cuenta 30 días como el último día del primer tramo y 31 como el primero del segundo", () => {
    const [row] = groupPayablesAging(
      [
        payable({ id: "a", created_at: "2026-12-01T15:00:00.000Z", amount: 10 }),
        payable({ id: "b", created_at: "2026-11-30T15:00:00.000Z", amount: 20 })
      ],
      new Map(),
      asOf
    );

    expect(row).toMatchObject({ age_0_30: 10, age_31_60: 20 });
  });

  it("descuenta lo aplicado (pagos y retenciones) y omite las cuentas saldadas", () => {
    const rows = groupPayablesAging(
      [
        payable({ id: "a", amount: 1000 }),
        payable({ id: "b", amount: 500 }),
        payable({ id: "c", amount: 700 })
      ],
      new Map([["a", 400.5], ["b", 500], ["c", 800]]),
      asOf
    );

    expect(rows[0]?.balance_amount).toBe(599.5);
  });

  it("no mezcla monedas ni proveedores y agrupa las cuentas sin proveedor por separado", () => {
    const rows = groupPayablesAging(
      [
        payable({ id: "a", supplier_id: "s1", supplier: "Zeta", currency: "DOP", amount: 100 }),
        payable({ id: "b", supplier_id: "s1", supplier: "Zeta", currency: "USD", amount: 50 }),
        payable({ id: "c", supplier_id: "s2", supplier: "Alfa", currency: "DOP", amount: 25 }),
        payable({ id: "d", supplier_id: null, supplier: null, currency: "DOP", amount: 10 })
      ],
      new Map(),
      asOf
    );

    expect(rows.map((row) => `${row.supplier}/${row.currency}`)).toEqual(["Alfa/DOP", "Sin proveedor/DOP", "Zeta/DOP", "Zeta/USD"]);
  });

  it("informa la parte vencida sin sacarla de los tramos", () => {
    const [row] = groupPayablesAging(
      [
        payable({ id: "a", amount: 100, due_date: "2026-12-30" }),
        payable({ id: "b", amount: 200, due_date: "2026-12-31" }),
        payable({ id: "c", amount: 300, due_date: null })
      ],
      new Map(),
      asOf
    );

    expect(row?.overdue_amount).toBe(100);
    expect(row?.balance_amount).toBe(600);
  });

  it("no pierde centavos al sumar importes decimales", () => {
    const [row] = groupPayablesAging(
      [payable({ id: "a", amount: 0.1 }), payable({ id: "b", amount: 0.2 })],
      new Map(),
      asOf
    );

    expect(row?.balance_amount).toBe(0.3);
  });

  it("deja una cuenta con fecha futura en el tramo más reciente", () => {
    const [row] = groupPayablesAging([payable({ id: "a", created_at: "2027-01-10T15:00:00.000Z", amount: 80 })], new Map(), asOf);

    expect(row?.age_0_30).toBe(80);
  });

  it("exporta el CSV con el encabezado y los totales", () => {
    const csv = toPayablesAgingCsv(groupPayablesAging([payable({ id: "a", amount: 100 })], new Map(), asOf));

    expect(csv.split("\r\n")[0]).toBe('"Proveedor","Moneda","0-30 días","31-60 días","61-90 días","Más de 90 días","Vencido","Total","Anticipos sin aplicar","Notas de crédito sin aplicar"');
    expect(csv.split("\r\n")[1]).toBe('"Repuestos del Caribe","DOP","100","0","0","0","0","100","0","0"');
  });

  it("muestra el anticipo sin aplicar aparte, sin reducir el saldo ni los tramos", () => {
    const [row] = groupPayablesAging(
      [payable({ id: "a", amount: 1000, created_at: "2026-12-20T15:00:00.000Z" })],
      new Map(),
      asOf,
      [advance({ id: "x1", amount: 500, applied: 200 }), advance({ id: "x2", amount: 100 })]
    );

    expect(row).toMatchObject({ age_0_30: 1000, balance_amount: 1000, unapplied_advance_amount: 400 });
  });

  it("un anticipo ya aplicado por completo no suma, y el saldo aplicado sale del pago", () => {
    const rows = groupPayablesAging(
      [payable({ id: "a", amount: 1000 })],
      new Map([["a", 400]]),
      asOf,
      [advance({ id: "x1", amount: 400, applied: 400 })]
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ balance_amount: 600, unapplied_advance_amount: 0 });
  });

  it("incluye al proveedor que solo tiene anticipos, con saldo en cero, y separa por moneda", () => {
    const rows = groupPayablesAging(
      [payable({ id: "a", amount: 100 })],
      new Map(),
      asOf,
      [advance({ id: "x1", supplier_id: "s2", supplier: "Taller Norte", amount: 300 }), advance({ id: "x2", currency: "USD", amount: 50 })]
    );

    expect(rows.map((row) => [row.supplier, row.currency, row.balance_amount, row.unapplied_advance_amount])).toEqual([
      ["Repuestos del Caribe", "DOP", 100, 0],
      ["Repuestos del Caribe", "USD", 0, 50],
      ["Taller Norte", "DOP", 0, 300]
    ]);
  });

  it("exporta el anticipo sin aplicar en el CSV", () => {
    const csv = toPayablesAgingCsv(groupPayablesAging([payable({ id: "a", amount: 100 })], new Map(), asOf, [advance({ id: "x1", amount: 75 })]));

    expect(csv.split("\r\n")[1]).toBe('"Repuestos del Caribe","DOP","100","0","0","0","0","100","75","0"');
  });
});

describe("buildPayablesStatementRows", () => {
  const payment = (overrides: Partial<PayablePaymentSource> & Pick<PayablePaymentSource, "id" | "payable_id">): PayablePaymentSource => ({
    date: "2026-12-10",
    amount: 100,
    method: "transfer",
    ...overrides
  });

  it("ordena por fecha y corre el saldo: la cuenta suma y cada pago resta", () => {
    const rows = buildPayablesStatementRows({
      payables: [payable({ id: "p1", amount: 1000, created_at: "2026-12-01T15:00:00.000Z" })],
      payments: [payment({ id: "x2", payable_id: "p1", date: "2026-12-15", amount: 300 }), payment({ id: "x1", payable_id: "p1", date: "2026-12-10", amount: 200 })],
      settledById: new Map([["p1", 500]])
    });

    expect(rows.map((row) => [row.type, row.balance_amount])).toEqual([["payable", 1000], ["payment", 800], ["payment", 500]]);
    expect(rows[1]?.method).toBe("transfer");
  });

  it("muestra las retenciones como una línea para que el saldo cuadre con lo aplicado", () => {
    const rows = buildPayablesStatementRows({
      payables: [payable({ id: "p1", amount: 1000 })],
      payments: [payment({ id: "x1", payable_id: "p1", date: "2026-12-10", amount: 900 })],
      settledById: new Map([["p1", 1000]])
    });

    expect(rows.map((row) => row.type)).toEqual(["payable", "payment", "retention"]);
    expect(rows[2]).toMatchObject({ credit_amount: 100, balance_amount: 0, date: "2026-12-10" });
  });

  it("no inventa retenciones cuando lo aplicado coincide con los pagos", () => {
    const rows = buildPayablesStatementRows({
      payables: [payable({ id: "p1", amount: 1000 })],
      payments: [payment({ id: "x1", payable_id: "p1", amount: 400 })],
      settledById: new Map([["p1", 400]])
    });

    expect(rows.map((row) => row.type)).toEqual(["payable", "payment"]);
  });

  it("lleva el saldo por moneda sin mezclarlas", () => {
    const rows = buildPayablesStatementRows({
      payables: [
        payable({ id: "p1", currency: "DOP", amount: 1000, created_at: "2026-12-01T15:00:00.000Z" }),
        payable({ id: "p2", currency: "USD", amount: 50, created_at: "2026-12-02T15:00:00.000Z" })
      ],
      payments: [payment({ id: "x1", payable_id: "p1", date: "2026-12-03", amount: 100 })],
      settledById: new Map([["p1", 100]])
    });

    expect(rows.map((row) => `${row.currency}:${row.balance_amount}`)).toEqual(["DOP:1000", "USD:50", "DOP:900"]);
  });

  it("ignora pagos de cuentas que no son del proveedor consultado", () => {
    const rows = buildPayablesStatementRows({
      payables: [payable({ id: "p1" })],
      payments: [payment({ id: "x1", payable_id: "otra" })],
      settledById: new Map()
    });

    expect(rows.map((row) => row.type)).toEqual(["payable"]);
  });

  it("marca como «Anticipo aplicado» el pago que sale de un anticipo y baja el saldo igual que un pago", () => {
    const rows = buildPayablesStatementRows({
      payables: [payable({ id: "p1", amount: 1000 })],
      payments: [
        payment({ id: "x1", payable_id: "p1", date: "2026-12-10", amount: 300, method: "advance" }),
        payment({ id: "x2", payable_id: "p1", date: "2026-12-11", amount: 200 })
      ],
      settledById: new Map([["p1", 500]])
    });

    expect(rows.map((row) => [row.type, row.balance_amount])).toEqual([["payable", 1000], ["advance_application", 700], ["payment", 500]]);
  });

  it("lista el anticipo sin aplicar como línea informativa que no cambia el saldo", () => {
    const rows = buildPayablesStatementRows({
      payables: [payable({ id: "p1", amount: 1000, created_at: "2026-12-01T15:00:00.000Z" })],
      payments: [payment({ id: "x1", payable_id: "p1", date: "2026-12-10", amount: 100, method: "advance" })],
      settledById: new Map([["p1", 100]]),
      advances: [advance({ id: "a1", date: "2026-12-05", amount: 500, applied: 100 })]
    });

    expect(rows.map((row) => [row.type, row.balance_amount])).toEqual([["payable", 1000], ["advance", 1000], ["advance_application", 900]]);
    expect(rows[1]).toMatchObject({ payable_id: null, debit_amount: 0, credit_amount: 0, method: "transfer", description: "Anticipo sin aplicar: disponible 400.00 de 500.00" });
  });

  it("no lista el anticipo que ya se aplicó por completo", () => {
    const rows = buildPayablesStatementRows({
      payables: [payable({ id: "p1", amount: 1000 })],
      payments: [payment({ id: "x1", payable_id: "p1", amount: 500, method: "advance" })],
      settledById: new Map([["p1", 500]]),
      advances: [advance({ id: "a1", amount: 500, applied: 500 })]
    });

    expect(rows.map((row) => row.type)).toEqual(["payable", "advance_application"]);
  });

  it("exporta los anticipos con su tipo en español y sin cuenta por pagar", () => {
    const csv = toPayablesStatementCsv(buildPayablesStatementRows({
      payables: [],
      payments: [],
      settledById: new Map(),
      advances: [advance({ id: "a1", amount: 250 })]
    }));

    expect(csv.split("\r\n")[1]).toContain('"Anticipo sin aplicar"');
    expect(csv.split("\r\n")[1]).toContain('"Anticipo sin aplicar: disponible 250.00 de 250.00"');
  });

  it("exporta el CSV con los tipos en español", () => {
    const csv = toPayablesStatementCsv(buildPayablesStatementRows({
      payables: [payable({ id: "p1", amount: 100, description: "Compra de piezas" })],
      payments: [],
      settledById: new Map()
    }));

    expect(csv.split("\r\n")[0]).toContain('"Fecha","Tipo","Proveedor"');
    expect(csv.split("\r\n")[1]).toContain('"Cuenta por pagar"');
    expect(csv.split("\r\n")[1]).toContain('"Compra de piezas"');
  });

  it("deja juntos los pagos de un lote y muestra su código y referencia", () => {
    const batch = "abcdef12-0000-4000-8000-000000000001";
    const rows = buildPayablesStatementRows({
      payables: [payable({ id: "p1", amount: 500 }), payable({ id: "p2", amount: 300 }), payable({ id: "p3", amount: 200 })],
      payments: [
        payment({ id: "z1", payable_id: "p1", date: "2026-12-10", amount: 500, reference: "CHQ-77", batch_id: batch }),
        payment({ id: "a1", payable_id: "p3", date: "2026-12-10", amount: 50 }),
        payment({ id: "m1", payable_id: "p2", date: "2026-12-10", amount: 300, reference: "CHQ-77", batch_id: batch })
      ],
      settledById: new Map([["p1", 500], ["p2", 300], ["p3", 50]])
    });

    const payments = rows.filter((row) => row.type === "payment");
    expect(payments.map((row) => row.id)).toEqual(["payment:a1", "payment:m1", "payment:z1"]);
    expect(payments[1]).toMatchObject({ batch: "ABCDEF12", reference: "CHQ-77" });
    expect(payments[2]).toMatchObject({ batch: "ABCDEF12", reference: "CHQ-77" });
    expect(payments[0]).toMatchObject({ batch: "", reference: "" });
    expect(rows.at(-1)?.balance_amount).toBe(150);
    expect(batchShortCode(batch)).toBe("ABCDEF12");
  });

  it("exporta referencia y lote al final del estado de cuenta CSV", () => {
    const csv = toPayablesStatementCsv(buildPayablesStatementRows({
      payables: [payable({ id: "p1", amount: 100 })],
      payments: [payment({ id: "x1", payable_id: "p1", amount: 100, reference: "TRF-9", batch_id: "abcdef12-0000-4000-8000-000000000001" })],
      settledById: new Map([["p1", 100]])
    }));
    const [header, , paymentLine] = csv.split("\r\n");

    expect(header).toMatch(/"Saldo","Referencia","Pago en lote"$/);
    expect(paymentLine).toMatch(/"TRF-9","ABCDEF12"$/);
  });
});

describe("notas de crédito de proveedor en los reportes", () => {
  const creditNote = (overrides: Partial<SupplierAdvanceSource> & Pick<SupplierAdvanceSource, "id">): SupplierAdvanceSource => ({
    supplier_id: "s1",
    supplier: "Repuestos del Caribe",
    currency: "DOP",
    date: "2026-12-05",
    amount: 236,
    applied: 0,
    method: "credit_note",
    reference: "B0400000001",
    ...overrides
  });

  it("la antigüedad muestra la nota sin aplicar aparte, sin reducir el saldo ni los tramos", () => {
    const [row] = groupPayablesAging(
      [payable({ id: "a", amount: 1000, created_at: "2026-12-20T15:00:00.000Z" })],
      new Map(),
      "2026-12-31",
      [],
      [creditNote({ id: "n1", amount: 236, applied: 36 }), creditNote({ id: "n2", amount: 50, applied: 50 })]
    );

    expect(row).toMatchObject({ balance_amount: 1000, age_0_30: 1000, unapplied_credit_note_amount: 200, unapplied_advance_amount: 0 });
  });

  it("incluye al proveedor que solo tiene notas de crédito, con saldo en cero", () => {
    const rows = groupPayablesAging([], new Map(), "2026-12-31", [], [creditNote({ id: "n1", supplier_id: "s2", supplier: "Taller Norte", amount: 90 })]);

    expect(rows.map((row) => [row.supplier, row.balance_amount, row.unapplied_credit_note_amount])).toEqual([["Taller Norte", 0, 90]]);
  });

  it("el estado de cuenta marca como «Nota de crédito aplicada» el pago de método credit_note y baja el saldo", () => {
    const rows = buildPayablesStatementRows({
      payables: [payable({ id: "p1", amount: 1000 })],
      payments: [{ id: "x1", payable_id: "p1", date: "2026-12-10", amount: 236, method: "credit_note" }],
      settledById: new Map([["p1", 236]]),
      creditNotes: [creditNote({ id: "n1", amount: 300, applied: 236 })]
    });

    expect(rows.map((row) => [row.type, row.balance_amount])).toEqual([["payable", 1000], ["credit_note", 1000], ["credit_note_application", 764]]);
    expect(rows[1]).toMatchObject({
      payable_id: null,
      debit_amount: 0,
      credit_amount: 0,
      reference: "B0400000001",
      batch: "",
      batch_id: null,
      description: "Nota de crédito B0400000001 sin aplicar: disponible 64.00 de 300.00"
    });
  });

  it("no lista la nota que ya se aplicó por completo y exporta el tipo en español", () => {
    const rows = buildPayablesStatementRows({
      payables: [],
      payments: [],
      settledById: new Map(),
      creditNotes: [creditNote({ id: "n1", amount: 100, applied: 100 }), creditNote({ id: "n2", amount: 40 })]
    });

    expect(rows.map((row) => row.id)).toEqual(["credit_note:n2"]);
    expect(toPayablesStatementCsv(rows).split("\r\n")[1]).toContain('"Nota de crédito sin aplicar"');
  });
});
