import { describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import { ConducePdf, type ConducePdfProps } from "@/lib/conduce-pdf";
import { conduceControlLines, conduceDateParts, conduceObservations, conduceReturnLines } from "@/lib/conduce-pdf-data";
import { PDFParse } from "pdf-parse";

const base: ConducePdfProps = {
  dealer: { name: "El Tanque Motors", legalName: "El Tanque Motors SRL", rnc: "1-19-01759-2", address: "Bávaro, Higüey", phone: "809-466-1109", logoUrl: null },
  conduceNo: "CD-2026-0007",
  date: conduceDateParts("2026-12-11T15:00:00.000Z"),
  markedOperation: "other",
  customerName: "Soraini María Martínez",
  customerPhone: "(809) 785-7751",
  vehicle: { type: "Jeep", make: "Kia", model: "Sportage LX", vin: "KNDPM36AC2M7916334", year: "2021", color: "Negro", engine: "", plate: "" },
  observations: conduceObservations("test_drive", "Salida de prueba"),
  control: conduceControlLines({ driver_name: "Juan Pérez", driver_license: "001-0000000-1", odometer_out: 12500, fuel_out: "half", expected_return_at: "2026-12-11T20:00:00.000Z" }),
  deliveredBy: "Starlin Paulino",
  voided: false
};

describe("ConducePdf", () => {
  it("genera un PDF válido de una sola página", async () => {
    const buffer = await renderToBuffer(<ConducePdf {...base} />);
    expect(buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    const pages = buffer.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? [];
    expect(pages).toHaveLength(1);
  });

  it("genera el conduce de un traslado interno sin datos de cliente ni cláusula de riesgos", async () => {
    const buffer = await renderToBuffer(
      <ConducePdf
        {...base}
        internalMove
        customerName=""
        customerPhone=""
        observations={conduceObservations("workshop", "Cambio de aceite", null, "Rayón en la puerta")}
        control={conduceControlLines({ driver_name: null, driver_license: null, odometer_out: 12500, fuel_out: "half", expected_return_at: null, from_location: "Patio", to_location: "Taller El Rápido" })}
        deliveredBy="Juan Pérez"
        receivedBy="Luis"
      />
    );
    expect(buffer.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(buffer.length).toBeGreaterThan(1000);
  });

  it("genera también el conduce anulado y sin fecha ni cliente", async () => {
    const buffer = await renderToBuffer(<ConducePdf {...base} voided date={null} customerName="" deliveredBy={null} />);
    expect(buffer.length).toBeGreaterThan(1000);
  });

  it("imprime la sección de regreso cuando el conduce fue devuelto", async () => {
    const buffer = await renderToBuffer(
      <ConducePdf
        {...base}
        internalMove
        customerName=""
        customerPhone=""
        control={conduceControlLines({ driver_name: null, driver_license: null, odometer_out: 34500, fuel_out: "three_quarters", expected_return_at: null, from_location: "Sede Principal", to_location: "Taller Oriental" })}
        returnLines={conduceReturnLines({
          returned_at: "2026-12-16T15:45:00.000Z",
          odometer_out: 34500,
          odometer_in: 34560,
          fuel_in: "half",
          return_received_by: "Olga Owner",
          return_condition: "Sin novedades; regresa limpio y sin golpes",
          return_notes: "Regresó a Sede Principal"
        })}
        deliveredBy="Olga Owner"
        receivedBy="Encargado Taller Oriental"
      />
    );
    const parser = new PDFParse({ data: buffer });
    try {
      const extracted = await parser.getText();
      const text = extracted.text.replace(/(?<=[A-Za-z])-\s+(?=[A-Za-z])/g, "").replace(/\s+/g, " ");
      expect(extracted.pages.length).toBe(1);
      expect(text).toContain("REGRESO");
      expect(text).toContain("RECIBIDO POR");
      expect(text).toContain("Olga Owner");
      expect(text).toContain("Sin novedades");
      expect(text).toContain("60 km recorridos");
    } finally {
      await parser.destroy();
    }
  });
});
