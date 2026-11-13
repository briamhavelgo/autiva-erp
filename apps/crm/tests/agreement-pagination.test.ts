import { describe, expect, it } from "vitest";
import { paginateRows, readPaginatedRows } from "../src/lib/agreement-pagination";

describe("paginación de acuerdos", () => {
  it("lee todas las páginas aunque existan más filas que el tamaño de lote", async () => {
    const rows = Array.from({ length: 5 }, (_, index) => index + 1);
    const ranges: number[][] = [];

    const result = await readPaginatedRows(async (from, to) => {
      ranges.push([from, to]);
      return { data: rows.slice(from, to + 1), error: null };
    }, 2);

    expect(result).toEqual(rows);
    expect(ranges).toEqual([[0, 1], [2, 3], [4, 5]]);
  });

  it("muestra una página acotada y limita el número solicitado", () => {
    expect(paginateRows([1, 2, 3, 4, 5], 2, 2)).toEqual({
      rows: [3, 4],
      page: 2,
      pageCount: 3
    });
    expect(paginateRows([1, 2, 3, 4, 5], 9, 2).rows).toEqual([5]);
  });
});
