import { describe, expect, it } from "vitest";
import {
  alliedDealerSchema,
  cancelReservationSchema,
  expiryDateError,
  extendReservationSchema,
  RESERVATION_STATUS_LABELS,
  RESERVATION_STATUS_VALUES,
  reservationDeadline,
  reservationErrorMessage,
  reservationSchema,
  vehicleLabel
} from "@/lib/vehicle-reservations";

const VEHICLE = "11111111-1111-4111-8111-111111111111";
const ALLIED = "22222222-2222-4222-8222-222222222222";
const PERSON = "33333333-3333-4333-8333-333333333333";

describe("reservas de vehículos para dealers aliados", () => {
  it("expone los cuatro estados con su etiqueta", () => {
    expect(RESERVATION_STATUS_VALUES).toEqual(["active", "sold", "expired", "cancelled"]);
    expect(RESERVATION_STATUS_LABELS).toEqual({
      active: "Activa",
      sold: "Vendida",
      expired: "Vencida",
      cancelled: "Cancelada"
    });
  });

  it("valida el alta de una reserva y normaliza las notas vacías", () => {
    const parsed = reservationSchema.safeParse({
      vehicle_id: VEHICLE,
      allied_dealer_id: ALLIED,
      responsible_id: PERSON,
      expires_on: "2026-12-05",
      notes: "   "
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.notes).toBeNull();
  });

  it("rechaza una reserva sin unidad, dealer, responsable o con fecha imposible", () => {
    const parsed = reservationSchema.safeParse({
      vehicle_id: "",
      allied_dealer_id: "no-es-uuid",
      responsible_id: "",
      expires_on: "2026-02-30",
      notes: ""
    });
    expect(parsed.success).toBe(false);
    const messages = parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
    expect(messages).toEqual(
      expect.arrayContaining([
        "Selecciona la unidad",
        "Selecciona el dealer aliado",
        "Selecciona el responsable",
        "Indica una fecha de vencimiento válida"
      ])
    );
  });

  it("exige motivo al cancelar y fecha válida al extender", () => {
    expect(cancelReservationSchema.safeParse({ reservation_id: VEHICLE, reason: "  " }).success).toBe(false);
    expect(cancelReservationSchema.safeParse({ reservation_id: VEHICLE, reason: "El dealer desistió" }).success).toBe(true);
    expect(extendReservationSchema.safeParse({ reservation_id: VEHICLE, expires_on: "05/12/2026" }).success).toBe(false);
    expect(extendReservationSchema.safeParse({ reservation_id: VEHICLE, expires_on: "2026-12-05" }).success).toBe(true);
  });

  it("valida el dealer aliado: nombre obligatorio, correo opcional pero bien formado", () => {
    const base = { name: "Auto Aliado Ficticio", contact_name: "", phone: "", email: "", customer_id: null, notes: "" };
    const ok = alliedDealerSchema.safeParse(base);
    expect(ok.success).toBe(true);
    expect(ok.success && ok.data).toMatchObject({ contact_name: null, phone: null, email: null, notes: null });
    expect(alliedDealerSchema.safeParse({ ...base, name: " " }).success).toBe(false);
    expect(alliedDealerSchema.safeParse({ ...base, email: "contacto@" }).success).toBe(false);
    expect(alliedDealerSchema.safeParse({ ...base, email: "contacto@ejemplo.test" }).success).toBe(true);
  });

  it("no acepta un vencimiento anterior a hoy, pero sí el mismo día", () => {
    expect(expiryDateError("2026-11-26", "2026-11-27")).toBe("La fecha de vencimiento no puede estar en el pasado");
    expect(expiryDateError("2026-11-27", "2026-11-27")).toBeNull();
    expect(expiryDateError("2026-12-01", "2026-11-27")).toBeNull();
  });

  it("calcula el plazo: vigente hasta el día de vencimiento inclusive", () => {
    const today = "2026-11-27";
    expect(reservationDeadline({ status: "active", expires_on: "2026-11-30" }, today)).toEqual({ kind: "days_left", days: 3 });
    expect(reservationDeadline({ status: "active", expires_on: "2026-11-27" }, today)).toEqual({ kind: "today" });
    expect(reservationDeadline({ status: "active", expires_on: "2026-11-25" }, today)).toEqual({ kind: "overdue", days: 2 });
    expect(reservationDeadline({ status: "sold", expires_on: "2026-11-25" }, today)).toEqual({ kind: "closed" });
    expect(reservationDeadline({ status: "cancelled", expires_on: "2026-12-25" }, today)).toEqual({ kind: "closed" });
  });

  it("traduce los errores de la base sin filtrar mensajes internos", () => {
    const fallback = "No se pudo guardar";
    expect(reservationErrorMessage(null, fallback)).toBe(fallback);
    expect(
      reservationErrorMessage({ code: "23514", message: "La unidad ya está reservada para Auto Aliado hasta el 2026-12-05" }, fallback)
    ).toBe("La unidad ya está reservada para Auto Aliado hasta el 2026-12-05");
    expect(
      reservationErrorMessage({ code: "23505", message: 'duplicate key value violates unique constraint "allied_dealers_name_idx"' }, fallback)
    ).toBe("Ya existe un dealer aliado con ese nombre");
    expect(
      reservationErrorMessage({ code: "23505", message: 'duplicate key value violates unique constraint "vehicle_reservations_one_active_idx"' }, fallback)
    ).toBe("La unidad ya tiene una reserva activa");
    expect(
      reservationErrorMessage({ code: "42501", message: 'new row violates row-level security policy for table "allied_dealers"' }, fallback)
    ).toBe("No tienes permiso para esta acción");
    expect(reservationErrorMessage({ code: "42501", message: "No tienes permiso para reservar vehículos" }, fallback)).toBe(
      "No tienes permiso para reservar vehículos"
    );
    expect(reservationErrorMessage({ code: "XX000", message: "internal detail" }, fallback)).toBe(fallback);
  });

  it("arma la etiqueta de la unidad con lo que haya", () => {
    expect(vehicleLabel({ stock_no: "ST-001", make: "Toyota", model: "Corolla", year: 2020 })).toBe("ST-001 · Toyota Corolla 2020");
    expect(vehicleLabel({ stock_no: "ST-002", make: null, model: null, year: null })).toBe("ST-002 ·");
    expect(vehicleLabel(null)).toBe("-");
  });
});
