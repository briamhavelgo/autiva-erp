import { beforeEach, describe, expect, it, vi } from "vitest";

const DEALER = "d2d2d2d2-0000-4000-8000-000000000001";
const VEHICLE = "d2d2d2d2-0000-4000-8000-0000000000a1";
const EXIT = "d2d2d2d2-0000-4000-8000-00000000e001";

interface Call { table: string; method: string; args: unknown[] }

const mocks = vi.hoisted(() => ({
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
  results: {} as Record<string, unknown>,
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

/** Cada tabla devuelve el resultado configurado en `mocks.results[tabla.operación]` y registra cada llamada. */
function table(name: string) {
  let operation = "select";
  const chain: Record<string, unknown> = new Proxy({}, {
    get(_target, method: string) {
      if (method === "then") return undefined;
      return (...args: unknown[]) => {
        mocks.calls.push({ table: name, method, args });
        if (method === "insert" || method === "update") operation = method;
        if (method === "maybeSingle" || method === "single") {
          return Promise.resolve(mocks.results[`${name}.${operation}`] ?? { data: null, error: null });
        }
        if (method === "limit" && name === "sale_orders") return Promise.resolve(mocks.results["sale_orders.select"] ?? { data: [], error: null });
        return chain;
      };
    }
  });
  return chain;
}

vi.mock("@autiva/database", () => ({ createSupabaseServerClient: async () => ({ from: table }) }));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ from: table }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit, currentDealerId: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, DEALER, "d2d2d2d2-0000-4000-8000-000000000011")
}));

import { createExitAction, returnExitAction } from "@/app/(dashboard)/inventory/actions";

function form(values: Record<string, string>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(values)) formData.set(key, value);
  return formData;
}

const inserted = (): Record<string, unknown> | undefined =>
  mocks.calls.find((call: Call) => call.table === "vehicle_exits" && call.method === "insert")?.args[0] as Record<string, unknown> | undefined;
const updated = (): Record<string, unknown> | undefined =>
  mocks.calls.find((call: Call) => call.table === "vehicle_exits" && call.method === "update")?.args[0] as Record<string, unknown> | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.calls.length = 0;
  mocks.results = {
    "vehicles.select": { data: { id: VEHICLE, status: "available" }, error: null },
    "vehicle_exits.insert": { data: { id: EXIT, conduce_no: "CD-2026-0001" }, error: null }
  };
});

describe("createExitAction: movimiento interno", () => {
  it("el destino es obligatorio en taller, pintura y traslado interno", async () => {
    for (const reason of ["workshop", "paint", "internal_transfer"]) {
      const result = await createExitAction({}, form({ vehicle_id: VEHICLE, reason, from_location: "Patio" }));
      expect(result).toEqual({ error: expect.stringContaining("destino") });
    }
    expect(inserted()).toBeUndefined();
  });

  it("guarda ubicaciones, personas y condición como texto libre sin espacios sobrantes", async () => {
    const result = await createExitAction({}, form({
      vehicle_id: VEHICLE, reason: "workshop", from_location: " Patio principal ", to_location: " Taller El Rápido ",
      handed_over_by: " Juan Pérez ", received_by: "Luis", condition_out: " Rayón en la puerta "
    }));
    expect(result).toEqual({ success: "Conduce CD-2026-0001 registrado" });
    expect(inserted()).toMatchObject({
      reason: "workshop", from_location: "Patio principal", to_location: "Taller El Rápido",
      handed_over_by: "Juan Pérez", received_by: "Luis", condition_out: "Rayón en la puerta"
    });
  });

  it("deja en null lo que no se indicó y no pide nada más en una prueba de manejo", async () => {
    const result = await createExitAction({}, form({ vehicle_id: VEHICLE, reason: "test_drive", from_location: "  " }));
    expect(result).toEqual({ success: "Conduce CD-2026-0001 registrado" });
    expect(inserted()).toMatchObject({ from_location: null, to_location: null, handed_over_by: null, received_by: null, condition_out: null });
  });

  it("rechaza textos más largos que el límite de la base de datos", async () => {
    const base = { vehicle_id: VEHICLE, reason: "paint", to_location: "Pintura" };
    expect(await createExitAction({}, form({ ...base, to_location: "x".repeat(201) }))).toEqual({ error: expect.stringContaining("200") });
    expect(await createExitAction({}, form({ ...base, handed_over_by: "x".repeat(121) }))).toEqual({ error: expect.stringContaining("120") });
    expect(await createExitAction({}, form({ ...base, condition_out: "x".repeat(1001) }))).toEqual({ error: expect.stringContaining("1,000") });
    expect(inserted()).toBeUndefined();
  });
});

