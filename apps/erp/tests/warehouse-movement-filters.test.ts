import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@autiva/database";
import {
  MOVEMENT_DEFAULT_PAGE_SIZE,
  MOVEMENT_PAGE_SIZES,
  MOVEMENT_SEARCH_MAX_LENGTH,
  MOVEMENT_SELECT,
  MOVEMENT_VIN_MAX_LENGTH,
  applyMovementFilters,
  hasActiveMovementFilters,
  lastMovementPage,
  movementFiltersHref,
  movementPageRange,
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

function recorder() {
  const calls: unknown[][] = [];
  const chain: Record<string, (...args: unknown[]) => unknown> = {};
  for (const method of ["eq", "gte", "lt", "or"]) {
    chain[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return chain;
    };
  }
  return { chain: chain as never, calls };
}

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

describe("movementPageRange", () => {
  it("pide exactamente las filas de la página, sin solaparse con la siguiente", () => {
    expect(movementPageRange({ page: 1, size: 20 })).toEqual({ from: 0, to: 19 });
    expect(movementPageRange({ page: 2, size: 20 })).toEqual({ from: 20, to: 39 });
    expect(movementPageRange({ page: 3, size: 100 })).toEqual({ from: 200, to: 299 });
  });
});

describe("lastMovementPage", () => {
  it("calcula la última página con filas", () => {
    expect(lastMovementPage(0, 20)).toBe(1);
    expect(lastMovementPage(20, 20)).toBe(1);
    expect(lastMovementPage(21, 20)).toBe(2);
    expect(lastMovementPage(1001, 100)).toBe(11);
  });
});

describe("movementFiltersHref", () => {
  it("arma la ruta con los filtros limpios y la página indicada", () => {
    const filters = parseMovementFilters({
      q: "faro, izq", vin: "jtd", warehouse: WAREHOUSE, type: "exit", user: USER, part: PART, from: "2026-11-01",
      to: "2026-11-30", page: "99", size: "50", otro: "x"
    });
    const href = movementFiltersHref(filters, 2);
    expect(href.startsWith("/warehouse?")).toBe(true);
    expect(Object.fromEntries(new URLSearchParams(href.slice("/warehouse?".length)))).toEqual({
      part: PART, q: "faro izq", vin: "JTD", warehouse: WAREHOUSE, type: "exit", user: USER, from: "2026-11-01",
      to: "2026-11-30", page: "2", size: "50"
    });
  });

  it("sin filtros solo lleva la paginación, y por defecto conserva la página", () => {
    expect(movementFiltersHref(base)).toBe(`/warehouse?page=1&size=${MOVEMENT_DEFAULT_PAGE_SIZE}`);
    expect(movementFiltersHref({ ...base, page: 4 })).toBe(`/warehouse?page=4&size=${MOVEMENT_DEFAULT_PAGE_SIZE}`);
  });

  it("vuelve a leerse igual", () => {
    const filters = parseMovementFilters({ q: "AB_12.3/4#5+6 ñ", vin: "1HG-CM", type: "reassignment", from: "2026-12-01", page: "3" });
    const href = movementFiltersHref(filters);
    expect(parseMovementFilters(Object.fromEntries(new URLSearchParams(href.slice("/warehouse?".length))))).toEqual(filters);
  });
});

describe("applyMovementFilters", () => {
  it("sin filtros no agrega condiciones", () => {
    const { chain, calls } = recorder();
    applyMovementFilters(chain, base);
    expect(calls).toEqual([]);
  });

  it("pieza, almacén, tipo y usuario son igualdades sobre el movimiento", () => {
    const { chain, calls } = recorder();
    applyMovementFilters(chain, { ...base, partId: PART, warehouseId: WAREHOUSE, type: "exit", userId: USER });
    expect(calls).toEqual([
      ["eq", "part_id", PART],
      ["eq", "warehouse_id", WAREHOUSE],
      ["eq", "movement_type", "exit"],
      ["eq", "performed_by", USER]
    ]);
  });

  it("rango de fechas en hora del dealer, con el último día incluido", () => {
    const { chain, calls } = recorder();
    applyMovementFilters(chain, { ...base, from: "2026-12-01", to: "2026-12-31" });
    expect(calls).toEqual([
      ["gte", "performed_at", "2026-12-01T00:00:00-04:00"],
      ["lt", "performed_at", "2027-01-01T00:00:00-04:00"]
    ]);
  });

  it("un solo extremo del rango aplica solo ese límite", () => {
    const from = recorder();
    applyMovementFilters(from.chain, { ...base, from: "2026-12-01" });
    expect(from.calls).toEqual([["gte", "performed_at", "2026-12-01T00:00:00-04:00"]]);
    const to = recorder();
    applyMovementFilters(to.chain, { ...base, to: "2026-12-01" });
    expect(to.calls).toEqual([["lt", "performed_at", "2026-12-02T00:00:00-04:00"]]);
  });

  it("el VIN busca un fragmento en el original o en el de destino", () => {
    const { chain, calls } = recorder();
    applyMovementFilters(chain, { ...base, vin: "JTDKB20U" });
    expect(calls).toEqual([["or", "original_vin.ilike.%JTDKB20U%,destination_vin.ilike.%JTDKB20U%"]]);
  });

  it("el texto busca en el nombre o el código de la pieza embebida, en un «o» aparte", () => {
    const { chain, calls } = recorder();
    applyMovementFilters(chain, { ...base, q: "81150-0K010", vin: "JTD" });
    expect(calls).toEqual([
      ["or", "original_vin.ilike.%JTD%,destination_vin.ilike.%JTD%"],
      ["or", `name.ilike."%81150-0K010%",part_number.ilike."%81150-0K010%"`, { referencedTable: "warehouse_parts" }]
    ]);
  });

  it("lo que llega de la URL no puede abrir otro filtro dentro del «o»", () => {
    const filters = parseMovementFilters({
      q: `x%",dealer_id.neq."0`, vin: "A%,dealer_id.not.is.null"
    });
    const { chain, calls } = recorder();
    applyMovementFilters(chain, filters);
    expect(calls).toEqual([
      ["or", "original_vin.ilike.%ADEALERIDNOTISNULL%,destination_vin.ilike.%ADEALERIDNOTISNULL%"],
      ["or", `name.ilike."%x dealer_id.neq. 0%",part_number.ilike."%x dealer_id.neq. 0%"`, { referencedTable: "warehouse_parts" }]
    ]);
    for (const [, expression] of calls) {
      // Dos condiciones por «o»: una sola coma, que es la que las separa.
      expect(String(expression).split(",")).toHaveLength(2);
    }
  });
});

describe("consulta del historial tal como sale hacia PostgREST", () => {
  it("filtra la pieza embebida, pide el conteo exacto y solo la página actual", async () => {
    const requests: { query: URLSearchParams; prefer: string | null }[] = [];
    const supabase = createClient<Database>("http://localhost:54321", "anon", {
      global: {
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          requests.push({ query: new URL(String(input)).searchParams, prefer: new Headers(init?.headers).get("Prefer") });
          return new Response("[]", { status: 200, headers: { "content-range": "*/0", "content-type": "application/json" } });
        }
      }
    });
    const filters = parseMovementFilters({ q: "faro 81150-0K.010", vin: "jtd", type: "exit", from: "2026-12-01", to: "2026-12-10", page: "2", size: "50" });
    const range = movementPageRange(filters);
    const { data, count } = await applyMovementFilters(
      supabase.from("warehouse_part_movements").select(MOVEMENT_SELECT, { count: "exact" }).eq("dealer_id", WAREHOUSE),
      filters
    ).order("performed_at", { ascending: false }).order("id", { ascending: true }).range(range.from, range.to);

    // El embebido usa el nombre real de la tabla: si no, el tipo de la fila se infiere como error y esto no compila.
    const partNames: string[] = (data ?? []).map((row) => row.warehouse_parts.name);
    expect(partNames).toEqual([]);
    expect(count).toBe(0);
    expect(requests).toHaveLength(1);
    const { query, prefer } = requests[0]!;
    expect(prefer).toBe("count=exact");
    expect(query.get("select")).toBe(MOVEMENT_SELECT.replaceAll(" ", ""));
    expect(query.get("select")).toContain("warehouse_parts!inner(name,part_number)");
    expect(query.get("warehouse_parts.or")).toBe(`(name.ilike."%faro 81150-0K.010%",part_number.ilike."%faro 81150-0K.010%")`);
    expect(query.get("or")).toBe("(original_vin.ilike.%JTD%,destination_vin.ilike.%JTD%)");
    expect(query.get("movement_type")).toBe("eq.exit");
    expect(query.getAll("performed_at")).toEqual(["gte.2026-12-01T00:00:00-04:00", "lt.2026-12-11T00:00:00-04:00"]);
    expect(query.get("order")).toBe("performed_at.desc,id.asc");
    expect([query.get("offset"), query.get("limit")]).toEqual(["50", "50"]);
  });
});
