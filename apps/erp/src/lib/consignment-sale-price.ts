type PricedVehicle = { status: string; list_price: number | null; list_currency: string };
type ConsignmentPrice = { list_price: number | null; agreed_currency: string } | null;

/**
 * Precio de lista con el que se valida una cotización del CRM. En una unidad consignada
 * es el precio pactado con el propietario (consignments.list_price), no el del vehículo;
 * sin consignación vigente o sin precio pactado no hay precio válido.
 */
export function quoteListPrice<T extends PricedVehicle>(vehicle: T, consignment: ConsignmentPrice): T {
  if (vehicle.status !== "consigned") return vehicle;
  return {
    ...vehicle,
    list_price: consignment?.list_price ?? null,
    list_currency: consignment?.agreed_currency ?? vehicle.list_currency
  };
}
