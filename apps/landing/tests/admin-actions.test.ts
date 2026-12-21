import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  revalidatePath: vi.fn(),
  sendInvitationEmail: vi.fn()
}));

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({
    rpc: mocks.rpc,
    auth: { getUser: async () => ({ data: { user: { id: "superadmin-1" } } }) }
  }),
  sendInvitationEmail: mocks.sendInvitationEmail
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { provisionAction } from "@/app/admin/actions";
import { updateDealerAction } from "@/app/admin/dealers/actions";
import { assignUserAction, deleteUserAction, toggleSuperadminAction } from "@/app/admin/users/actions";

const userId = "11111111-1111-4111-8111-111111111111";
const dealerId = "22222222-2222-4222-8222-222222222222";

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

describe("SuperAdmin actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    mocks.sendInvitationEmail.mockResolvedValue({ sent: true });
  });

  it("permite provisionar un dealer pro con invitación al aplicar el RPC admin", async () => {
    mocks.rpc.mockResolvedValue({
      data: { token: "invite-token", email: "owner@example.com", dealer_name: "Dealer Uno" },
      error: null
    });

    const result = await provisionAction({}, form({
      email: "owner@example.com",
      name: "Dealer Uno",
      slug: "dealer-uno",
      plan: "pro"
    }));

    expect(result).toMatchObject({ emailSent: true, inviteUrl: expect.stringContaining("invite-token") });
    expect(mocks.rpc).toHaveBeenCalledWith("admin_provision_dealer", {
      p_email: "owner@example.com",
      p_name: "Dealer Uno",
      p_slug: "dealer-uno",
      p_plan: "pro"
    });
  });

  it("propaga la denegación RPC si un usuario sin rol superadmin intenta provisionar", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "Superadmin requerido" } });
    const result = await provisionAction({}, form({
      email: "owner@example.com",
      name: "Dealer Uno",
      slug: "dealer-uno",
      plan: "pro"
    }));
    expect(result).toEqual({ error: "Superadmin requerido" });
    expect(mocks.sendInvitationEmail).not.toHaveBeenCalled();
  });

  it("actualiza plan y estado del dealer indicado a través del RPC protegido", async () => {
    await expect(updateDealerAction({}, form({ dealer_id: dealerId, plan: "pro", status: "active" })))
      .resolves.toEqual({ success: "Concesionario actualizado" });
    expect(mocks.rpc).toHaveBeenCalledWith("admin_update_dealer", expect.objectContaining({
      p_dealer_id: dealerId,
      p_plan: "pro",
      p_status: "active"
    }));
  });

  it("rechaza la modificación cross-tenant cuando el RPC no autoriza al actor", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "Dealer fuera del alcance del usuario" } });
    await expect(updateDealerAction({}, form({ dealer_id: dealerId, plan: "pro" })))
      .resolves.toEqual({ error: "Dealer fuera del alcance del usuario" });
    expect(mocks.rpc).toHaveBeenCalledWith("admin_update_dealer", expect.objectContaining({ p_dealer_id: dealerId }));
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("permite conceder superadmin mediante RPC admin", async () => {
    await expect(toggleSuperadminAction({}, form({ user_id: userId, active: "on" })))
      .resolves.toEqual({ success: "Superadmin concedido" });
    expect(mocks.rpc).toHaveBeenCalledWith("admin_toggle_superadmin", { p_uid: userId, p_active: true });
  });

  it("elimina usuarios solo mediante el RPC de superadmin", async () => {
    await expect(deleteUserAction({}, form({ user_id: userId }))).resolves.toEqual({ success: "Usuario eliminado" });
    expect(mocks.rpc).toHaveBeenCalledWith("admin_delete_user", { p_uid: userId });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/admin/users");
  });

  it("propaga la denegación al eliminar un usuario sin ser superadmin", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "superadmin required" } });
    await expect(deleteUserAction({}, form({ user_id: userId }))).resolves.toEqual({ error: "superadmin required" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("rechaza un identificador de usuario inválido al eliminar", async () => {
    await expect(deleteUserAction({}, form({ user_id: "no-es-uuid" }))).resolves.toEqual({ error: "Usuario inválido" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("propaga la denegación de asignación de usuario cross-tenant", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "Dealer fuera del alcance del usuario" } });
    const result = await assignUserAction({}, form({
      user_id: userId,
      role: "sales",
      dealer_id: dealerId
    }));
    expect(result).toEqual({ error: "Dealer fuera del alcance del usuario" });
    expect(mocks.rpc).toHaveBeenCalledWith("admin_assign_user", {
      p_uid: userId,
      p_role: "sales",
      p_dealer_id: dealerId
    });
  });
});
