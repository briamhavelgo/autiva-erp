import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { normalizeHeader, matchHeaderToColumn, parseSpreadsheetBuffer } from "../../src/lib/templates/excel-parser";
import { INVENTORY_COLUMNS, CUSTOMER_COLUMNS } from "../../src/lib/templates/template-definitions";
import { generateTemplateFile } from "../../src/lib/templates/excel-generator";

describe("Excel Parser", () => {
  describe("normalizeHeader & matchHeaderToColumn", () => {
    it("should normalize accents, spaces, and punctuation", () => {
      expect(normalizeHeader("  Número de Chasis  ")).toBe("numero de chasis");
      expect(normalizeHeader("Año / Modelo")).toBe("ano modelo");
      expect(normalizeHeader("Teléfono / Celular (WhatsApp)")).toBe("telefono celular whatsapp");
    });

    it("should match column aliases to definition", () => {
      const vinCol = matchHeaderToColumn("No. Chasis", INVENTORY_COLUMNS);
      expect(vinCol?.key).toBe("vin");

      const makeCol = matchHeaderToColumn("Marca", INVENTORY_COLUMNS);
      expect(makeCol?.key).toBe("make");

      const nameCol = matchHeaderToColumn("Razón Social", CUSTOMER_COLUMNS);
      expect(nameCol?.key).toBe("full_name");
    });
  });

  describe("parseSpreadsheetBuffer", () => {
    it("should parse generated inventory XLSX template correctly with sample rows", () => {
      const { buffer } = generateTemplateFile("inventory", "xlsx");
      const result = parseSpreadsheetBuffer(buffer, "inventory");

      expect(result.type).toBe("inventory");
      expect(result.totalRows).toBeGreaterThan(0);
      expect(result.validRows).toBe(result.totalRows);
      expect(result.invalidRows).toBe(0);
    });

    it("should parse generated customer CSV template correctly", () => {
      const { buffer } = generateTemplateFile("customers", "csv");
      const result = parseSpreadsheetBuffer(buffer, "customers");

      expect(result.type).toBe("customers");
      expect(result.totalRows).toBeGreaterThan(0);
      expect(result.validRows).toBe(result.totalRows);
    });

    it("should detect invalid rows and report specific errors per cell", () => {
      const invalidData = [
        {
          "VIN / Chasis": "123", // too short
          "Marca": "", // missing
          "Modelo": "RAV4",
          "Año": 1800 // out of range
        },
        {
          "VIN / Chasis": "4T1B11HK5MU123456",
          "Marca": "Toyota",
          "Modelo": "Corolla",
          "Año": 2022
        }
      ];

      const ws = XLSX.utils.json_to_sheet(invalidData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Plantilla");
      const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" });

      const result = parseSpreadsheetBuffer(new Uint8Array(buf), "inventory");
      expect(result.totalRows).toBe(2);
      expect(result.validRows).toBe(1);
      expect(result.invalidRows).toBe(1);

      const invalidRow = result.rows.find((r) => !r.isValid);
      expect(invalidRow).toBeDefined();
      expect(invalidRow?.errors["vin"]).toBeDefined();
      expect(invalidRow?.errors["make"]).toBeDefined();
    });
  });
});
