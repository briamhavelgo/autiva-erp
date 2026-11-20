import { describe, expect, it } from "vitest";
import React from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { writeFileSync } from "node:fs";
import { CuadrePdf } from "../src/lib/pdf-documents";
import { buildInvoiceBlock, buildPaymentCalendars } from "../src/lib/cuadre-sections";

// Caso real del negocio: banco con pago adicional (precio 1,000,000, inicial 228,000, adicional 22,000 a 6 meses a Alfa Global).
const legs = [
  { id: "l1", position: 1, creditor_kind: "external" as const, entity_name: "Banco Caribe", principal: 750000, annual_rate: 0, term_months: 0 },
  { id: "l2", position: 2, creditor_kind: "external" as const, entity_name: "Alfa Global", principal: 22000, annual_rate: 0, term_months: 6 }
];

describe("cuadre de operación con bloque FACTURA y calendario", () => {
  it("genera un PDF válido con las dos secciones", async () => {
    const invoiceBlock = buildInvoiceBlock({ total: 1000000, downPayment: 228000, tradeIn: 0, financedAmount: 772000, legs });
    const paymentCalendars = buildPaymentCalendars({
      legs, charges: [], orderNo: "OV-1", saleDate: "2026-03-11",
      total: 1000000, downPayment: 228000, tradeIn: 0
    });
    const buffer = await renderToBuffer(
      <CuadrePdf
        dealer={{ name: "El Tanque Motors", legalName: "EL TANQUE MOTORS, SRL", rnc: "119017592", address: "Av. Barceló" }}
        orderNo="OV-1"
        date="11 mar 2026"
        customer={{ fullName: "Radhames Manzanillo Decena", document: "Cédula No. 024-0016944-3" }}
        vehicle={{ make: "Hyundai", model: "Kona SE", year: 2020, vin: "KM8K12AA0LU438454", stockNo: "S-1" }}
        currency="DOP"
        price={1000000}
        downPayment={228000}
        bankFinanced={0}
        dealerFinanced={0}
        financingLegs={legs.map((leg) => ({ label: `Financiamiento ${leg.entity_name}`, amount: leg.principal }))}
        fees={[]}
        total={1000000}
        invoiceBlock={invoiceBlock}
        paymentCalendars={paymentCalendars}
      />
    );
    expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(1500);
    if (process.env.CUADRE_PDF_OUT) writeFileSync(process.env.CUADRE_PDF_OUT, buffer);
  });

  it("sigue generando el cuadre sin las secciones nuevas", async () => {
    const buffer = await renderToBuffer(
      <CuadrePdf
        dealer={{ name: "Dealer", legalName: null, rnc: null, address: null }}
        orderNo="OV-2" date="1 ene 2026" customer={{ fullName: "Cliente", document: "" }}
        vehicle={{ make: "A", model: "B", year: null, vin: "V", stockNo: "S" }}
        currency="DOP" price={100} downPayment={100} bankFinanced={0} dealerFinanced={0} fees={[]} total={100}
      />
    );
    expect(buffer.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("advierte cuando el desglose de FACTURA no está reconciliado", () => {
    const pdf = CuadrePdf({
      dealer: { name: "Dealer", legalName: null, rnc: null, address: null },
      orderNo: "OV-3", date: "1 ene 2026", customer: { fullName: "Cliente", document: "" },
      vehicle: { make: "A", model: "B", year: null, vin: "V", stockNo: "S" },
      currency: "DOP", price: 100, downPayment: 80, bankFinanced: 20, dealerFinanced: 0,
      fees: [], total: 100,
      invoiceBlock: { financierLabel: "Banco", lines: [], invoiceTotal: 99, reconciled: false }
    });
    expect(collectText(pdf)).toContain("El desglose no cuadra con el total de la orden");
  });
});

function collectText(node: unknown): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(collectText).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) return collectText(node.props.children);
  return "";
}
