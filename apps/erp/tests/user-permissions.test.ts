import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), getSession: vi.fn() }));

vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  // Sin caché por solicitud: cada prueba debe leer de nuevo.
  cache: <T extends (...args: never[]) => unknown>(fn: T) => fn
}));
vi.mock("@autiva/auth", () => ({ getSession: mocks.getSession }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: async () => ({ rpc: mocks.rpc }) }));

import { getPermissionList, getPermissions } from "@/lib/user-permissions";

describe("getPermissions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSession.mockResolvedValue({ profile: { role: "finance", is_active: true } });
  });

  it("devuelve lo que calcula my_permissions e ignora claves desconocidas", async () => {
    mocks.rpc.mockResolvedValue({ data: ["finance.view", "finance.receipts", "clave.inventada"], error: null });
    const permissions = await getPermissions();
    expect([...permissions].sort()).toEqual(["finance.receipts", "finance.view"]);
    expect(mocks.rpc).toHaveBeenCalledWith("my_permissions");
    expect(mocks.getSession).not.toHaveBeenCalled();
  });

  it("un usuario con todo revocado recibe un conjunto vacío, sin caer al rol", async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null });
    expect((await getPermissions()).size).toBe(0);
  });

  it.each([["PGRST202"], ["42883"]])("si la función no existe (%s) usa los valores por defecto del rol", async (code) => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code, message: "missing" } });
    const permissions = await getPermissions();
    expect(permissions.has("finance.view")).toBe(true);
    expect(permissions.has("accounting.view")).toBe(true);
    expect(permissions.has("users.manage")).toBe(false);
  });

  it("si la función no existe y el usuario está inactivo, no concede nada", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    mocks.getSession.mockResolvedValue({ profile: { role: "owner", is_active: false } });
    expect((await getPermissions()).size).toBe(0);
  });

  it("cualquier otro error niega todo", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "boom" } });
    expect((await getPermissions()).size).toBe(0);
    expect(mocks.getSession).not.toHaveBeenCalled();
  });

  it("getPermissionList devuelve la lista ordenada para los componentes cliente", async () => {
    mocks.rpc.mockResolvedValue({ data: ["sales.view", "finance.view"], error: null });
    expect(await getPermissionList()).toEqual(["finance.view", "sales.view"]);
  });
});
