/**
 * El comprobante B17 (pago al exterior) solo se emite desde el expediente 609, porque la base lo
 * exige ligado al pago que lo origina. Registrarlo a mano en el 606 terminaba en un error de la base.
 */
export const MANUAL_B17_ERROR = "El comprobante B17 no se registra a mano: se emite desde el expediente 609 (Pagos al exterior) y entra solo al 606.";

export function manualSupplierDocumentNcfError(ncf: string): string | null {
  return ncf.trim().toUpperCase().startsWith("B17") ? MANUAL_B17_ERROR : null;
}
