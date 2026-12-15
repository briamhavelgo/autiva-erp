import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import { QuotePdf } from "../src/lib/quote-pdf";

describe("commercial quote PDF", () => {
  it("renders a PDF with estimated charges and the payment form", async () => {
    const pdf = await renderToBuffer(
      <QuotePdf
        dealerName="Autiva Demo"
        customerName="Cliente de prueba"
        vehicle={{
          stock_no: "QA-001", vin: "QUOTEAVIN000000001", make: "Honda", model: "Civic", year: 2021, color: "Azul",
          mileage: 50000, engine: "2.0L", transmission: "Automática", location: "Santo Domingo", description: null, photos: []
        }}
        price={850000}
        currency="DOP"
        conditions={null}
        validUntil="2026-11-17"
        createdAt="2026-11-03T16:00:00.000Z"
        charges={[
          { concept: "Placa", amount: 3500, currency: "DOP" },
          { concept: "Seguro", amount: 120, currency: "USD" }
        ]}
        paymentForm="financing"
        paymentDetails="Inicial de 20 % y 48 meses"
        quoteNo="COT-2026-0007"
        dealer={{ legalName: "Autiva Demo SRL", rnc: "131000001", address: "Av. Principal 1, Santo Domingo", phone: "809-555-0100", email: "ventas@autiva.test" }}
        customer={{ phone: "809-555-0199", email: "cliente@example.test" }}
        sellerName="Vendedor de prueba"
      />
    );

    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.byteLength).toBeGreaterThan(1000);
  });

  it("renders a downloadable, non-fiscal PDF from the quote snapshot", async () => {
    const pdf = await renderToBuffer(
      <QuotePdf
        dealerName="Autiva Demo"
        customerName="Cliente de prueba"
        vehicle={{
          stock_no: "QA-001",
          vin: "QUOTEAVIN000000001",
          make: "Honda",
          model: "Civic",
          year: 2021,
          color: "Azul",
          mileage: 50000,
          engine: "2.0L",
          transmission: "Automática",
          location: "Santo Domingo",
          description: "Sedán compacto",
          photos: []
        }}
        price={850000}
        currency="DOP"
        conditions="Sujeto a disponibilidad"
        validUntil="2026-11-17"
        createdAt="2026-11-03T16:00:00.000Z"
      />
    );

    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.byteLength).toBeGreaterThan(1000);
  });
});
