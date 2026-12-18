export const MAX_VEHICLE_PHOTOS = 12;

/** Valida la cantidad total de fotos de un vehículo. Devuelve el error o `null`. */
export function validateVehiclePhotoBatch(existingCount: number, newCount: number): string | null {
  if (existingCount + newCount > MAX_VEHICLE_PHOTOS) {
    return `Excede el límite máximo de ${MAX_VEHICLE_PHOTOS} fotos por vehículo.`;
  }
  return null;
}
