import { describe, expect, it } from "vitest";
import { readPaginatedRows, splitIntoChunks } from "@/lib/read-paginated-rows";

describe("splitIntoChunks", () => {
  it("parte en bloques del tamaño indicado", () => {
    expect(splitIntoChunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("rechaza tamaños inválidos", () => {
    expect(() => splitIntoChunks([1], 0)).toThrow();
  });
});

describe("readPaginatedRows", () => {
  it("lee páginas hasta agotar los datos", async () => {
    const all = Array.from({ length: 25 }, (_, i) => i);
    const seen: Array<[number, number]> = [];
    const rows = await readPaginatedRows<number>(async (from, to) => {
      seen.push([from, to]);
      return { data: all.slice(from, to + 1), error: null };
    }, 10, 100);
    expect(rows).toEqual(all);
    expect(seen).toEqual([[0, 9], [10, 19], [20, 29]]);
  });

  it("se detiene en maxRows y detecta el exceso", async () => {
    const all = Array.from({ length: 50 }, (_, i) => i);
    const rows = await readPaginatedRows<number>(async (from, to) => ({ data: all.slice(from, to + 1), error: null }), 10, 20);
    expect(rows).toHaveLength(21);
  });

  it("propaga el error de la consulta", async () => {
    await expect(readPaginatedRows<number>(async () => ({ data: null, error: { message: "boom" } }), 10, 100)).rejects.toThrow("boom");
  });
});
