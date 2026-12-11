import { describe, expect, it } from "vitest";
import { MAX_GAP_RANGES, summarizeNcfSequences } from "@/lib/dgii-ncf-sequence";

const b01 = (n: number) => `B01${String(n).padStart(8, "0")}`;
const b02 = (n: number) => `B02${String(n).padStart(8, "0")}`;
const e31 = (n: number) => `E31${String(n).padStart(10, "0")}`;

describe("summarizeNcfSequences", () => {
  it("devuelve un resumen vacío sin comprobantes", () => {
    expect(summarizeNcfSequences([])).toEqual({ types: [], malformed: [] });
  });

  it("un solo comprobante: primero y último iguales, sin huecos", () => {
    const { types } = summarizeNcfSequences([b01(7)]);
    expect(types).toEqual([{
      type: "B01", electronic: false, first: "B0100000007", last: "B0100000007",
      count: 1, missing: 0, gaps: [], gapsTruncated: false, duplicates: 0
    }]);
  });

  it("secuencia continua: sin huecos", () => {
    const { types } = summarizeNcfSequences([b01(1), b01(2), b01(3), b01(4)]);
    expect(types).toHaveLength(1);
    expect(types[0]).toMatchObject({ first: "B0100000001", last: "B0100000004", count: 4, missing: 0, gaps: [] });
  });

  it("un hueco de un solo número", () => {
    const { types } = summarizeNcfSequences([b01(1), b01(2), b01(4)]);
    expect(types[0]).toMatchObject({
      count: 3,
      missing: 1,
      gaps: [{ from: "B0100000003", to: "B0100000003", count: 1 }]
    });
  });

  it("un hueco de varios números consecutivos es un solo tramo", () => {
    const { types } = summarizeNcfSequences([b01(10), b01(14)]);
    expect(types[0]).toMatchObject({
      missing: 3,
      gaps: [{ from: "B0100000011", to: "B0100000013", count: 3 }]
    });
  });

  it("varios huecos separados, ordenados de menor a mayor", () => {
    const { types } = summarizeNcfSequences([b01(20), b01(1), b01(5), b01(6), b01(9)]);
    expect(types[0]).toMatchObject({ first: "B0100000001", last: "B0100000020", count: 5, missing: 15 });
    expect(types[0]!.gaps).toEqual([
      { from: "B0100000002", to: "B0100000004", count: 3 },
      { from: "B0100000007", to: "B0100000008", count: 2 },
      { from: "B0100000010", to: "B0100000019", count: 10 }
    ]);
  });

  it("no depende del orden de entrada", () => {
    const sorted = summarizeNcfSequences([b01(1), b01(2), b01(5)]);
    const shuffled = summarizeNcfSequences([b01(5), b01(1), b01(2)]);
    expect(shuffled).toEqual(sorted);
  });

  it("separa tipos distintos y los ordena por prefijo", () => {
    const { types } = summarizeNcfSequences([b02(3), b01(1), "B1400000002", b02(1), b01(3)]);
    expect(types.map((entry) => entry.type)).toEqual(["B01", "B02", "B14"]);
    expect(types[0]).toMatchObject({ first: "B0100000001", last: "B0100000003", count: 2, missing: 1 });
    expect(types[1]).toMatchObject({ first: "B0200000001", last: "B0200000003", count: 2, missing: 1 });
    expect(types[2]).toMatchObject({ first: "B1400000002", last: "B1400000002", count: 1, missing: 0 });
  });

  it("los huecos de un tipo no se mezclan con los de otro", () => {
    const { types } = summarizeNcfSequences([b01(1), b02(1), b01(2), b02(2)]);
    expect(types.map((entry) => entry.missing)).toEqual([0, 0]);
  });

  it("e-CF: secuencias de 10 dígitos conservan su ancho, aparte de las B de 8", () => {
    const { types, malformed } = summarizeNcfSequences([e31(1), e31(2), e31(5), b01(1), b01(3)]);
    expect(malformed).toEqual([]);
    const ecf = types.find((entry) => entry.type === "E31")!;
    const printed = types.find((entry) => entry.type === "B01")!;
    expect(ecf).toMatchObject({
      electronic: true,
      first: "E310000000001",
      last: "E310000000005",
      count: 3,
      missing: 2,
      gaps: [{ from: "E310000000003", to: "E310000000004", count: 2 }]
    });
    expect(ecf.first).toHaveLength(13);
    expect(printed).toMatchObject({ electronic: false, first: "B0100000001", last: "B0100000003", missing: 1 });
    expect(printed.first).toHaveLength(11);
  });

  it("e-CF de un tipo y B del mismo número de tipo no se confunden (E31 vs B31)", () => {
    const { types } = summarizeNcfSequences(["E310000000001", "B3100000001"]);
    expect(types.map((entry) => entry.type)).toEqual(["B31", "E31"]);
  });

  it("e-CF: números grandes de 10 dígitos se manejan sin perder precisión", () => {
    const { types } = summarizeNcfSequences(["E310000000001", "E319999999999"]);
    expect(types[0]).toMatchObject({ first: "E310000000001", last: "E319999999999", missing: 9_999_999_997 });
    expect(types[0]!.gaps).toEqual([{ from: "E310000000002", to: "E319999999998", count: 9_999_999_997 }]);
  });

  it("separa los NCF mal formados y no los usa para las secuencias", () => {
    const bad = ["B01123", "B010000000A", "b0100000001", "X0100000001", "B0100000001X", "E3100000001", "B011000000001", "", "   "];
    const { types, malformed } = summarizeNcfSequences([b01(1), ...bad, b01(3)]);
    expect(malformed).toEqual(bad);
    expect(types).toHaveLength(1);
    expect(types[0]).toMatchObject({ count: 2, missing: 1 });
  });

  it("un NCF legado de 19 caracteres alfanuméricos se trata como mal formado", () => {
    const { types, malformed } = summarizeNcfSequences(["ABCDEFGHIJ012345678"]);
    expect(types).toEqual([]);
    expect(malformed).toEqual(["ABCDEFGHIJ012345678"]);
  });

  it("ignora espacios alrededor de un NCF válido", () => {
    const { types, malformed } = summarizeNcfSequences([` ${b01(1)} `, b01(2)]);
    expect(malformed).toEqual([]);
    expect(types[0]).toMatchObject({ count: 2, missing: 0 });
  });

  it("los NCF repetidos cuentan una vez y se informan como duplicados", () => {
    const { types } = summarizeNcfSequences([b01(1), b01(2), b01(2), b01(2), b01(4)]);
    expect(types[0]).toMatchObject({ count: 3, duplicates: 2, missing: 1 });
    expect(types[0]!.gaps).toEqual([{ from: "B0100000003", to: "B0100000003", count: 1 }]);
  });

  it("limita los tramos devueltos pero conserva el total faltante", () => {
    const sequences = Array.from({ length: MAX_GAP_RANGES + 10 }, (_, index) => b01(index * 2 + 1));
    const { types } = summarizeNcfSequences(sequences);
    expect(types[0]!.gaps).toHaveLength(MAX_GAP_RANGES);
    expect(types[0]!.gapsTruncated).toBe(true);
    expect(types[0]!.missing).toBe(MAX_GAP_RANGES + 9);
    expect(types[0]!.gaps[0]).toEqual({ from: "B0100000002", to: "B0100000002", count: 1 });
  });

  it("no marca truncado cuando los tramos caben", () => {
    const sequences = Array.from({ length: MAX_GAP_RANGES + 1 }, (_, index) => b01(index * 2 + 1));
    const { types } = summarizeNcfSequences(sequences);
    expect(types[0]!.gaps).toHaveLength(MAX_GAP_RANGES);
    expect(types[0]!.gapsTruncated).toBe(false);
  });
});
