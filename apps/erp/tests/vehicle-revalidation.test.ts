import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ revalidatePath: vi.fn() }));

vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { revalidateVehicle } from "@/lib/vehicle-revalidation";

describe("revalidateVehicle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("invalida el detalle del vehículo y la lista de inventario", () => {
    revalidateVehicle("vehicle-1");

    expect(mocks.revalidatePath).toHaveBeenCalledWith("/inventory/vehicle-1");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/inventory");
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(2);
  });
});
