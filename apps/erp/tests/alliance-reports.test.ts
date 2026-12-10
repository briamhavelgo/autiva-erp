import { describe, expect, it, vi } from "vitest";
import {
  dealerReservationSummaryItems,
  fetchDealerReservationsReport,
  fetchReferralsReport,
  referralSummaryItems,
  summarizeDealerReservations,
  summarizeReferralConversions,
  toDealerReservationsCsv,
  toReferralsCsv
} from "@/lib/alliance-reports";
import { OPERATIONAL_REPORT_HEADERS, OPERATIONAL_REPORTS, parseReportFilters } from "@/lib/operational-reports";
import { effectiveReservationStatus } from "@/lib/vehicle-reservations";

const DEALER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ALLIED = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const PERSON = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TODAY = "2026-11-27";

type Call = { table: string; method: string; args: unknown[] };

// Cliente Supabase mínimo: registra los filtros pedidos y devuelve las filas configuradas por tabla.
function fakeSupabase(tables: Record<string, unknown[]>) {
  const calls: Call[] = [];
  const client = {
    from(table: string) {
      const builder: Record<string, unknown> = {
        then(resolve: (value: { data: unknown[]; error: null }) => unknown) {
          return Promise.resolve({ data: tables[table] ?? [], error: null }).then(resolve);
        }
      };
      for (const method of ["select", "eq", "in", "or", "gte", "lte", "order", "range"]) {
        builder[method] = (...args: unknown[]) => {
          calls.push({ table, method, args });
          return builder;
        };
      }
      return builder;
    }
  };
  return { client: client as never, calls };
}

const vehicle = { stock_no: "ST-001", make: "Toyota", model: "Corolla", year: 2020, vin: "VINFICTICIO0000001" };

function reservation(overrides: Record<string, unknown>) {
  return {
    id: "r-1", vehicle_id: "v-1", responsible_id: PERSON, reserved_on: "2026-11-20", expires_on: "2026-12-05",
    status: "active", status_reason: null, closed_at: null, sale_order_id: null,
    vehicles: vehicle, allied_dealers: { name: "Aliado Ficticio" }, sale_orders: null,
    ...overrides
  };
}

function referral(overrides: Record<string, unknown>) {
  return {
    id: "f-1", referral_date: "2026-11-21", referrer_kind: "customer", referrer_name: "Cliente Que Refiere",
    referred_kind: "person", referred_name: "Persona Referida", responsible_id: PERSON, status: "new",
    reservation_id: null, sale_order_id: null, vehicle_reservations: null, sale_orders: null,
    ...overrides
  };
}

async function atSantoDomingoTime<T>(localTime: string, run: () => Promise<T>): Promise<T> {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(localTime));
    return await run();
  } finally {
    vi.useRealTimers();
  }
}

