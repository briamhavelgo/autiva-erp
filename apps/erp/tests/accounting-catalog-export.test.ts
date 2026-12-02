import { describe, expect, it } from "vitest";
import { buildCatalogRows, parseCatalogStatus, type CatalogAccount } from "@/lib/accounting-catalog-export";

const account = (over: Partial<CatalogAccount> & Pick<CatalogAccount, "id" | "code">): CatalogAccount => ({
  parent_id: null, name: over.code, group_key: "asset", level: 1, is_postable: true, is_active: true, ...over
});

describe("catálogo imprimible: modelo", () => {
  it("ordena hermanos por código numérico y aplana en preorden", () => {
    const rows = buildCatalogRows([
      account({ id: "b", code: "1.2", parent_id: "a" }),
      account({ id: "a", code: "1" }),
      account({ id: "c", code: "1.10", parent_id: "a" }),
      account({ id: "d", code: "1.1", parent_id: "a" })
    ], "all");
    expect(rows.map((row) => [row.code, row.depth])).toEqual([
      ["1", 0], ["1.1", 1], ["1.2", 1], ["1.10", 1]
    ]);
  });

  it("con 'active' omite inactivas y sube al hijo activo huérfano a raíz", () => {
    const rows = buildCatalogRows([
      account({ id: "p", code: "2", is_active: false }),
      account({ id: "h", code: "2.01", parent_id: "p", is_active: true }),
      account({ id: "x", code: "3", is_active: false })
    ], "active");
    expect(rows.map((row) => [row.code, row.depth])).toEqual([["2.01", 0]]);
  });

  it("parseCatalogStatus solo acepta 'active' y conserva códigos como texto", () => {
    expect(parseCatalogStatus("active")).toBe("active");
    expect(parseCatalogStatus("todas")).toBe("all");
    expect(parseCatalogStatus(null)).toBe("all");
    const [row] = buildCatalogRows([account({ id: "z", code: "01.01" })], "all");
    expect(row?.code).toBe("01.01");
  });

  it("desempata por id cuando dos códigos son iguales", () => {
    const rows = buildCatalogRows([
      account({ id: "b", code: "1.1" }),
      account({ id: "a", code: "1.1" })
    ], "all");
    expect(rows.map((row) => row.id)).toEqual(["a", "b"]);
  });

  it("no entra en bucle si hubiera un ciclo defensivo", () => {
    const rows = buildCatalogRows([
      account({ id: "a", code: "9", parent_id: "b" }),
      account({ id: "b", code: "8", parent_id: "a" })
    ], "all");
    expect(rows).toHaveLength(2);
  });
});
