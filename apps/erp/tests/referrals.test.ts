import { describe, expect, it } from "vitest";
import {
  REFERRAL_MANUAL_STATUSES,
  REFERRAL_STATUS_LABELS,
  referralColumns,
  referralConversion,
  referralDateError,
  referralErrorMessage,
  referralLinkSchema,
  referralSchema
} from "@/lib/referrals";

const CUSTOMER = "11111111-1111-4111-8111-111111111111";
const OTHER_CUSTOMER = "22222222-2222-4222-8222-222222222222";
const ALLIED = "33333333-3333-4333-8333-333333333333";
const PERSON = "44444444-4444-4444-8444-444444444444";

const base = {
  referral_date: "2026-11-27",
  referrer_kind: "customer",
  referrer_customer_id: CUSTOMER,
  referrer_allied_dealer_id: null,
  referrer_name: "",
  referrer_phone: "",
  referred_kind: "person",
  referred_name: "Persona Referida",
  referred_phone: "809-555-0101",
  referred_customer_id: null,
  referred_allied_dealer_id: null,
  responsible_id: PERSON,
  status: "new",
  status_reason: "",
  notes: ""
};

function firstMessage(input: Record<string, unknown>): string | null {
  const parsed = referralSchema.safeParse(input);
  return parsed.success ? null : parsed.error.issues[0]?.message ?? "error";
}

