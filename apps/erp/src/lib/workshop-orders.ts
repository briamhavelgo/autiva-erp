/**
 * Reglas que unen la orden de reparación con el vehículo y con el conduce de taller.
 * Lógica pura (sin base de datos) para poder probarla.
 */

/** Estados de la orden que cierran el trabajo: el vehículo deja de estar «En taller». */
export const CLOSING_REPAIR_STATUSES = ["delivered", "cancelled"] as const;

export function isClosingRepairStatus(status: string): boolean {
  return (CLOSING_REPAIR_STATUSES as readonly string[]).includes(status);
}

/** Estado al que vuelve un vehículo cuando no se sabe cuál tenía antes (órdenes anteriores a este cambio). */
export const FALLBACK_VEHICLE_STATUS = "in_stock";

/**
 * Estado que se guarda en la orden al abrirla. Si el vehículo ya estaba «En taller» (otra orden abierta),
 * se conserva el que guardó esa orden para no perderlo.
 */
export function vehicleStatusBeforeRepair(currentStatus: string, openOrderBefore: string | null | undefined): string | null {
  if (currentStatus !== "in_repair") return currentStatus;
  return openOrderBefore && openOrderBefore !== "in_repair" ? openOrderBefore : null;
}

/** Estado al que se devuelve el vehículo al cerrar su última orden abierta. */
export function restoredVehicleStatus(before: string | null | undefined): string {
  return before && before !== "in_repair" ? before : FALLBACK_VEHICLE_STATUS;
}

/**
 * ¿Hay que sacar al vehículo de «En taller»? Solo si la orden se cierra, el vehículo sigue «En taller»
 * (si se vendió o cambió a mano, no se toca) y no quedan otras órdenes abiertas.
 */
export function shouldRestoreVehicleStatus(input: { newOrderStatus: string; vehicleStatus: string | null; otherOpenOrders: number }): boolean {
  return isClosingRepairStatus(input.newOrderStatus) && input.vehicleStatus === "in_repair" && input.otherOpenOrders === 0;
}

/**
 * ¿Al abrir la orden se registra el conduce de salida? Un taller externo siempre lo lleva; uno propio solo si se
 * marca la casilla; sin taller (reparación interna) no hay conduce.
 */
export function repairOrderNeedsConduce(workshopKind: string | null | undefined, registerFlag: boolean): boolean {
  if (!workshopKind) return false;
  return workshopKind === "external" ? true : registerFlag;
}

export interface RepairOrderForm {
  vehicleId: string;
  description: string | null;
  workshopId: string | null;
  registerConduce: boolean;
  expectedReturn: string | null;
}

type RawForm = Record<string, FormDataEntryValue | undefined>;

function text(value: FormDataEntryValue | undefined): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Lee el formulario de «Nueva orden». «none» o vacío en taller significa reparación interna sin taller. */
export function parseRepairOrderForm(raw: RawForm): { ok: true; value: RepairOrderForm } | { ok: false; error: string } {
  const vehicleId = text(raw.vehicle_id);
  if (!vehicleId) return { ok: false, error: "Vehículo requerido" };
  const workshop = text(raw.workshop_id);
  const registerRaw = text(raw.register_conduce).toLowerCase();
  return {
    ok: true,
    value: {
      vehicleId,
      description: text(raw.description) || null,
      workshopId: workshop && workshop !== "none" ? workshop : null,
      registerConduce: registerRaw === "on" || registerRaw === "true" || registerRaw === "1",
      expectedReturn: text(raw.expected_return_at) || null
    }
  };
}

/** Datos del traslado a otro taller. */
export function parseTransferForm(raw: RawForm): { ok: true; value: { exitId: string; workshopId: string; receivedBy: string | null; notes: string | null } } | { ok: false; error: string } {
  const exitId = text(raw.exit_id);
  const workshopId = text(raw.workshop_id);
  if (!exitId) return { ok: false, error: "Conduce requerido" };
  if (!workshopId || workshopId === "none") return { ok: false, error: "Elige el taller al que va el vehículo" };
  const receivedBy = text(raw.received_by) || null;
  const notes = text(raw.notes) || null;
  if (receivedBy && receivedBy.length > 120) return { ok: false, error: "Quien recibe no puede superar 120 caracteres" };
  if (notes && notes.length > 1000) return { ok: false, error: "Las notas no pueden superar 1000 caracteres" };
  return { ok: true, value: { exitId, workshopId, receivedBy, notes } };
}
