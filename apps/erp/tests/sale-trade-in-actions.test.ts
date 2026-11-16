import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: async () => ({ rpc: mocks.rpc }) }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (form: FormData, dealer: string, actor: string) => Promise<unknown>) =>
    (_previous: unknown, form: FormData) => action(form, "dealer-from-session", "actor-from-session")
}));

import { registerTradeInAction } from "@/app/(dashboard)/sales/[id]/trade-in-actions";

function form() {
  const data = new FormData();
  data.set("order_id", "abcd0000-0000-4000-8000-000000000011");
  data.set("vehicle_id", "abcd0000-0000-4000-8000-000000000031");
  data.set("owner_id", "abcd0000-0000-4000-8000-000000000021");
  data.set("document_id", "abcd0000-0000-4000-8000-000000000041");
  data.set("agreed_value", "125000.50");
  data.set("currency", "DOP");
  data.set("received_at", "2026-11-11");
  return data;
}

describe("registerTradeInAction", () => {
  it("rechaza importes inválidos sin llamar al registro", async () => {
    mocks.rpc.mockClear();
    const data = form();
    data.set("agreed_value", "-10");
    expect(await registerTradeInAction({}, data)).toHaveProperty("error");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("registra mediante el cliente de sesión sin aceptar dealer o actor del formulario", async () => {
    mocks.rpc.mockResolvedValueOnce({ error: null });
    const data = form();
    data.set("dealer_id", "otro-dealer");
    data.set("actor_id", "otro-actor");
    expect(await registerTradeInAction({}, data)).toHaveProperty("success");
    expect(mocks.rpc).toHaveBeenCalledWith("register_sale_trade_in", expect.objectContaining({
      p_sale_order_id: data.get("order_id"), p_vehicle_id: data.get("vehicle_id"), p_agreed_value: 125000.5,
      p_received_at: "2026-11-11T16:00:00.000Z"
    }));
    const args = mocks.rpc.mock.lastCall?.[1];
    expect(args).not.toHaveProperty("p_dealer_id");
    expect(args).not.toHaveProperty("p_actor_id");
  });

  it("propaga el error del registro en lugar de informar éxito", async () => {
    mocks.rpc.mockResolvedValueOnce({ error: { message: "Registro rechazado" } });
    expect(await registerTradeInAction({}, form())).toEqual({ error: "Registro rechazado" });
  });
});
