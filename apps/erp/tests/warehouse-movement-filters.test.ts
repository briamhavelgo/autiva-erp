import { describe, expect, it } from "vitest";
import {
  MOVEMENT_DEFAULT_PAGE_SIZE,
  MOVEMENT_PAGE_SIZES,
  MOVEMENT_SEARCH_MAX_LENGTH,
  MOVEMENT_VIN_MAX_LENGTH,
  hasActiveMovementFilters,
  parseMovementFilters,
  sanitizeMovementSearch,
  sanitizeMovementVin,
  type MovementFilters
} from "@/lib/warehouse-movement-filters";

const base: MovementFilters = {
  q: null, vin: null, warehouseId: null, type: null, userId: null, partId: null, from: null, to: null, page: 1,
  size: MOVEMENT_DEFAULT_PAGE_SIZE
};
const WAREHOUSE = "e7011111-1111-4111-8111-111111111101";
const USER = "e7011111-1111-4111-8111-111111111201";
const PART = "e7011111-1111-4111-8111-111111111501";

describe("parseMovementFilters", () => {
  it("usa valores por defecto sin parámetros", () => {
    expect(parseMovementFilters({})).toEqual(base);
  });

  it("acepta texto, VIN, almacén, tipo, usuario, pieza, fechas y paginación válidos", () => {
    expect(parseMovementFilters({
      q: "Faro 81150-0K010", vin: "jtdkb20u", warehouse: WAREHOUSE.toUpperCase(), type: "exit", user: USER, part: PART,
      from: "2026-11-01", to: "2026-11-30", page: "4", size: "50"
    })).toEqual({
      q: "Faro 81150-0K010", vin: "JTDKB20U", warehouseId: WAREHOUSE, type: "exit", userId: USER, partId: PART,
      from: "2026-11-01", to: "2026-11-30", page: 4, size: 50
    });
  });

  it("ignora valores inválidos", () => {
    expect(parseMovementFilters({
      q: ",()%*", vin: "  ", warehouse: "almacen", type: "venta", user: "e7011111-1111-4111-8111", part: "pieza",
      from: "2026-13-45", to: "ayer", page: "-4", size: "999"
    })).toEqual(base);
  });

  it("solo ofrece los tamaños de página de la tabla: 10, 20, 50 y 100", () => {
    expect([...MOVEMENT_PAGE_SIZES]).toEqual([10, 20, 50, 100]);
    for (const size of MOVEMENT_PAGE_SIZES) {
      expect(parseMovementFilters({ size: String(size) }).size).toBe(size);
    }
    for (const size of ["25", "0", "500", "20.5", "1e2", "veinte", ""]) {
      expect(parseMovementFilters({ size }).size).toBe(MOVEMENT_DEFAULT_PAGE_SIZE);
    }
  });

  it("cae en la primera página si el número no sirve", () => {
    expect(parseMovementFilters({ page: "3" }).page).toBe(3);
    for (const page of ["0", "-2", "1.5", "abc", "1234567", "1e3", ""]) {
      expect(parseMovementFilters({ page }).page).toBe(1);
    }
  });

  it("exige fechas ISO que existan en el calendario", () => {
    expect(parseMovementFilters({ from: "2028-02-29" }).from).toBe("2028-02-29");
    for (const value of ["2026-02-30", "2027-02-29", "26-11-01", "2026/11/01", "2026-11-01T00:00:00Z", "0000-01-01", "9999-12-31"]) {
      expect(parseMovementFilters({ from: value, to: value })).toEqual(base);
    }
  });

  it("intercambia las fechas si vienen invertidas", () => {
    const parsed = parseMovementFilters({ from: "2026-12-10", to: "2026-12-01" });
    expect([parsed.from, parsed.to]).toEqual(["2026-12-01", "2026-12-10"]);
  });

  it("acepta un solo extremo del rango", () => {
    expect(parseMovementFilters({ from: "2026-12-01" })).toEqual({ ...base, from: "2026-12-01" });
    expect(parseMovementFilters({ to: "2026-12-10" })).toEqual({ ...base, to: "2026-12-10" });
  });

  it("toma el primer valor si un parámetro se repite", () => {
    expect(parseMovementFilters({ type: ["entry", "exit"], q: ["faro", "puerta"] })).toEqual({ ...base, type: "entry", q: "faro" });
  });
});

describe("sanitizeMovementSearch", () => {
  it("quita los caracteres que rompen los filtros de PostgREST", () => {
    expect(sanitizeMovementSearch("  a,b(c)%d*e\\f\"g'h  ")).toBe("a b c d e f g h");
    expect(sanitizeMovementSearch("faro{izq}:<1>;`x`")).toBe("faro izq 1 x");
    expect(sanitizeMovementSearch(",,,")).toBeNull();
    expect(sanitizeMovementSearch("")).toBeNull();
  });

  it("conserva acentos y la puntuación habitual de un código de pieza", () => {
    expect(sanitizeMovementSearch("Bómper trasero ñ")).toBe("Bómper trasero ñ");
    expect(sanitizeMovementSearch("81150-0K010")).toBe("81150-0K010");
    expect(sanitizeMovementSearch("AB_12.3/4#5+6")).toBe("AB_12.3/4#5+6");
  });

  it("une los espacios repetidos y acorta el texto", () => {
    expect(sanitizeMovementSearch("faro \t  delantero\n izquierdo")).toBe("faro delantero izquierdo");
    expect(sanitizeMovementSearch("x".repeat(300))).toHaveLength(MOVEMENT_SEARCH_MAX_LENGTH);
    expect(sanitizeMovementSearch(`${"x".repeat(MOVEMENT_SEARCH_MAX_LENGTH - 1)} y`)).toBe("x".repeat(MOVEMENT_SEARCH_MAX_LENGTH - 1));
  });
});

describe("sanitizeMovementVin", () => {
  it("normaliza como la base: mayúsculas, sin espacios y solo letras, números y guiones", () => {
    expect(sanitizeMovementVin(" jtd kb20u-4 ")).toBe("JTDKB20U-4");
    expect(sanitizeMovementVin("1HG%,(CM)*'\"\\82")).toBe("1HGCM82");
    expect(sanitizeMovementVin("ñ_.")).toBeNull();
  });

  it("acorta el fragmento al largo máximo de un VIN", () => {
    expect(sanitizeMovementVin("A".repeat(200))).toHaveLength(MOVEMENT_VIN_MAX_LENGTH);
  });
});

describe("hasActiveMovementFilters", () => {
  it("no cuenta la paginación ni la pieza como filtros", () => {
    expect(hasActiveMovementFilters(base)).toBe(false);
    expect(hasActiveMovementFilters({ ...base, page: 3, size: 100, partId: PART })).toBe(false);
  });

  it("detecta cada filtro por separado", () => {
    const each: Partial<MovementFilters>[] = [
      { q: "faro" }, { vin: "JTD" }, { warehouseId: WAREHOUSE }, { type: "entry" }, { userId: USER }, { from: "2026-12-01" },
      { to: "2026-12-10" }
    ];
    for (const patch of each) {
      expect(hasActiveMovementFilters({ ...base, ...patch })).toBe(true);
    }
  });
});
