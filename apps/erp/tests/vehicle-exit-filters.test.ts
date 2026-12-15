import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { EXIT_PAGE_SIZES, applyExitFilters, nextDayStart, parseExitFilters, type ExitFilters } from "@/lib/vehicle-exit-filters";

const base: ExitFilters = { q: null, state: "all", reason: null, from: null, to: null, page: 1, size: 10 };
const NOW = "2026-12-11T15:00:00.000Z";

function recorder() {
  const calls: unknown[][] = [];
  const chain: Record<string, (...args: unknown[]) => unknown> = {};
  for (const method of ["is", "not", "or", "lt", "eq", "gte"]) {
    chain[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return chain;
    };
  }
  return { chain: chain as never, calls };
}

describe("tamaños de página", () => {
  it("son los mismos que ofrece el selector de filas de DataTable", () => {
    const source = readFileSync(resolve(__dirname, "../src/components/data-table.tsx"), "utf8");
    const match = /\{\[([\d, ]+)\]\.map\(\(n\)/.exec(source);
    expect(match).not.toBeNull();
    const offered = match![1]!.split(",").map((value) => Number(value.trim()));
    expect([...EXIT_PAGE_SIZES]).toEqual(offered);
  });
});

describe("parseExitFilters", () => {
  it("usa valores por defecto sin parámetros", () => {
    expect(parseExitFilters({})).toEqual(base);
  });

  it("acepta estado, motivo, fechas y paginación válidos", () => {
    expect(parseExitFilters({ state: "overdue", reason: "test_drive", from: "2026-12-01", to: "2026-12-10", page: "3", size: "20", q: "CD-2026" }))
      .toEqual({ q: "CD-2026", state: "overdue", reason: "test_drive", from: "2026-12-01", to: "2026-12-10", page: 3, size: 20 });
  });

  it("acepta todos los tamaños de página que ofrece la tabla y rechaza el resto", () => {
    for (const size of [10, 20, 50, 100]) expect(parseExitFilters({ size: String(size) }).size).toBe(size);
    for (const size of ["25", "5", "0", "101", "abc"]) expect(parseExitFilters({ size }).size).toBe(10);
  });

  it("acepta como filtro los motivos de movimiento interno", () => {
    for (const reason of ["workshop", "paint", "internal_transfer"]) expect(parseExitFilters({ reason }).reason).toBe(reason);
  });

  it("ignora valores inválidos", () => {
    const parsed = parseExitFilters({ state: "x", reason: "y", from: "2026-13-45", to: "hoy", page: "-4", size: "999" });
    expect(parsed).toEqual(base);
  });

  it("intercambia las fechas si vienen invertidas", () => {
    const parsed = parseExitFilters({ from: "2026-12-10", to: "2026-12-01" });
    expect([parsed.from, parsed.to]).toEqual(["2026-12-01", "2026-12-10"]);
  });

  it("limpia la búsqueda de caracteres especiales y la acorta", () => {
    expect(parseExitFilters({ q: "  a,b(c)%  " }).q).toBe("abc");
    expect(parseExitFilters({ q: "x".repeat(200) }).q).toHaveLength(60);
    expect(parseExitFilters({ q: ",,," }).q).toBeNull();
  });

  it("toma el primer valor si un parámetro se repite", () => {
    expect(parseExitFilters({ state: ["voided", "open"] }).state).toBe("voided");
  });
});

describe("nextDayStart", () => {
  it("pasa al día siguiente, también al cambiar de mes y de año", () => {
    expect(nextDayStart("2026-12-10")).toBe("2026-12-11");
    expect(nextDayStart("2026-12-31")).toBe("2027-01-01");
    expect(nextDayStart("2028-02-28")).toBe("2028-02-29");
  });
});

describe("applyExitFilters", () => {
  it("sin filtros no agrega condiciones", () => {
    const { chain, calls } = recorder();
    applyExitFilters(chain, base, NOW);
    expect(calls).toEqual([]);
  });

  it("fuera ahora: sin retorno ni anulación", () => {
    const { chain, calls } = recorder();
    applyExitFilters(chain, { ...base, state: "active" }, NOW);
    expect(calls).toEqual([["is", "returned_at", null], ["is", "voided_at", null]]);
  });

  it("abiertos: sin hora esperada o con hora esperada futura", () => {
    const { chain, calls } = recorder();
    applyExitFilters(chain, { ...base, state: "open" }, NOW);
    expect(calls).toContainEqual(["or", `expected_return_at.is.null,expected_return_at.gte.${NOW}`]);
  });

  it("atrasados: hora esperada vencida", () => {
    const { chain, calls } = recorder();
    applyExitFilters(chain, { ...base, state: "overdue" }, NOW);
    expect(calls).toContainEqual(["lt", "expected_return_at", NOW]);
  });

  it("devueltos y anulados", () => {
    const returned = recorder();
    applyExitFilters(returned.chain, { ...base, state: "returned" }, NOW);
    expect(returned.calls).toEqual([["not", "returned_at", "is", null], ["is", "voided_at", null]]);
    const voided = recorder();
    applyExitFilters(voided.chain, { ...base, state: "voided" }, NOW);
    expect(voided.calls).toEqual([["not", "voided_at", "is", null]]);
  });

  it("motivo y rango de fechas en hora del dealer, con el último día incluido", () => {
    const { chain, calls } = recorder();
    applyExitFilters(chain, { ...base, reason: "delivery", from: "2026-12-01", to: "2026-12-10" }, NOW);
    expect(calls).toEqual([
      ["eq", "reason", "delivery"],
      ["gte", "out_at", "2026-12-01T00:00:00-04:00"],
      ["lt", "out_at", "2026-12-11T00:00:00-04:00"]
    ]);
  });
});
