import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  currentDealerId: vi.fn(),
  getUser: vi.fn(),
  profile: { role: "sales", is_active: true } as { role: string; is_active: boolean } | null,
  dealer: { status: "active", setup_completed_at: "2026-01-01" } as { status: string; setup_completed_at: string | null } | null,
  rpc: vi.fn(),
  logEvent: vi.fn()
}));

vi.mock("@autiva/auth", () => ({ currentDealerId: mocks.currentDealerId }));
vi.mock("@/lib/logger", () => ({ logEvent: mocks.logEvent }));
vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({
    auth: { getUser: mocks.getUser },
    rpc: mocks.rpc,
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: table === "profiles" ? mocks.profile : mocks.dealer })
        })
      })
    })
  })
}));

import { withPermission } from "@/lib/server-action";

const DENIED = "Acceso denegado. No tienes permisos para este módulo.";
const run = (wrapped: ReturnType<typeof withPermission>) => wrapped({}, new FormData());

describe("withPermission", () => {
  const action = vi.fn(async () => ({ success: "ok" }));

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.profile = { role: "sales", is_active: true };
    mocks.dealer = { status: "active", setup_completed_at: "2026-01-01" };
    mocks.currentDealerId.mockResolvedValue("dealer-1");
    mocks.getUser.mockResolvedValue({ data: { user: { id: "user-1" } } });
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "has_permission" ? true : false }));
  });

  it("con una clave, pregunta a la base de datos y ejecuta si se concede", async () => {
    const result = await run(withPermission("inventory.create", action));
    expect(mocks.rpc).toHaveBeenCalledWith("has_permission", { p_permission: "inventory.create" });
    expect(action).toHaveBeenCalledWith(expect.any(FormData), "dealer-1", "user-1");
    expect(result).toEqual({ success: "ok" });
  });

  it("con una clave, niega y no ejecuta si la base de datos no la concede", async () => {
    mocks.rpc.mockResolvedValue({ data: false });
    const result = await run(withPermission("inventory.create", action));
    expect(result).toEqual({ error: DENIED });
    expect(action).not.toHaveBeenCalled();
    expect(mocks.logEvent).toHaveBeenCalledWith(
      "warn",
      "action_denied",
      expect.objectContaining({ module: "inventory.create", reason: "missing_permission", role: "sales" })
    );
  });

  it("trata un error del RPC como denegado", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "boom" } });
    const result = await run(withPermission("finance.receipts", action));
    expect(result).toEqual({ error: DENIED });
    expect(action).not.toHaveBeenCalled();
  });

  it("si la función aún no existe en la base de datos, rige el valor por defecto del rol", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "function not found" } });

    mocks.profile = { role: "sales", is_active: true };
    expect(await run(withPermission("inventory.create", action))).toEqual({ success: "ok" });

    action.mockClear();
    mocks.profile = { role: "viewer", is_active: true };
    expect(await run(withPermission("inventory.create", action))).toEqual({ error: DENIED });
    expect(action).not.toHaveBeenCalled();

    mocks.profile = { role: "manager", is_active: true };
    expect(await run(withPermission("inventory.void_exit", action))).toEqual({ success: "ok" });
    mocks.profile = { role: "sales", is_active: true };
    action.mockClear();
    expect(await run(withPermission("inventory.void_exit", action))).toEqual({ error: DENIED });
  });

  it("con el nombre de un módulo, sigue decidiendo por el rol sin llamar al RPC", async () => {
    expect(await run(withPermission("inventory", action))).toEqual({ success: "ok" });
    expect(mocks.rpc).not.toHaveBeenCalled();

    mocks.profile = { role: "viewer", is_active: true };
    action.mockClear();
    expect(await run(withPermission("inventory", action))).toEqual({ error: DENIED });
    expect(action).not.toHaveBeenCalled();
  });

  it("options.roles tiene prioridad sobre la clave", async () => {
    mocks.rpc.mockResolvedValue({ data: true });
    const result = await run(withPermission("inventory.void_exit", action, { roles: ["owner"] }));
    expect(result).toEqual({ error: DENIED });
    expect(mocks.rpc).not.toHaveBeenCalledWith("has_permission", expect.anything());
  });

  it("allowSuperadmin admite al superadmin cuando la clave no se concede", async () => {
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "is_superadmin" }));
    const result = await run(withPermission("ncf.series", action, { allowSuperadmin: true }));
    expect(result).toEqual({ success: "ok" });
    expect(mocks.rpc).toHaveBeenCalledWith("has_permission", { p_permission: "ncf.series" });
    expect(mocks.rpc).toHaveBeenCalledWith("is_superadmin");
  });

  it("no consulta permisos si el usuario está inactivo", async () => {
    mocks.profile = { role: "owner", is_active: false };
    const result = await run(withPermission("inventory.create", action));
    expect(result).toEqual({ error: "Tu usuario o el concesionario está inactivo. Contacta al administrador." });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();
  });

  it("bloquea si el concesionario está suspendido o sin configurar", async () => {
    mocks.dealer = { status: "suspended", setup_completed_at: "2026-01-01" };
    expect(await run(withPermission("inventory.create", action))).toMatchObject({ error: expect.stringContaining("inactivo") });

    mocks.dealer = { status: "active", setup_completed_at: null };
    expect(await run(withPermission("inventory.create", action))).toMatchObject({ error: expect.stringContaining("configuración") });
    expect(action).not.toHaveBeenCalled();
  });

  it("exige concesionario y sesión", async () => {
    mocks.currentDealerId.mockResolvedValue(null);
    expect(await run(withPermission("inventory.create", action))).toEqual({ error: "Sin concesionario" });

    mocks.currentDealerId.mockResolvedValue("dealer-1");
    mocks.getUser.mockResolvedValue({ data: { user: null } });
    expect(await run(withPermission("inventory.create", action))).toEqual({ error: "Sin sesión" });
    expect(action).not.toHaveBeenCalled();
  });
});
