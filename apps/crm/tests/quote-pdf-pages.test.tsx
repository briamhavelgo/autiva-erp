import type { ComponentProps } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import { QuotePdf } from "../src/lib/quote-pdf";

const countPages = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;

const vehicle = {
  stock_no: "QA-001", vin: "QUOTEAVIN000000001", make: "Honda", model: "Civic", year: 2021, color: "Azul",
  mileage: 50000, engine: "2.0L", transmission: "Automática", location: "Santo Domingo", description: null, photos: []
};
const dealer = { legalName: "Autiva Demo SRL", rnc: "131000001", address: "Av. Principal 1, Santo Domingo", phone: "809-555-0100", email: "ventas@autiva.test" };

describe("PDF de cotización: paginación", () => {
  const render = (props: Partial<ComponentProps<typeof QuotePdf>> = {}) => renderToBuffer(
    <QuotePdf
      dealerName="Autiva Demo" customerName="Cliente de prueba" vehicle={vehicle} price={850000} currency="DOP"
      conditions="Precio sujeto a disponibilidad." validUntil="2026-11-17" createdAt="2026-11-03T16:00:00.000Z"
      charges={[{ concept: "Placa", amount: 3500, currency: "DOP" }]}
      paymentForm="cash" quoteNo="COT-2026-0007" dealer={dealer}
      customer={{ phone: "809-555-0199", email: "cliente@example.test" }} sellerName="Vendedor de prueba"
      {...props}
    />
  );

  it("cabe en una página con datos completos y un cargo", async () => {
    expect(countPages(await render())).toBe(1);
  });

  it("cabe en una página con financiamiento, detalle, condiciones largas y dos cargos", async () => {
    const pdf = await render({
      paymentForm: "financing", paymentDetails: "Inicial de 20 %, 48 meses",
      conditions: "Precio sujeto a disponibilidad. Gastos de traspaso y marbete no incluidos. Vehículo se entrega con garantía de 30 días.",
      charges: [{ concept: "Traspaso", amount: 35000, currency: "DOP" }, { concept: "Marbete y placa", amount: 12500, currency: "DOP" }]
    });
    expect(countPages(pdf)).toBe(1);
  });

  it("cabe en una página con tres cargos en moneda mixta", async () => {
    const pdf = await render({
      paymentForm: "financing", paymentDetails: "Inicial de 20 %, 48 meses",
      conditions: "Precio sujeto a disponibilidad. Gastos de traspaso y marbete no incluidos.",
      charges: [
        { concept: "Traspaso", amount: 35000, currency: "DOP" },
        { concept: "Marbete y placa", amount: 12500, currency: "DOP" },
        { concept: "Seguro", amount: 450, currency: "USD" }
      ]
    });
    expect(countPages(pdf)).toBe(1);
  });

  it("con muchos cargos fluye a más páginas sin cortar contenido", async () => {
    const charges = Array.from({ length: 14 }, (_, i) => ({ concept: `Cargo ${i + 1}`, amount: 1000 + i, currency: "DOP" as const }));
    expect(countPages(await render({ charges }))).toBeGreaterThan(1);
  });
});
