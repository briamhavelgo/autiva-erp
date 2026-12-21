import { beforeEach, describe, expect, it, vi } from "vitest";

const openExitRows: unknown[] = [];
const revalidate = vi.hoisted(() => ({ revalidatePath: vi.fn() }));

vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => unknown) =>
    (_prev: unknown, formData: FormData) => action(formData, "dealer-1", "user-1")
}));
vi.mock("next/cache", () => ({ revalidatePath: revalidate.revalidatePath }));
vi.mock("@autiva/auth", () => ({ logAudit: vi.fn(), currentDealerId: vi.fn() }));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));
vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => {
    const builder: Record<string, unknown> = {};
    for (const name of ["select", "eq", "is", "order", "limit", "in"]) builder[name] = () => builder;
    builder.then = (resolve: (value: unknown) => void) => resolve({ data: openExitRows, error: null });
    return { rpc: async () => ({ data: "res-1", error: null }), from: () => builder };
  }
}));

import { createReservationAction } from "@/app/(dashboard)/sales/reservations/actions";

const vehicleId = "11111111-1111-4111-8111-111111111111";

function reservationForm(): FormData {
  const form = new FormData();
  form.set("vehicle_id", vehicleId);
  form.set("allied_dealer_id", "22222222-2222-4222-8222-222222222222");
  form.set("responsible_id", "33333333-3333-4333-8333-333333333333");
  form.set("expires_on", "2099-01-01");
  return form;
}

describe("createReservationAction: aviso de vehículo fuera", () => {
  beforeEach(() => {
    openExitRows.length = 0;
    vi.clearAllMocks();
  });

  it("reserva sin aviso si el vehículo no tiene conduce abierto", async () => {
    const result = await createReservationAction({}, reservationForm());
    expect(result).toEqual({ success: "Reserva registrada" });
  });

  it("reserva igual, pero avisa cuando el vehículo está fuera", async () => {
    openExitRows.push({
      id: "e1", vehicle_id: vehicleId, conduce_no: "CD-2026-0007", reason: "external",
      customer_name: "Taller Central", driver_name: "Juan Díaz", out_at: "2026-12-11T15:00:00Z", expected_return_at: null
    });
    const result = await createReservationAction({}, reservationForm());
    expect(result.error).toBeUndefined();
    expect(result.success).toBe("Reserva registrada");
    expect(result.warning).toContain("CD-2026-0007");
    expect(result.warning).toContain("Taller Central");
  });

  it("refresca el detalle del vehículo reservado y la lista de inventario", async () => {
    await createReservationAction({}, reservationForm());

    expect(revalidate.revalidatePath).toHaveBeenCalledWith(`/inventory/${vehicleId}`);
    expect(revalidate.revalidatePath).toHaveBeenCalledWith("/inventory");
  });
});