describe("reporte de reservas para dealers", () => {
  it("registra el reporte en ventas con sus encabezados", () => {
    expect(OPERATIONAL_REPORTS["dealer-reservations"].module).toBe("sales");
    expect(toDealerReservationsCsv([]).split("\r\n")[0]).toBe(
      OPERATIONAL_REPORT_HEADERS["dealer-reservations"].map((header) => `"${header}"`).join(",")
    );
  });

  it("trata como vencida la reserva activa con el plazo pasado y sin venta en curso", () => {
    expect(effectiveReservationStatus({ status: "active", expires_on: "2026-11-26", sale_order_id: null }, TODAY)).toBe("expired");
    expect(effectiveReservationStatus({ status: "active", expires_on: TODAY, sale_order_id: null }, TODAY)).toBe("active");
    expect(effectiveReservationStatus({ status: "active", expires_on: "2026-11-26", sale_order_id: "o-1" }, TODAY)).toBe("active");
    expect(effectiveReservationStatus({ status: "sold", expires_on: "2026-11-01", sale_order_id: "o-1" }, TODAY)).toBe("sold");
    expect(effectiveReservationStatus({ status: "cancelled", expires_on: "2026-11-01", sale_order_id: null }, TODAY)).toBe("cancelled");
  });

  it("arma las filas y cuenta activas, vencidas, canceladas y vendidas", async () => {
    const { client } = fakeSupabase({
      vehicle_reservations: [
        reservation({ id: "r-1" }),
        reservation({ id: "r-2", expires_on: "2026-11-25" }),
        reservation({ id: "r-3", status: "cancelled", status_reason: "El dealer desistió", closed_at: "2026-11-22T14:00:00Z" }),
        reservation({ id: "r-4", status: "sold", sale_order_id: "o-1", sale_orders: { order_no: "OV-0001" }, closed_at: "2026-11-23T14:00:00Z" }),
        reservation({ id: "r-5", status: "expired", responsible_id: null })
      ],
      profiles: [{ id: PERSON, full_name: "Vendedor Ficticio" }]
    });
    const rows = await fetchDealerReservationsReport(client, DEALER, {}, TODAY);

    expect(rows.map((row) => row.status)).toEqual(["active", "expired", "cancelled", "sold", "expired"]);
    expect(rows[0]).toMatchObject({
      vehicle: "ST-001 · Toyota Corolla 2020", vin: "VINFICTICIO0000001", allied_dealer: "Aliado Ficticio", responsible: "Vendedor Ficticio"
    });
    expect(rows[3]).toMatchObject({ order_no: "OV-0001", sale_order_id: "o-1" });
    expect(rows[4]?.responsible).toBe("");

    const summary = summarizeDealerReservations(rows);
    expect(summary).toEqual({ total: 5, active: 1, expired: 2, cancelled: 1, sold: 1 });
    expect(dealerReservationSummaryItems(summary).at(-1)).toEqual({ label: "Terminaron en venta", value: "1 (20%)" });

    const csv = toDealerReservationsCsv(rows).split("\r\n");
    expect(csv).toHaveLength(6);
    expect(csv[3]).toContain('"Cancelada"');
    expect(csv[3]).toContain('"2026-11-22"');
    expect(csv[4]).toContain('"Vendida","OV-0001"');
  });

  it("filtra por fechas, dealer y responsable en la base y por estado a hoy en memoria", async () => {
    const { client, calls } = fakeSupabase({
      vehicle_reservations: [reservation({ id: "r-1" }), reservation({ id: "r-2", expires_on: "2026-11-25" })],
      profiles: []
    });
    const rows = await fetchDealerReservationsReport(
      client, DEALER, { from: "2026-11-01", to: "2026-11-30", alliedDealerId: ALLIED, responsibleId: PERSON, status: "expired" }, TODAY
    );

    expect(rows.map((row) => row.id)).toEqual(["r-2"]);
    const filters = calls.filter((call) => call.table === "vehicle_reservations").map((call) => [call.method, ...call.args.slice(0, 2)]);
    expect(filters).toEqual(expect.arrayContaining([
      ["eq", "dealer_id", DEALER],
      ["gte", "reserved_on", "2026-11-01"],
      ["lte", "reserved_on", "2026-11-30"],
      ["eq", "allied_dealer_id", ALLIED],
      ["eq", "responsible_id", PERSON]
    ]));
    // El estado guardado no se filtra en la base: "Vencidas" incluye las que el cierre automático aún no procesó.
    expect(filters).not.toContainEqual(["eq", "status", "expired"]);
  });

  it("un resumen vacío no divide entre cero", () => {
    expect(dealerReservationSummaryItems(summarizeDealerReservations([])).at(-1)?.value).toBe("0 (—)");
  });
});

