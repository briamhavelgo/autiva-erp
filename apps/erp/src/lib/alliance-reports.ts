import type { createSupabaseServerClient } from "@autiva/database";
import { toCsv } from "@/lib/csv";
import { ORDER_STATUS_LABELS } from "@/lib/format";
import { OPERATIONAL_REPORT_HEADERS, type ReportFilters } from "@/lib/operational-reports";
import { readPaginatedRows } from "@/lib/read-paginated-rows";
import {
  REFERRAL_CONVERSION_LABELS, REFERRAL_STATUS_LABELS, REFERRAL_STATUS_VALUES, REFERRED_KIND_LABELS, REFERRER_KIND_LABELS,
  referralConversion, type ReferralConversion
} from "@/lib/referrals";
import { santoDomingoDate } from "@/lib/time-alerts";
import {
  effectiveReservationStatus, RESERVATION_STATUS_LABELS, RESERVATION_STATUS_VALUES, vehicleLabel
} from "@/lib/vehicle-reservations";

// Reportes del mini sprint de alianzas (#52): reservas para dealers aliados y conversiones de referidos.
// Cada reserva y cada referido es una fila; las conversiones se cuentan una sola vez.

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export interface ReportSummaryItem {
  label: string;
  value: string;
}

function percent(part: number, total: number): string {
  return total > 0 ? `${Math.round((part / total) * 1000) / 10}%` : "—";
}

function firstRelation<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

// ---------------------------------------------------------------------------------------------
// Reservas para dealers
// ---------------------------------------------------------------------------------------------
export interface DealerReservationReportRow {
  id: string;
  reserved_on: string;
  expires_on: string;
  vehicle_id: string;
  vehicle: string;
  vin: string;
  allied_dealer: string;
  responsible: string;
  /** Estado a hoy: una reserva con el plazo vencido y sin venta en curso cuenta como vencida. */
  status: string;
  sale_order_id: string | null;
  order_no: string;
  closed_at: string | null;
  status_reason: string;
}

export function toDealerReservationsCsv(rows: DealerReservationReportRow[]): string {
  return toCsv(
    OPERATIONAL_REPORT_HEADERS["dealer-reservations"],
    rows.map((row) => [
      row.reserved_on, row.expires_on, row.vehicle, row.vin, row.allied_dealer, row.responsible,
      RESERVATION_STATUS_LABELS[row.status] ?? row.status, row.order_no, row.closed_at?.slice(0, 10) ?? "", row.status_reason
    ])
  );
}

export interface DealerReservationSummary {
  total: number;
  active: number;
  expired: number;
  cancelled: number;
  sold: number;
}

export function summarizeDealerReservations(rows: readonly Pick<DealerReservationReportRow, "status">[]): DealerReservationSummary {
  const count = (status: string) => rows.filter((row) => row.status === status).length;
  return { total: rows.length, active: count("active"), expired: count("expired"), cancelled: count("cancelled"), sold: count("sold") };
}

export function dealerReservationSummaryItems(summary: DealerReservationSummary): ReportSummaryItem[] {
  return [
    { label: "Reservas", value: String(summary.total) },
    { label: "Activas", value: String(summary.active) },
    { label: "Vencidas", value: String(summary.expired) },
    { label: "Canceladas", value: String(summary.cancelled) },
    { label: "Terminaron en venta", value: `${summary.sold} (${percent(summary.sold, summary.total)})` }
  ];
}

