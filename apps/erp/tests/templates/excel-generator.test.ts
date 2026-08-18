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

  it("should export all 20 inventory vehicle fields without omitting technical and cost data", () => {
    const fullVehicleRow = [
      {
        stock_no: "STK-2026-999",
        vin: "4T1B11HK5MU123456",
        make: "Toyota",
        model: "RAV4 Limited",
        year: 2023,
        color: "Blanco Perla",
        mileage: 15000,
        engine: "2.5L Hybrid",
        transmission: "eCVT",
        status: "available",
        source: "auction",
        lot_number: "88991122",
        purchase_price: 24500,
        purchase_currency: "USD",
        cif_usd: 25200,
        co2_g_km: 115,
        list_price: 2150000,
        list_currency: "DOP",
        location: "Bahía Principal A-1",
        description: "Garantía de fábrica activa, techo panorámico, interiores en piel."
      }
    ];

    const result = exportDataToBuffer("inventory", fullVehicleRow, "xlsx");
    expect(result.filename).toContain("autiva-inventario-");

    const wb = XLSX.read(result.buffer, { type: "array" });
    const sheet = wb.Sheets["Vehiculos"]!;
    const parsed = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

    expect(parsed.length).toBe(1);
    const row = parsed[0]!;
    expect(row["Motor"]).toBe("2.5L Hybrid");
    expect(row["Transmisión"]).toBe("eCVT");
    expect(row["Origen"]).toBe("auction");
    expect(row["No. Lote Subasta"]).toBe("88991122");
    expect(row["Precio Compra"]).toBe(24500);
    expect(row["Moneda Compra"]).toBe("USD");
    expect(row["Valor CIF (USD)"]).toBe(25200);
    expect(row["Emisión CO2 (g/km)"]).toBe(115);
    expect(row["Ubicación en Patio"]).toBe("Bahía Principal A-1");
    expect(row["Descripción / Notas"]).toBe("Garantía de fábrica activa, techo panorámico, interiores en piel.");
  });

  it("should export customer address, notes and decrypted rnc without loss", () => {
    const fullCustomerRow = [
      {
        full_name: "Inversiones Santana SAS",
        is_company: true,
        cedula: null,
        rnc: "101000007",
        email: "contacto@santana.do",
        phone: "8095551234",
        address: "Av. Abraham Lincoln #100, Santo Domingo",
        notes: "Cliente VIP corporativo con línea de crédito aprobada."
      }
    ];

    const result = exportDataToBuffer("customers", fullCustomerRow, "xlsx");
    expect(result.filename).toContain("autiva-clientes-");

    const wb = XLSX.read(result.buffer, { type: "array" });
    const sheet = wb.Sheets["Clientes"]!;
    const parsed = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet);

    expect(parsed.length).toBe(1);
    const row = parsed[0]!;
    expect(row["Nombre Completo / Razón Social"]).toBe("Inversiones Santana SAS");
    expect(row["Tipo (Persona / Empresa)"]).toBe("Empresa");
    expect(row["RNC (9 dígitos)"]).toBe("101000007");
    expect(row["Dirección"]).toBe("Av. Abraham Lincoln #100, Santo Domingo");
    expect(row["Notas / Perfil Comercial"]).toBe("Cliente VIP corporativo con línea de crédito aprobada.");
  });
});
