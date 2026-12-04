import { describe, expect, it } from "vitest";
import { readCappedRows, readPaginatedRows, splitIntoChunks } from "@/lib/read-paginated-rows";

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

describe("readCappedRows", () => {
  const source = (total: number) => {
    const all = Array.from({ length: total }, (_, i) => i);
    return async (from: number, to: number) => ({ data: all.slice(from, to + 1), error: null });
  };

  it("devuelve todo sin recorte cuando cabe en el tope", async () => {
    expect(await readCappedRows<number>(source(25), 50, 10)).toEqual({ data: Array.from({ length: 25 }, (_, i) => i), truncated: false });
  });

  it("no marca recorte cuando hay exactamente el tope", async () => {
    const result = await readCappedRows<number>(source(30), 30, 10);
    expect(result.data).toHaveLength(30);
    expect(result.truncated).toBe(false);
  });

  it("recorta al tope y avisa cuando hay más filas", async () => {
    const result = await readCappedRows<number>(source(45), 30, 10);
    expect(result.data).toEqual(Array.from({ length: 30 }, (_, i) => i));
    expect(result.truncated).toBe(true);
  });

  it("propaga el error de lectura", async () => {
    await expect(readCappedRows<number>(async () => ({ data: null, error: { message: "falló" } }), 10)).rejects.toThrow("falló");
  });
});
