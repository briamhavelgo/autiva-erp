import { describe, expect, it } from "vitest";
import { paginateRows, readPaginatedRows } from "../src/lib/read-paginated-rows";

describe("readPaginatedRows", () => {
  it("lee todos los resultados en lotes sin truncar la consulta", async () => {
    const rows = Array.from({ length: 5 }, (_, index) => index + 1);
    const ranges: number[][] = [];

    const result = await readPaginatedRows(async (from, to) => {
      ranges.push([from, to]);
      return { data: rows.slice(from, to + 1), error: null };
    }, 2);

    expect(result).toEqual(rows);
    expect(ranges).toEqual([[0, 1], [2, 3], [4, 5]]);
  });

  it("propaga errores de la consulta", async () => {
    await expect(readPaginatedRows(async () => ({ data: null, error: { message: "falló" } })))
      .rejects.toThrow("falló");
  });

  it("acota la página y corrige el índice solicitado", () => {
    expect(paginateRows([1, 2, 3, 4, 5], 2, 2)).toEqual({ rows: [3, 4], page: 2, pageCount: 3 });
    expect(paginateRows([1, 2, 3, 4, 5], 9, 2).rows).toEqual([5]);
  });
});
