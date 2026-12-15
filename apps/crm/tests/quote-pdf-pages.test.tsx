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
  it("cabe en una página con datos completos y un cargo", async () => {
    const pdf = await renderToBuffer(
      <QuotePdf
        dealerName="Autiva Demo" customerName="Cliente de prueba" vehicle={vehicle} price={850000} currency="DOP"
        conditions="Precio sujeto a disponibilidad." validUntil="2026-11-17" createdAt="2026-11-03T16:00:00.000Z"
        charges={[{ concept: "Placa", amount: 3500, currency: "DOP" }]}
        paymentForm="cash" quoteNo="COT-2026-0007" dealer={dealer}
        customer={{ phone: "809-555-0199", email: "cliente@example.test" }} sellerName="Vendedor de prueba"
      />
    );
    expect(countPages(pdf)).toBe(1);
  });
});
