/**
 * Estados desde los que un vehículo puede entrar a una orden de venta.
 * `consigned` es una unidad de un tercero: el RPC exige además que su
 * consignación siga vigente y que no exista otra orden abierta.
 */
export const SELLABLE_VEHICLE_STATUSES = ["available", "in_stock", "reserved", "consigned"] as const;

export type SellableVehicleStatus = (typeof SELLABLE_VEHICLE_STATUSES)[number];

export function isSellableVehicleStatus(status: string | null | undefined): status is SellableVehicleStatus {
  return (SELLABLE_VEHICLE_STATUSES as readonly string[]).includes(status ?? "");
}

/** Etiqueta del vehículo en el selector de venta; distingue las unidades de terceros. */
export function saleVehicleLabel(vehicle: {
  stock_no: string;
  make: string;
  model: string;
  year: number | null;
  status: string;
}): string {
  const base = `${vehicle.stock_no} · ${vehicle.make} ${vehicle.model} ${vehicle.year ?? ""}`.trimEnd();
  return vehicle.status === "consigned" ? `${base} · En consignación` : base;
}
