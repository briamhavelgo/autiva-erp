import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  currentDealerId: vi.fn(),
  getUser: vi.fn(),
  hasPermission: true
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@autiva/auth", () => ({ currentDealerId: mocks.currentDealerId, logAudit: vi.fn() }));
vi.mock("@autiva/database", () => ({
  sendInvitationEmail: vi.fn(),
  createSupabaseServerClient: async () => ({
    auth: { getUser: mocks.getUser },
    rpc: (fn: string, args?: unknown) => {
      if (fn === "has_permission") return Promise.resolve({ data: mocks.hasPermission, error: null });
      return mocks.rpc(fn, args);
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: { role: "owner", is_active: true, dealer_id: "dealer-1" } })
        })
      })
    })
  })
}));
vi.mock("@/lib/user-permissions", () => ({ getPermissions: async () => new Set<string>() }));

import { updateUserPermissionsAction } from "@/app/(dashboard)/users/actions";

const userId = "8d4f6c0e-1d36-4a4e-9a52-5f0a8d1f6b11";

function form(fields: Record<string, string | string[]>) {
  const fd = new FormData();
  for (const [name, value] of Object.entries(fields)) for (const v of Array.isArray(value) ? value : [value]) fd.append(name, v);
  return fd;
}

describe("updateUserPermissionsAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hasPermission = true;
    mocks.currentDealerId.mockResolvedValue("dealer-1");
    mocks.getUser.mockResolvedValue({ data: { user: { id: "actor-1" } } });
    mocks.rpc.mockResolvedValue({ data: null, error: null });
  });

  it("envía concesiones, revocaciones y restablecimientos a admin_set_user_permissions", async () => {
    const result = await updateUserPermissionsAction({}, form({
      user_id: userId,
      grant: ["finance.view", "finance.view"],
      revoke: ["sales.cancel"],
      reset: ["inventory.create"]
    }));
    expect(result).toEqual({ success: "Permisos actualizados" });
    expect(mocks.rpc).toHaveBeenCalledWith("admin_set_user_permissions", {
      p_profile_id: userId,
      p_grants: ["finance.view"],
      p_revokes: ["sales.cancel"],
      p_resets: ["inventory.create"]
    });
  });

  it("rechaza claves que no están en el catálogo sin llamar a la base de datos", async () => {
    const result = await updateUserPermissionsAction({}, form({ user_id: userId, grant: ["clave.inventada"] }));
    expect(result.error).toContain("no existe");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rechaza un identificador de usuario inválido", async () => {
    const result = await updateUserPermissionsAction({}, form({ user_id: "no-es-uuid", grant: ["finance.view"] }));
    expect(result).toEqual({ error: "Usuario no encontrado" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("sin cambios no llama a la base de datos", async () => {
    const result = await updateUserPermissionsAction({}, form({ user_id: userId }));
    expect(result.success).toBe("No había cambios que guardar");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("quien no tiene users.manage_permissions no llega al RPC", async () => {
    mocks.hasPermission = false;
    const result = await updateUserPermissionsAction({}, form({ user_id: userId, grant: ["finance.view"] }));
    expect(result.error).toBeTruthy();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("muestra el mensaje de las reglas del RPC y oculta los errores internos", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "42501", message: "No puedes conceder un permiso que no tienes: finance.view" } });
    const denied = await updateUserPermissionsAction({}, form({ user_id: userId, grant: ["finance.view"] }));
    expect(denied.error).toBe("No puedes conceder un permiso que no tienes: finance.view");

    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "XX000", message: "relation foo does not exist" } });
    const internal = await updateUserPermissionsAction({}, form({ user_id: userId, grant: ["finance.view"] }));
    expect(internal.error).toBe("No se pudieron guardar los permisos. Inténtalo de nuevo.");
  });
});
