import { describe, expect, it } from "vitest";
import { buildAccountingCatalogXlsx } from "@/lib/accounting-catalog-xlsx";
import type { CatalogRow } from "@/lib/accounting-catalog-export";

const row: CatalogRow = {
  id: "a", parent_id: null, code: "01.01", name: "Caja", group_key: "asset",
  level: 1, is_postable: true, is_active: true, depth: 0
};

describe("catálogo imprimible: xlsx", () => {
  it("escribe nivel numérico y código como texto", () => {
    const workbook = buildAccountingCatalogXlsx([row]);
    const sheet = workbook.Sheets[workbook.SheetNames[0]!]!;
    expect(workbook.SheetNames).toEqual(["Catálogo de cuentas"]);
    expect(sheet.A4.t).toBe("n");
    expect(sheet.A4.v).toBe(1);
    expect(sheet.B4.t).toBe("s");
    expect(sheet.B4.v).toBe("01.01");
    expect(sheet.E4.v).toBe("Detalle");
  });

  it("conserva códigos solo numéricos como texto", () => {
    const workbook = buildAccountingCatalogXlsx([{ ...row, code: "0101" }]);
    const sheet = workbook.Sheets[workbook.SheetNames[0]!]!;
    expect(sheet.B4.t).toBe("s");
    expect(sheet.B4.v).toBe("0101");
  });

  it("produce una hoja válida sin cuentas", () => {
    const workbook = buildAccountingCatalogXlsx([]);
    const sheet = workbook.Sheets[workbook.SheetNames[0]!]!;
    expect(sheet.A3.v).toBe("Nivel");
    expect(sheet.A4).toBeUndefined();
  });
});