export async function fetchDealerReservationsReport(
  supabase: SupabaseClient,
  dealerId: string,
  filters: ReportFilters,
  today: string = santoDomingoDate()
): Promise<DealerReservationReportRow[]> {
  const [reservations, people] = await Promise.all([
    readPaginatedRows((from, to) => {
      let query = supabase
        .from("vehicle_reservations")
        .select("id, vehicle_id, responsible_id, reserved_on, expires_on, status, status_reason, closed_at, sale_order_id, vehicles!vehicle_reservations_same_dealer_vehicle_fkey(stock_no, make, model, year, vin), allied_dealers!vehicle_reservations_allied_dealer_fkey(name), sale_orders!vehicle_reservations_same_dealer_order_fkey(order_no)")
        .eq("dealer_id", dealerId)
        .order("reserved_on", { ascending: false })
        .order("id", { ascending: true });
      if (filters.from) query = query.gte("reserved_on", filters.from);
      if (filters.to) query = query.lte("reserved_on", filters.to);
      if (filters.alliedDealerId) query = query.eq("allied_dealer_id", filters.alliedDealerId);
      if (filters.responsibleId) query = query.eq("responsible_id", filters.responsibleId);
      return query.range(from, to);
    }),
    fetchPersonNames(supabase, dealerId)
  ]);

  const status = RESERVATION_STATUS_VALUES.find((value) => value === filters.status);
  return reservations
    .map((reservation) => {
      const vehicle = firstRelation(reservation.vehicles);
      return {
        id: reservation.id,
        reserved_on: reservation.reserved_on,
        expires_on: reservation.expires_on,
        vehicle_id: reservation.vehicle_id,
        vehicle: vehicleLabel(vehicle),
        vin: vehicle?.vin ?? "",
        allied_dealer: firstRelation(reservation.allied_dealers)?.name ?? "",
        responsible: reservation.responsible_id ? people.get(reservation.responsible_id) ?? "Usuario" : "",
        status: effectiveReservationStatus(reservation, today),
        sale_order_id: reservation.sale_order_id,
        order_no: firstRelation(reservation.sale_orders)?.order_no ?? "",
        closed_at: reservation.closed_at,
        status_reason: reservation.status_reason ?? ""
      };
    })
    // El estado se filtra sobre el estado a hoy, no sobre el guardado, para que "Vencidas" incluya las que aún no
    // procesó el cierre automático.
    .filter((row) => !status || row.status === status);
}

// ---------------------------------------------------------------------------------------------
// Referidos y conversiones
// ---------------------------------------------------------------------------------------------
export interface ReferralReportRow {
  id: string;
  referral_date: string;
  referrer: string;
  referrer_kind: string;
  referred: string;
  referred_kind: string;
  responsible: string;
  status: string;
  conversion: ReferralConversion;
  reservation: string;
  sale_order_id: string | null;
  order_no: string;
  order_status: string;
}

export function toReferralsCsv(rows: ReferralReportRow[]): string {
  return toCsv(
    OPERATIONAL_REPORT_HEADERS.referrals,
    rows.map((row) => [
      row.referral_date, row.referrer, REFERRER_KIND_LABELS[row.referrer_kind] ?? row.referrer_kind, row.referred,
      REFERRED_KIND_LABELS[row.referred_kind] ?? row.referred_kind, row.responsible,
      REFERRAL_STATUS_LABELS[row.status] ?? row.status, REFERRAL_CONVERSION_LABELS[row.conversion], row.reservation,
      row.order_no, row.order_status ? ORDER_STATUS_LABELS[row.order_status] ?? row.order_status : ""
    ])
  );
}

export interface ReferralConversionSummary {
  total: number;
  /** Referidos con venta relacionada (tengan o no reserva). */
  sale: number;
  /** Referidos con reserva y sin venta. */
  reservation: number;
  none: number;
}

/** Cada referido cuenta una sola vez: si generó reserva y venta, cuenta como venta. */
export function summarizeReferralConversions(rows: readonly Pick<ReferralReportRow, "conversion">[]): ReferralConversionSummary {
  const count = (conversion: ReferralConversion) => rows.filter((row) => row.conversion === conversion).length;
  return { total: rows.length, sale: count("sale"), reservation: count("reservation"), none: count("none") };
}

export function referralSummaryItems(summary: ReferralConversionSummary): ReportSummaryItem[] {
  const converted = summary.sale + summary.reservation;
  return [
    { label: "Referidos", value: String(summary.total) },
    { label: "Generaron venta", value: String(summary.sale) },
    { label: "Generaron solo reserva", value: String(summary.reservation) },
    { label: "Sin conversión", value: String(summary.none) },
    { label: "Con reserva o venta", value: `${converted} (${percent(converted, summary.total)})` }
  ];
}

