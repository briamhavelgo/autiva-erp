import { describe, expect, it, vi } from "vitest";
import { loadYearCloseResultAccountOptions, yearCloseAccountLabel } from "../src/lib/accounting-year-close-options";

describe("opciones para cuenta de cierre anual", () => {
  it("excluye cualquier cuenta con hijos, incluso al superar una página PostgREST", async () => {
    const accounts = [
      { id: "000-parent", code: "3000", name: "Patrimonio padre", parent_id: null, type: "equity", is_active: true, is_postable: true },
      ...Array.from({ length: 999 }, (_, index) => ({
        id: `account-${String(index).padStart(4, "0")}`,
        code: String(index),
        name: "Cuenta",
        parent_id: null,
        type: "asset",
        is_active: false,
        is_postable: false
      })),
      { id: "zzz-child", code: "3001", name: "Hija inactiva de ingresos", parent_id: "000-parent", type: "income", is_active: false, is_postable: false },
      { id: "zzzz-valid", code: "3900", name: "Resultado acumulado", parent_id: null, type: "equity", is_active: true, is_postable: true }
    ];
    const ranges: Array<[number, number]> = [];
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      range: vi.fn(async (from: number, to: number) => {
        ranges.push([from, to]);
        return { data: accounts.slice(from, to + 1), error: null };
      })
    };
    const supabase = { from: () => query };

    const options = await loadYearCloseResultAccountOptions(supabase as never, "dealer-1");

    expect(ranges).toHaveLength(2);
    expect(options.map(({ id }) => id)).toEqual(["zzzz-valid"]);
  });
});

describe("etiqueta de la cuenta de cierre anual", () => {
  const options = [{ id: "uuid-1", code: "3101", name: "Resultados acumulados" }];

  it("muestra código y nombre en lugar del identificador", () => {
    expect(yearCloseAccountLabel(options, "uuid-1")).toBe("3101 · Resultados acumulados");
  });

  it("devuelve null si no hay cuenta o no está entre las opciones válidas", () => {
    expect(yearCloseAccountLabel(options, null)).toBeNull();
    expect(yearCloseAccountLabel(options, undefined)).toBeNull();
    expect(yearCloseAccountLabel(options, "uuid-otro")).toBeNull();
  });
});