describe("reporte de referidos y conversiones", () => {
  it("registra el reporte en ventas con sus encabezados", () => {
    expect(OPERATIONAL_REPORTS.referrals.module).toBe("sales");
    expect(toReferralsCsv([]).split("\r\n")[0]).toBe(
      OPERATIONAL_REPORT_HEADERS.referrals.map((header) => `"${header}"`).join(",")
    );
  });

  it("cuenta cada referido una sola vez: la venta manda sobre la reserva", async () => {
    const linkedReservation = {
      status: "sold", expires_on: "2026-12-05", sale_order_id: "o-1", vehicles: vehicle, allied_dealers: { name: "Aliado Ficticio" }
    };
    const { client } = fakeSupabase({
      referrals: [
        referral({ id: "f-1", status: "sold", reservation_id: "r-1", sale_order_id: "o-1", vehicle_reservations: linkedReservation, sale_orders: { order_no: "OV-0001", status: "invoiced" } }),
        referral({ id: "f-2", status: "sold", sale_order_id: "o-2", sale_orders: { order_no: "OV-0002", status: "draft" } }),
        referral({ id: "f-3", status: "reserved", reservation_id: "r-2", vehicle_reservations: { ...linkedReservation, status: "active", sale_order_id: null } }),
        referral({ id: "f-4", status: "contacted" }),
        referral({ id: "f-5", status: "discarded", responsible_id: null })
      ],
      profiles: [{ id: PERSON, full_name: "Vendedor Ficticio" }]
    });
    const rows = await atSantoDomingoTime("2026-11-27T12:00:00-04:00", () => fetchReferralsReport(client, DEALER, {}));

    expect(rows.map((row) => row.conversion)).toEqual(["sale", "sale", "reservation", "none", "none"]);
    expect(rows[0]).toMatchObject({ order_no: "OV-0001", order_status: "invoiced", responsible: "Vendedor Ficticio" });
    expect(rows[0]?.reservation).toBe("ST-001 · Toyota Corolla 2020 · Aliado Ficticio (Vendida)");
    expect(rows[2]?.reservation).toBe("ST-001 · Toyota Corolla 2020 · Aliado Ficticio (Activa)");
    expect(rows[3]?.reservation).toBe("");

    const summary = summarizeReferralConversions(rows);
    expect(summary).toEqual({ total: 5, sale: 2, reservation: 1, none: 2 });
    // 2 ventas + 1 reserva = 3 conversiones, aunque uno de los referidos tenga reserva y venta a la vez.
    expect(summary.sale + summary.reservation + summary.none).toBe(summary.total);
    expect(referralSummaryItems(summary).at(-1)).toEqual({ label: "Con reserva o venta", value: "3 (60%)" });

    const csv = toReferralsCsv(rows).split("\r\n");
    expect(csv[1]).toContain('"Con venta","Venta"');
    expect(csv[1]).toContain('"OV-0001","Facturada"');
    expect(csv[3]).toContain('"Con reserva","Reserva"');
    expect(csv[4]).toContain('"En seguimiento","Sin conversión"');

    const expiredRows = await atSantoDomingoTime("2026-12-06T12:00:00-04:00", () => fetchReferralsReport(client, DEALER, {}));
    expect(expiredRows[2]?.reservation).toBe("ST-001 · Toyota Corolla 2020 · Aliado Ficticio (Vencida)");
  });

  it("filtra por fechas, responsable y estado en la base", async () => {
    const { client, calls } = fakeSupabase({ referrals: [], profiles: [] });
    await fetchReferralsReport(client, DEALER, { from: "2026-11-01", to: "2026-11-30", responsibleId: PERSON, status: "sold" });
    const filters = calls.filter((call) => call.table === "referrals").map((call) => [call.method, ...call.args.slice(0, 2)]);
    expect(filters).toEqual(expect.arrayContaining([
      ["eq", "dealer_id", DEALER],
      ["gte", "referral_date", "2026-11-01"],
      ["lte", "referral_date", "2026-11-30"],
      ["eq", "responsible_id", PERSON],
      ["eq", "status", "sold"]
    ]));
  });

  it("el filtro de dealer aliado incluye al que refiere, al referido y al dealer de la reserva", async () => {
    const otherDealer = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const reservationOf = (alliedDealerId: string) => ({
      status: "active", expires_on: "2026-12-05", sale_order_id: null, allied_dealer_id: alliedDealerId,
      vehicles: vehicle, allied_dealers: { name: "Aliado Ficticio" }
    });
    const { client } = fakeSupabase({
      referrals: [
        referral({ id: "f-referente", referrer_allied_dealer_id: ALLIED }),
        referral({ id: "f-referido", referred_allied_dealer_id: ALLIED }),
        referral({ id: "f-reserva", reservation_id: "r-1", vehicle_reservations: reservationOf(ALLIED) }),
        referral({ id: "f-otro", referrer_allied_dealer_id: otherDealer, reservation_id: "r-2", vehicle_reservations: reservationOf(otherDealer) }),
        referral({ id: "f-sin-dealer" })
      ],
      profiles: []
    });
    const rows = await fetchReferralsReport(client, DEALER, { alliedDealerId: ALLIED });
    expect(rows.map((row) => row.id)).toEqual(["f-referente", "f-referido", "f-reserva"]);
    expect(await fetchReferralsReport(client, DEALER, {})).toHaveLength(5);
  });

  it("ignora un estado que no existe", async () => {
    const { client, calls } = fakeSupabase({ referrals: [], profiles: [] });
    await fetchReferralsReport(client, DEALER, { status: "inventado" });
    expect(calls.some((call) => call.method === "eq" && call.args[0] === "status")).toBe(false);
  });
});

describe("filtros de dealer aliado y responsable", () => {
  it("acepta solo identificadores válidos", () => {
    expect(parseReportFilters({ alliedDealerId: ALLIED, responsibleId: PERSON })).toMatchObject({ alliedDealerId: ALLIED, responsibleId: PERSON });
    const ignored = parseReportFilters({ alliedDealerId: "all", responsibleId: "x,or(1.eq.1)" });
    expect(ignored).not.toHaveProperty("alliedDealerId");
    expect(ignored).not.toHaveProperty("responsibleId");
  });
});