export async function fetchReferralsReport(supabase: SupabaseClient, dealerId: string, filters: ReportFilters): Promise<ReferralReportRow[]> {
  const status = REFERRAL_STATUS_VALUES.find((value) => value === filters.status);
  const [referrals, people] = await Promise.all([
    readPaginatedRows((from, to) => {
      let query = supabase
        .from("referrals")
        .select("id, referral_date, referrer_kind, referrer_name, referrer_allied_dealer_id, referred_kind, referred_name, referred_allied_dealer_id, responsible_id, status, reservation_id, sale_order_id, vehicle_reservations!referrals_reservation_fkey(status, expires_on, sale_order_id, allied_dealer_id, vehicles!vehicle_reservations_same_dealer_vehicle_fkey(stock_no, make, model, year), allied_dealers!vehicle_reservations_allied_dealer_fkey(name)), sale_orders!referrals_same_dealer_order_fkey(order_no, status)")
        .eq("dealer_id", dealerId)
        .order("referral_date", { ascending: false })
        .order("id", { ascending: true });
      if (filters.from) query = query.gte("referral_date", filters.from);
      if (filters.to) query = query.lte("referral_date", filters.to);
      if (filters.responsibleId) query = query.eq("responsible_id", filters.responsibleId);
      if (status) query = query.eq("status", status);
      return query.range(from, to);
    }),
    fetchPersonNames(supabase, dealerId)
  ]);

  const today = santoDomingoDate();
  // El dealer aliado puede ser quien refiere, el referido o el dealer de la reserva relacionada; se filtra en
  // memoria porque la tercera condición vive en la reserva.
  const dealerFilter = filters.alliedDealerId;
  const matchesDealer = (referral: (typeof referrals)[number]) =>
    !dealerFilter ||
    referral.referrer_allied_dealer_id === dealerFilter ||
    referral.referred_allied_dealer_id === dealerFilter ||
    firstRelation(referral.vehicle_reservations)?.allied_dealer_id === dealerFilter;

  return referrals.filter(matchesDealer).map((referral) => {
    const reservation = firstRelation(referral.vehicle_reservations);
    const order = firstRelation(referral.sale_orders);
    const reservationStatus = reservation ? effectiveReservationStatus(reservation, today) : "";
    return {
      id: referral.id,
      referral_date: referral.referral_date,
      referrer: referral.referrer_name,
      referrer_kind: referral.referrer_kind,
      referred: referral.referred_name,
      referred_kind: referral.referred_kind,
      responsible: referral.responsible_id ? people.get(referral.responsible_id) ?? "Usuario" : "",
      status: referral.status,
      conversion: referralConversion(referral),
      reservation: reservation
        ? `${vehicleLabel(firstRelation(reservation.vehicles))} · ${firstRelation(reservation.allied_dealers)?.name ?? "Dealer"} (${RESERVATION_STATUS_LABELS[reservationStatus] ?? reservationStatus})`
        : "",
      sale_order_id: referral.sale_order_id,
      order_no: order?.order_no ?? "",
      order_status: order?.status ?? ""
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Opciones de filtro
// ---------------------------------------------------------------------------------------------
async function fetchPersonNames(supabase: SupabaseClient, dealerId: string): Promise<Map<string, string>> {
  const { data, error } = await supabase.from("profiles").select("id, full_name").eq("dealer_id", dealerId);
  if (error) throw new Error(error.message);
  return new Map((data ?? []).map((person) => [person.id, person.full_name || "Usuario"]));
}

export async function fetchAllianceFilterOptions(
  supabase: SupabaseClient,
  dealerId: string
): Promise<{ alliedDealers: Array<{ id: string; name: string }>; responsibles: Array<{ id: string; name: string }> }> {
  const [{ data: alliedDealers, error: dealersError }, { data: people, error: peopleError }] = await Promise.all([
    supabase.from("allied_dealers").select("id, name").eq("dealer_id", dealerId).order("name"),
    supabase.from("profiles").select("id, full_name, role").eq("dealer_id", dealerId).in("role", ["owner", "admin", "manager", "sales"]).order("full_name")
  ]);
  if (dealersError) throw new Error(dealersError.message);
  if (peopleError) throw new Error(peopleError.message);
  return {
    alliedDealers: alliedDealers ?? [],
    responsibles: (people ?? []).map((person) => ({ id: person.id, name: person.full_name || "Usuario" }))
  };
}
