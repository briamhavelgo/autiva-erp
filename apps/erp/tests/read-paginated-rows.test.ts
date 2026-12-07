import { describe, expect, it } from "vitest";
import { CXC_STRICT_MAX_ROWS, readCappedRows, readPaginatedRows, splitIntoChunks } from "@/lib/read-paginated-rows";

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

  it("mantiene el contrato legacy: devuelve maxRows + 1 para que 607 traduzca el exceso a 422", async () => {
    const all = Array.from({ length: 50 }, (_, i) => i);
    await expect(readPaginatedRows<number>(async (from, to) => ({ data: all.slice(from, to + 1), error: null }), 10, 20))
      .resolves.toHaveLength(21);
  });

  it("mantiene el límite 65,000 del 607 detectable por su caller legacy", async () => {
    const all = Array.from({ length: 65_001 }, (_, i) => i);
    const rows = await readPaginatedRows<number>((from, to) => Promise.resolve({ data: all.slice(from, to + 1), error: null }), 1000, 65_000);
    expect(rows).toHaveLength(65_001);
  });

  it("propaga el error de la consulta", async () => {
    await expect(readPaginatedRows<number>(async () => ({ data: null, error: { message: "boom" } }), 10, 100)).rejects.toThrow("boom");
  });

  it("mantiene el contrato legacy de respuesta nula sin error", async () => {
    await expect(readPaginatedRows<number>(async () => ({ data: null, error: null }), 10, 100)).resolves.toEqual([]);
  });

  it("falla explícitamente en modo estricto cuando la consulta no entrega datos ni error", async () => {
    await expect(readPaginatedRows<number>(async () => ({ data: null, error: null }), 10, 100, { failOnIncomplete: true }))
      .rejects.toThrow("No se pudo completar la lectura paginada");
  });

  it("modo estricto permite 20,000 filas completas y rechaza la 20,001", async () => {
    const exactLimit = Array.from({ length: 20_000 }, (_, i) => i);
    const overLimit = Array.from({ length: 20_001 }, (_, i) => i);
    const read = (rows: number[]) => (from: number, to: number) =>
      Promise.resolve({ data: rows.slice(from, to + 1), error: null });

    await expect(readPaginatedRows(read(exactLimit), 1000, 20_000, { failOnIncomplete: true })).resolves.toHaveLength(20_000);
    await expect(readPaginatedRows(read(overLimit), 1000, 20_000, { failOnIncomplete: true })).rejects.toThrow("supera el máximo de 20000 filas");
  });

  it("modo estricto enumera 1,000, 1,001 y 20,001 filas con CXC_STRICT_MAX_ROWS y falla al superar el tope duro o en página tardía", async () => {
    const makeReader = (total: number, failOffset?: number) => {
      const all = Array.from({ length: total }, (_, i) => i);
      return async (from: number, to: number) => {
        if (failOffset !== undefined && from >= failOffset) {
          return { data: null, error: { message: "late page error" } };
        }
        return { data: all.slice(from, to + 1), error: null };
      };
    };

    await expect(readPaginatedRows(makeReader(1000), 1000, CXC_STRICT_MAX_ROWS, { failOnIncomplete: true })).resolves.toHaveLength(1000);
    await expect(readPaginatedRows(makeReader(1001), 1000, CXC_STRICT_MAX_ROWS, { failOnIncomplete: true })).resolves.toHaveLength(1001);
    await expect(readPaginatedRows(makeReader(20_001), 1000, CXC_STRICT_MAX_ROWS, { failOnIncomplete: true })).resolves.toHaveLength(20_001);
    await expect(readPaginatedRows(makeReader(2500, 2000), 1000, CXC_STRICT_MAX_ROWS, { failOnIncomplete: true })).rejects.toThrow("late page error");
    await expect(readPaginatedRows(makeReader(CXC_STRICT_MAX_ROWS + 1), 1000, CXC_STRICT_MAX_ROWS, { failOnIncomplete: true }))
      .rejects.toThrow(`supera el máximo de ${CXC_STRICT_MAX_ROWS} filas`);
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

  it("propaga el error de lectura y rechaza respuesta nula sin error", async () => {
    await expect(readCappedRows<number>(async () => ({ data: null, error: { message: "falló" } }), 10)).rejects.toThrow("falló");
    await expect(readCappedRows<number>(async () => ({ data: null, error: null }), 10)).rejects.toThrow("No se pudo completar la lectura paginada");
  });
});
