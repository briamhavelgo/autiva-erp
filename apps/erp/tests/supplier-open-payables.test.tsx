import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SupplierPayableField, openPayablesMessage } from "../src/app/(dashboard)/finance/supplier-payable-field";
import { financeTabFromParam, summarizeOpenPayablesBySupplier, type SupplierOpenPayables } from "@/lib/supplier-open-payables";

const suppliers = [
  { id: "prov-1", name: "Repuestos del Caribe" },
  { id: "prov-2", name: "Taller Oriental" },
  { id: "prov-3", name: "Sin deudas" }
];

describe("summarizeOpenPayablesBySupplier", () => {
  it("cuenta las cuentas por pagar con saldo y suma el pendiente por moneda", () => {
    const summary = summarizeOpenPayablesBySupplier(
      suppliers,
      [
        { id: "p1", supplier_id: "prov-1", amount: 1000, currency: "DOP" },
        { id: "p2", supplier_id: "prov-1", amount: "500.50", currency: "DOP" },
        { id: "p3", supplier_id: "prov-1", amount: 200, currency: "USD" },
        { id: "p4", supplier_id: "prov-2", amount: 300, currency: "DOP" },
        { id: "p5", supplier_id: null, amount: 999, currency: "DOP" }
      ],
      new Map([["p1", 400], ["p4", 300]])
    );
    expect(summary).toEqual([
      { id: "prov-1", name: "Repuestos del Caribe", openCount: 3, totals: [{ currency: "DOP", amount: 1100.5 }, { currency: "USD", amount: 200 }] },
      { id: "prov-2", name: "Taller Oriental", openCount: 0, totals: [] },
      { id: "prov-3", name: "Sin deudas", openCount: 0, totals: [] }
    ]);
  });

  it("conserva el orden de los proveedores y no cuenta cuentas ya saldadas", () => {
    const summary = summarizeOpenPayablesBySupplier(
      [suppliers[1]!, suppliers[0]!],
      [{ id: "p1", supplier_id: "prov-1", amount: 100, currency: "DOP" }],
      new Map([["p1", 100]])
    );
    expect(summary.map((supplier) => supplier.id)).toEqual(["prov-2", "prov-1"]);
    expect(summary.every((supplier) => supplier.openCount === 0)).toBe(true);
  });
});

describe("financeTabFromParam", () => {
  it("acepta solo las pestañas de Finanzas", () => {
    expect(financeTabFromParam("payables")).toBe("payables");
    expect(financeTabFromParam(["receivables", "payables"])).toBe("receivables");
    expect(financeTabFromParam("otra")).toBe("accounts");
    expect(financeTabFromParam(undefined)).toBe("accounts");
  });
});

describe("SupplierPayableField", () => {
  const options: SupplierOpenPayables[] = [
    { id: "prov-1", name: "Repuestos del Caribe", openCount: 2, totals: [{ currency: "DOP", amount: 1500 }] },
    { id: "prov-3", name: "Sin deudas", openCount: 0, totals: [] }
  ];

  it("avisa con el enlace «Pagar la CxP» cuando el proveedor elegido tiene cuentas abiertas", () => {
    const html = renderToStaticMarkup(<SupplierPayableField id="s" suppliers={options} value="prov-1" onChange={() => undefined} />);
    expect(html).toContain('role="alert"');
    expect(html).toContain("Repuestos del Caribe tiene 2 cuentas por pagar abiertas");
    expect(html).toContain("Pagar la CxP");
    expect(html).toContain('href="/finance?tab=payables"');
  });

  it("no avisa sin proveedor o si el proveedor no tiene cuentas abiertas", () => {
    for (const value of ["", "prov-3"]) {
      const html = renderToStaticMarkup(<SupplierPayableField id="s" suppliers={options} value={value} onChange={() => undefined} />);
      expect(html).not.toContain("Pagar la CxP");
      expect(html).not.toContain('role="alert"');
    }
  });

  it("redacta el aviso en singular y plural", () => {
    expect(openPayablesMessage({ id: "a", name: "Uno", openCount: 1, totals: [{ currency: "DOP", amount: 100 }] })).toContain("1 cuenta por pagar abierta");
    expect(openPayablesMessage({ id: "a", name: "Dos", openCount: 2, totals: [] })).toBe("Dos tiene 2 cuentas por pagar abiertas.");
  });
});