describe("createExitAction: fecha y hora manual de salida", () => {
  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3600000);
  // La hora del dealer es UTC-4 todo el año: se escribe tal como la ve el usuario en el campo datetime-local.
  const asLocal = (date: Date) => new Date(date.getTime() - 4 * 3600000).toISOString().slice(0, 16);

  it("sin fecha, la salida usa la hora de la base de datos", async () => {
    await createExitAction({}, form({ vehicle_id: VEHICLE, reason: "workshop", to_location: "Taller" }));
    expect(inserted()).not.toHaveProperty("out_at");
  });

  it("guarda la fecha indicada a mano como instante UTC", async () => {
    const past = hoursAgo(3);
    const result = await createExitAction({}, form({ vehicle_id: VEHICLE, reason: "workshop", to_location: "Taller", out_at: asLocal(past) }));
    expect(result).toEqual({ success: "Conduce CD-2026-0001 registrado" });
    const saved = new Date(String(inserted()?.out_at)).getTime();
    expect(Math.abs(saved - Math.floor(past.getTime() / 60000) * 60000)).toBeLessThan(1000);
  });

  it("rechaza una salida en el futuro o con formato inválido", async () => {
    const future = new Date(Date.now() + 24 * 3600000);
    expect(await createExitAction({}, form({ vehicle_id: VEHICLE, reason: "workshop", to_location: "Taller", out_at: asLocal(future) })))
      .toEqual({ error: "La fecha y hora de salida no puede estar en el futuro" });
    expect(await createExitAction({}, form({ vehicle_id: VEHICLE, reason: "workshop", to_location: "Taller", out_at: "ayer" })))
      .toEqual({ error: "La fecha y hora de salida no es válida" });
    expect(inserted()).toBeUndefined();
  });

  it("el regreso esperado debe ser posterior a la salida indicada, no a este momento", async () => {
    const out = hoursAgo(5);
    const ok = await createExitAction({}, form({ vehicle_id: VEHICLE, reason: "workshop", to_location: "Taller", out_at: asLocal(out), expected_return_at: asLocal(hoursAgo(2)) }));
    expect(ok).toEqual({ success: "Conduce CD-2026-0001 registrado" });
    mocks.calls.length = 0;
    const bad = await createExitAction({}, form({ vehicle_id: VEHICLE, reason: "workshop", to_location: "Taller", out_at: asLocal(out), expected_return_at: asLocal(hoursAgo(6)) }));
    expect(bad).toEqual({ error: "La hora esperada de regreso debe ser posterior a la salida" });
    expect(inserted()).toBeUndefined();
  });
});

describe("returnExitAction: condición y quién recibió", () => {
  beforeEach(() => {
    mocks.results = {
      "vehicle_exits.select": { data: { odometer_out: 1000, sale_order_id: null }, error: null },
      "vehicle_exits.update": { data: { id: EXIT }, error: null }
    };
  });

  it("guarda la condición al regresar y quién recibió el vehículo", async () => {
    const result = await returnExitAction({}, form({
      exit_id: EXIT, vehicle_id: VEHICLE, odometer_in: "1010", return_condition: " Sin rayón ", return_received_by: " Ana Gómez "
    }));
    expect(result).toEqual({ success: "Vehículo devuelto" });
    expect(updated()).toMatchObject({ odometer_in: 1010, return_condition: "Sin rayón", return_received_by: "Ana Gómez" });
  });

  it("ambos son opcionales", async () => {
    const result = await returnExitAction({}, form({ exit_id: EXIT, vehicle_id: VEHICLE }));
    expect(result).toEqual({ success: "Vehículo devuelto" });
    expect(updated()).toMatchObject({ return_condition: null, return_received_by: null });
  });

  it("sin fecha, el regreso usa la hora actual; con fecha, la indicada", async () => {
    mocks.results["vehicle_exits.select"] = { data: { odometer_out: null, sale_order_id: null, out_at: new Date(Date.now() - 6 * 3600000).toISOString() }, error: null };
    const before = Date.now();
    await returnExitAction({}, form({ exit_id: EXIT, vehicle_id: VEHICLE }));
    expect(new Date(String(updated()?.returned_at)).getTime()).toBeGreaterThanOrEqual(before);
    mocks.calls.length = 0;
    const when = new Date(Date.now() - 2 * 3600000);
    const local = new Date(when.getTime() - 4 * 3600000).toISOString().slice(0, 16);
    await returnExitAction({}, form({ exit_id: EXIT, vehicle_id: VEHICLE, returned_at: local }));
    expect(Math.abs(new Date(String(updated()?.returned_at)).getTime() - Math.floor(when.getTime() / 60000) * 60000)).toBeLessThan(1000);
  });

  it("rechaza un regreso anterior a la salida, en el futuro o inválido", async () => {
    const out = new Date(Date.now() - 3 * 3600000);
    mocks.results["vehicle_exits.select"] = { data: { odometer_out: null, sale_order_id: null, out_at: out.toISOString() }, error: null };
    const local = (date: Date) => new Date(date.getTime() - 4 * 3600000).toISOString().slice(0, 16);
    expect(await returnExitAction({}, form({ exit_id: EXIT, vehicle_id: VEHICLE, returned_at: local(new Date(out.getTime() - 3600000)) })))
      .toEqual({ error: "La fecha y hora de regreso no puede ser anterior a la de salida" });
    expect(await returnExitAction({}, form({ exit_id: EXIT, vehicle_id: VEHICLE, returned_at: local(new Date(Date.now() + 24 * 3600000)) })))
      .toEqual({ error: "La fecha y hora de regreso no puede estar en el futuro" });
    expect(await returnExitAction({}, form({ exit_id: EXIT, vehicle_id: VEHICLE, returned_at: "mañana" })))
      .toEqual({ error: "La fecha y hora de regreso no es válida" });
    expect(updated()).toBeUndefined();
  });

  it("rechaza textos más largos que el límite", async () => {
    expect(await returnExitAction({}, form({ exit_id: EXIT, vehicle_id: VEHICLE, return_received_by: "x".repeat(121) }))).toEqual({ error: expect.stringContaining("120") });
    expect(updated()).toBeUndefined();
  });
});
