/**
 * Búsqueda de vehículos para registrar un conduce de salida: por stock, VIN (completo o un fragmento), marca o modelo.
 * Sin tope de 500: se consulta al servidor mientras se escribe y se devuelven solo los primeros resultados.
 */
export const VEHICLE_SEARCH_LIMIT = 20;

/** Texto de búsqueda seguro para un filtro `ilike` de PostgREST: letras, números, espacios y guion; hasta 60 caracteres. */
export function cleanVehicleSearch(raw: string | null | undefined): string | null {
  return (raw ?? "").replace(/[^\p{L}\p{N} -]/gu, "").trim().slice(0, 60) || null;
}

export interface ExitVehicleCandidate {
  id: string;
  stock_no: string;
  vin: string;
  make: string;
  model: string;
  year: number | null;
  status: string;
}

export interface ExitVehicleOption {
  id: string;
  label: string;
  vin: string;
  /** Ya tiene un conduce abierto: se muestra, pero no se puede elegir. */
  busy: boolean;
}

export function exitVehicleLabel(vehicle: Pick<ExitVehicleCandidate, "stock_no" | "make" | "model" | "year">): string {
  return `${vehicle.stock_no} · ${vehicle.make} ${vehicle.model}${vehicle.year ? ` ${vehicle.year}` : ""}`;
}

export function toExitVehicleOptions(vehicles: readonly ExitVehicleCandidate[], busyIds: ReadonlySet<string>): ExitVehicleOption[] {
  return vehicles.map((vehicle) => ({
    id: vehicle.id,
    label: exitVehicleLabel(vehicle),
    vin: vehicle.vin,
    busy: busyIds.has(vehicle.id)
  }));
}
