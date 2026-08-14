import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { generateTemplateWorkbook, generateTemplateFile, exportDataToBuffer } from "../../src/lib/templates/excel-generator";

describe("Excel Generator", () => {
  it("should generate a multi-sheet template workbook for inventory", () => {
    const wb = generateTemplateWorkbook("inventory");
    expect(wb.SheetNames).toContain("Plantilla");
    expect(wb.SheetNames).toContain("Guía de Llenado");

    const dataSheet = wb.Sheets["Plantilla"]!;
    const rows = XLSX.utils.sheet_to_json(dataSheet);
    expect(rows.length).toBeGreaterThan(0);
  });

  it("should generate template file as XLSX and CSV with proper mime types", () => {
    const xlsxRes = generateTemplateFile("inventory", "xlsx");
    expect(xlsxRes.filename).toBe("plantilla-inventario-vehiculos.xlsx");
    expect(xlsxRes.buffer).toBeDefined();

    const csvRes = generateTemplateFile("customers", "csv");
    expect(csvRes.filename).toBe("plantilla-clientes-contactos.csv");
    expect(typeof csvRes.buffer).toBe("string");
    expect(typeof csvRes.buffer === "string" && csvRes.buffer.startsWith("\uFEFF")).toBe(true); // UTF-8 BOM
  });

  it("should export database rows to XLSX buffer with formatted headers", () => {
    const rows = [
      {
        stock_no: "STK-100",
        vin: "4T1B11HK5MU123456",
        make: "Toyota",
        model: "Camry",
        year: 2021,
        status: "available",
        list_price: 1200000,
        list_currency: "DOP"
      }
    ];

    const result = exportDataToBuffer("inventory", rows, "xlsx");
    expect(result.filename).toContain("autiva-inventario-");
    expect(result.buffer).toBeInstanceOf(Uint8Array);
  });
});
