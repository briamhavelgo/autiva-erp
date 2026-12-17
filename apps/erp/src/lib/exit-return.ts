import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@autiva/database";
import { dealerLocalToIso } from "@/lib/sale-delivery";
import { EXIT_TEXT_LIMITS, cleanExitText, exitDateTimeError, exitTextLengthError, isFuelLevel, odometerReturnError } from "@/lib/vehicle-exits";

/** Datos del formulario de devolución de un conduce, ya validados. */
export interface ExitReturnInput {
  exitId: string;
  vehicleId: string;
  odometerIn: number | null;
  fuelIn: string | null;
  returnNotes: string | null;
  /** Fecha de regreso escrita a mano (ISO); `null` es «ahora». */
  returnedAtManual: string | null;
  returnCondition: string | null;
  returnReceivedBy: string | null;
}

function nullable(value: string): string | null {
  return value === "" ? null : value;
}

/** Lee y valida el formulario de devolución. Los mensajes y su orden son los que ya veía el usuario. */
export function parseExitReturnForm(formData: FormData): { ok: true; value: ExitReturnInput } | { ok: false; error: string } {
  const exitId = String(formData.get("exit_id"));
  const vehicleId = String(formData.get("vehicle_id"));
  const odometerRaw = String(formData.get("odometer_in") ?? "").trim();
  const odometerIn = odometerRaw === "" ? null : Number(odometerRaw);
  if (odometerIn !== null && (!Number.isInteger(odometerIn) || odometerIn < 0 || odometerIn > 10000000)) {
    return { ok: false, error: "El kilometraje de regreso no es válido" };
  }
  const fuelIn = nullable(String(formData.get("fuel_in") ?? "").trim());
  if (fuelIn && !isFuelLevel(fuelIn)) return { ok: false, error: "Nivel de combustible no válido" };
  const returnNotes = nullable(String(formData.get("return_notes") ?? "").trim());
  // Fecha y hora de regreso: vacía es «ahora»; indicada a mano permite registrar un regreso que ya ocurrió.
  const returnedAtRaw = String(formData.get("returned_at") ?? "").trim();
  const returnedAtManual = returnedAtRaw ? dealerLocalToIso(returnedAtRaw) : null;
  if (returnedAtRaw && !returnedAtManual) return { ok: false, error: "La fecha y hora de regreso no es válida" };
  if (returnNotes && returnNotes.length > 1000) return { ok: false, error: "Las notas no pueden superar 1000 caracteres" };
  // Condición al regresar y quién recibió el vehículo: texto libre y opcional.
  const returnCondition = cleanExitText(String(formData.get("return_condition") ?? ""));
  const returnReceivedBy = cleanExitText(String(formData.get("return_received_by") ?? ""));
  const textError = exitTextLengthError("La condición de regreso", returnCondition, EXIT_TEXT_LIMITS.condition)
    ?? exitTextLengthError("Quien recibió el vehículo", returnReceivedBy, EXIT_TEXT_LIMITS.person);
  if (textError) return { ok: false, error: textError };
  return { ok: true, value: { exitId, vehicleId, odometerIn, fuelIn, returnNotes, returnedAtManual, returnCondition, returnReceivedBy } };
}

type Client = SupabaseClient<Database>;

/**
 * Marca un conduce como devuelto. Con `onlyReasons` solo cierra conduces de esos motivos (el taller no cierra
 * pruebas de manejo ni entregas). Devuelve el mensaje de error o `null` si se cerró.
 */
export async function closeVehicleExit(
  supabase: Client,
  dealerId: string,
  input: ExitReturnInput,
  options: { onlyReasons?: readonly string[] } = {}
): Promise<string | null> {
  const { data: current } = await supabase
    .from("vehicle_exits")
    .select("odometer_out, sale_order_id, out_at, reason")
    .eq("id", input.exitId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!current) return "El conduce no existe.";
  if (options.onlyReasons && !options.onlyReasons.includes(current.reason)) return "Este conduce no es de un taller.";
  if (current.sale_order_id) return "Este conduce se cierra al autorizar la entrega de la venta. Si se hizo por error, anúlalo.";
  const odometerError = odometerReturnError(current.odometer_out, input.odometerIn);
  if (odometerError) return odometerError;
  const returnedAt = input.returnedAtManual ?? new Date().toISOString();
  const returnedAtError = input.returnedAtManual ? exitDateTimeError("regreso", input.returnedAtManual, new Date(), current.out_at) : null;
  if (returnedAtError) return returnedAtError;

  const { data: updated, error } = await supabase
    .from("vehicle_exits")
    .update({
      returned_at: returnedAt,
      odometer_in: input.odometerIn,
      fuel_in: input.fuelIn,
      return_notes: input.returnNotes,
      return_condition: input.returnCondition,
      return_received_by: input.returnReceivedBy
    })
    .eq("id", input.exitId)
    .eq("dealer_id", dealerId)
    .is("returned_at", null)
    .is("voided_at", null)
    .select("id")
    .maybeSingle();
  if (error) return error.message;
  if (!updated) return "El conduce no existe, ya fue devuelto o está anulado.";
  return null;
}
