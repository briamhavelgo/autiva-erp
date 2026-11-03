import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import { QuotePdf } from "../src/lib/quote-pdf";

describe("commercial quote PDF", () => {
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
