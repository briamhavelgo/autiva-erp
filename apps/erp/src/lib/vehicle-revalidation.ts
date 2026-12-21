import { revalidatePath } from "next/cache";

/**
 * Invalida las vistas que muestran un vehículo tras cualquier modificación o
 * agregado (datos, costos, fotos, etapas, salidas, taller, ventas, reservas o
 * consignaciones): su detalle y la lista de inventario.
 */
export function revalidateVehicle(vehicleId: string): void {
  revalidatePath(`/inventory/${vehicleId}`);
  revalidatePath("/inventory");
}