describe("referidos", () => {
  it("etiqueta los cinco estados y solo deja tres a elección del usuario", () => {
    expect(REFERRAL_STATUS_LABELS).toEqual({
      new: "Nuevo",
      contacted: "En seguimiento",
      reserved: "Con reserva",
      sold: "Con venta",
      discarded: "Descartado"
    });
    expect(REFERRAL_MANUAL_STATUSES).toEqual(["new", "contacted", "discarded"]);
    expect(firstMessage({ ...base, status: "sold" })).toBe("Estado inválido");
    expect(firstMessage({ ...base, status: "reserved" })).toBe("Estado inválido");
  });

  it("acepta un referido de un cliente y normaliza los textos vacíos", () => {
    const parsed = referralSchema.safeParse(base);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data).toMatchObject({ referrer_name: null, referrer_phone: null, status_reason: null, notes: null });
  });

  it("exige identificar a quien refiere según su tipo", () => {
    expect(firstMessage({ ...base, referrer_customer_id: null })).toBe("Selecciona el cliente que refiere");
    expect(firstMessage({ ...base, referrer_kind: "allied_dealer", referrer_customer_id: null })).toBe("Selecciona el dealer aliado que refiere");
    expect(firstMessage({ ...base, referrer_kind: "other", referrer_customer_id: null })).toBe("Escribe el nombre de quien refiere");
    expect(firstMessage({ ...base, referrer_kind: "other", referrer_customer_id: null, referrer_name: "Vecino Conocido" })).toBeNull();
    expect(firstMessage({ ...base, referrer_kind: "empresa" })).toBe("Indica quién refiere");
  });

  it("exige nombre del referido, responsable y fecha real", () => {
    expect(firstMessage({ ...base, referred_name: " " })).toBe("Escribe el nombre del referido");
    expect(firstMessage({ ...base, responsible_id: "" })).toBe("Selecciona el responsable");
    expect(firstMessage({ ...base, referral_date: "2026-02-30" })).toBe("Indica una fecha válida");
  });

  it("no deja que alguien se refiera a sí mismo", () => {
    expect(firstMessage({ ...base, referred_customer_id: CUSTOMER })).toBe("Quien refiere y el referido no pueden ser el mismo cliente");
    expect(firstMessage({ ...base, referred_customer_id: OTHER_CUSTOMER })).toBeNull();
    expect(
      firstMessage({
        ...base, referrer_kind: "allied_dealer", referrer_customer_id: null, referrer_allied_dealer_id: ALLIED,
        referred_kind: "dealer", referred_allied_dealer_id: ALLIED
      })
    ).toBe("Quien refiere y el referido no pueden ser el mismo dealer");
  });

  it("pide motivo para descartar", () => {
    expect(firstMessage({ ...base, status: "discarded" })).toBe("Indica el motivo del descarte");
    expect(firstMessage({ ...base, status: "discarded", status_reason: "No le interesa por ahora" })).toBeNull();
  });

  it("guarda solo los vínculos que corresponden al tipo elegido", () => {
    const other = referralSchema.parse({
      ...base, referrer_kind: "other", referrer_name: "Vecino Conocido", referrer_phone: "809-555-0102",
      referred_allied_dealer_id: ALLIED
    });
    expect(referralColumns(other)).toMatchObject({
      referrer_kind: "other",
      referrer_customer_id: null,
      referrer_allied_dealer_id: null,
      referrer_name: "Vecino Conocido",
      referrer_phone: "809-555-0102",
      // Una persona referida no lleva dealer aliado.
      referred_allied_dealer_id: null
    });

    const customer = referralSchema.parse({ ...base, referrer_name: "Texto viejo", referrer_phone: "809-555-0103" });
    expect(referralColumns(customer)).toMatchObject({ referrer_customer_id: CUSTOMER, referrer_phone: null });
    expect(referralColumns(customer)).not.toHaveProperty("status");

    const dealer = referralSchema.parse({ ...base, referred_kind: "dealer", referred_allied_dealer_id: ALLIED });
    expect(referralColumns(dealer).referred_allied_dealer_id).toBe(ALLIED);
  });

  it("valida la relación con la reserva o la venta", () => {
    expect(referralLinkSchema.safeParse({ referral_id: CUSTOMER, reservation_id: null, sale_order_id: null }).success).toBe(true);
    expect(referralLinkSchema.safeParse({ referral_id: CUSTOMER, reservation_id: ALLIED, sale_order_id: PERSON }).success).toBe(true);
    expect(referralLinkSchema.safeParse({ referral_id: "x", reservation_id: null, sale_order_id: null }).success).toBe(false);
    expect(referralLinkSchema.safeParse({ referral_id: CUSTOMER, reservation_id: "x", sale_order_id: null }).success).toBe(false);
  });

  it("no acepta fechas futuras", () => {
    expect(referralDateError("2026-11-28", "2026-11-27")).toBe("La fecha del referido no puede estar en el futuro");
    expect(referralDateError("2026-11-27", "2026-11-27")).toBeNull();
    expect(referralDateError("2026-11-01", "2026-11-27")).toBeNull();
  });

  it("cuenta cada conversión una sola vez: la venta manda sobre la reserva", () => {
    expect(referralConversion({ reservation_id: ALLIED, sale_order_id: PERSON })).toBe("sale");
    expect(referralConversion({ reservation_id: null, sale_order_id: PERSON })).toBe("sale");
    expect(referralConversion({ reservation_id: ALLIED, sale_order_id: null })).toBe("reservation");
    expect(referralConversion({ reservation_id: null, sale_order_id: null })).toBe("none");
  });

  it("traduce los errores de la base sin filtrar mensajes internos", () => {
    const fallback = "No se pudo guardar";
    expect(referralErrorMessage(null, fallback)).toBe(fallback);
    expect(
      referralErrorMessage({ code: "23505", message: 'duplicate key value violates unique constraint "referrals_one_per_order_idx"' }, fallback)
    ).toBe("Esa venta ya está relacionada con otro referido");
    expect(
      referralErrorMessage({ code: "23505", message: 'duplicate key value violates unique constraint "referrals_one_per_reservation_idx"' }, fallback)
    ).toBe("Esa reserva ya está relacionada con otro referido");
    expect(
      referralErrorMessage({ code: "23514", message: 'new row for relation "referrals" violates check constraint "referrals_not_self_customer_check"' }, fallback)
    ).toBe("Quien refiere y el referido no pueden ser el mismo");
    expect(referralErrorMessage({ code: "23514", message: "No se puede vincular una venta cancelada" }, fallback)).toBe(
      "No se puede vincular una venta cancelada"
    );
    expect(
      referralErrorMessage({ code: "23503", message: 'insert or update on table "referrals" violates foreign key constraint "referrals_same_dealer_order_fkey"' }, fallback)
    ).toBe("El cliente, dealer, reserva o venta seleccionado no existe en este concesionario");
    expect(
      referralErrorMessage({ code: "42501", message: 'new row violates row-level security policy for table "referrals"' }, fallback)
    ).toBe("No tienes permiso para esta acción");
    expect(referralErrorMessage({ code: "XX000", message: "internal detail" }, fallback)).toBe(fallback);
  });
});
