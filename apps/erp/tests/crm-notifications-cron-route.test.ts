import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  createSupabaseAdminClientMock,
  purgeOrphanClaimAttachmentsMock,
  purgeOrphanCustomerAttachmentsMock,
  rpcMock,
  sendMailMock,
  logEventMock
} = vi.hoisted(() => ({
  createSupabaseAdminClientMock: vi.fn(),
  purgeOrphanClaimAttachmentsMock: vi.fn(),
  purgeOrphanCustomerAttachmentsMock: vi.fn(),
  rpcMock: vi.fn(),
  sendMailMock: vi.fn(),
  logEventMock: vi.fn()
}));

vi.mock("server-only", () => ({}));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: createSupabaseAdminClientMock }));
vi.mock("@/lib/claim-attachments-cleanup", () => ({
  purgeOrphanClaimAttachments: purgeOrphanClaimAttachmentsMock,
  purgeOrphanCustomerAttachments: purgeOrphanCustomerAttachmentsMock
}));
vi.mock("@/lib/logger", () => ({ logEvent: logEventMock }));
vi.mock("@/lib/mailer", () => ({ sendMail: sendMailMock }));
vi.mock("@/lib/notification-email", () => ({ renderNotificationDigest: vi.fn(() => ({ subject: "Resumen", html: "<p>Resumen</p>" })) }));

import { GET } from "@/app/api/cron/notifications/route";

type QueryResult = { data: unknown; count?: number; error: { message: string } | null };
type Query = {
  select: (...args: unknown[]) => Query;
  eq: (column: string, value: unknown) => Query;
  neq: (column: string, value: unknown) => Query;
  in: (column: string, values: unknown) => Query;
  is: (column: string, value: unknown) => Query;
  not: (column: string, operator: string, value: unknown) => Query;
  gte: (column: string, value: unknown) => Query;
  gt: (column: string, value: unknown) => Query;
  lt: (column: string, value: unknown) => Query;
  lte: (column: string, value: unknown) => Query;
  order: (...args: unknown[]) => Query;
  limit: (value: number) => Query;
  range: (from: number, to: number) => Query;
  maybeSingle: () => Promise<QueryResult>;
  upsert: (...args: unknown[]) => Promise<{ error: null }>;
  update: (...args: unknown[]) => Query;
  then: Promise<QueryResult>["then"];
};

function createQuery(result: QueryResult, agreementsFilters: Array<[string, unknown]> = []): Query {
  let rangeBounds: [number, number] | null = null;
  const resolveResult = () => {
    if (!rangeBounds || !Array.isArray(result.data)) return result;
    return { ...result, data: result.data.slice(rangeBounds[0], rangeBounds[1] + 1) };
  };
  const filter = (column: string, value: unknown) => {
    agreementsFilters.push([column, value]);
    return query;
  };
  const query: Query = {
    select: () => query,
    eq: filter,
    neq: filter,
    in: filter,
    is: filter,
    not: () => query,
    gte: filter,
    gt: filter,
    lt: filter,
    lte: filter,
    order: () => query,
    limit: () => query,
    range: (from: number, to: number) => {
      rangeBounds = [from, to];
      return query;
    },
    maybeSingle: async () => result,
    upsert: async () => ({ error: null }),
    update: () => query,
    then: (onFulfilled, onRejected) => Promise.resolve(resolveResult()).then(onFulfilled, onRejected)
  };
  return query;
}

describe("GET /api/cron/notifications CRM agreements", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "test-secret");
    purgeOrphanClaimAttachmentsMock.mockResolvedValue(0);
    purgeOrphanCustomerAttachmentsMock.mockResolvedValue(0);
    rpcMock.mockReset();
    rpcMock.mockResolvedValue({ data: 0, error: null });
    createSupabaseAdminClientMock.mockReturnValue({
      rpc: rpcMock,
      from: (table: string) => {
        if (table === "dealers") {
          return createQuery({
            data: [{ id: "dealer-1", name: "Dealer", settings: {}, ecf_enabled: false, ecf_cert_meta: null, ecf_mandatory_at: null }],
            error: null
          });
        }
        if (table === "sale_agreements") {
          return createQuery({
            data: [
              { id: "fulfilled", dealer_id: "dealer-1", status: "fulfilled", committed_date: "2026-11-19", profiles: null },
              { id: "cancelled", dealer_id: "dealer-1", status: "cancelled", committed_date: "2026-11-19", profiles: null }
            ],
            error: null
          }, agreementFilters);
        }
        return createQuery({ data: [], count: table === "vehicles" ? 10 : 0, error: null });
      },
      auth: { admin: { getUserById: vi.fn() } }
    });
  });

  const agreementFilters: Array<[string, unknown]> = [];

  it("queries only pending agreements, excluding fulfilled and cancelled records", async () => {
    agreementFilters.length = 0;
    const upsert = vi.fn();
    const admin = createSupabaseAdminClientMock.getMockImplementation();
    createSupabaseAdminClientMock.mockImplementation(() => {
      const client = admin?.();
      return { ...client, from: (table: string) => {
        const query = client?.from(table);
        return table === "notifications" ? { ...query, upsert } : query;
      } };
    });

    const response = await GET(new Request("http://localhost/api/cron/notifications", {
      headers: { authorization: "Bearer test-secret" }
    }) as never);

    expect(response.status).toBe(200);
    expect(agreementFilters).toContainEqual(["status", "pending"]);
    expect(upsert).not.toHaveBeenCalled();
    const body = await response.json();
    expect(body.claimAttachmentsPurged).toBe(0);
    expect(body.customerAttachmentsPurged).toBe(0);
  });

  it("cierra las reservas de dealers aliados vencidas y reporta cuántas fueron", async () => {
    rpcMock.mockResolvedValue({ data: 3, error: null });

    const response = await GET(new Request("http://localhost/api/cron/notifications", {
      headers: { authorization: "Bearer test-secret" }
    }) as never);

    expect(response.status).toBe(200);
    expect(rpcMock).toHaveBeenCalledWith("expire_vehicle_reservations");
    expect((await response.json()).reservationsExpired).toBe(3);
  });

  it("marca las cuotas y cuentas vencidas de cada dealer y reporta cuántas", async () => {
    rpcMock.mockImplementation(async (name: string) =>
      name === "refresh_receivable_overdue"
        ? { data: { installments_marked: 4, receivables_defaulted: 2 }, error: null }
        : { data: 0, error: null });

    const response = await GET(new Request("http://localhost/api/cron/notifications", {
      headers: { authorization: "Bearer test-secret" }
    }) as never);

    expect(response.status).toBe(200);
    expect(rpcMock).toHaveBeenCalledWith("refresh_receivable_overdue", { p_dealer_id: "dealer-1" });
    const body = await response.json();
    expect(body.overdueInstallmentsMarked).toBe(4);
    expect(body.receivablesDefaulted).toBe(2);
  });

  it("si falla el proceso de vencidas, el cron termina igual", async () => {
    rpcMock.mockImplementation(async (name: string) =>
      name === "refresh_receivable_overdue" ? { data: null, error: { message: "boom" } } : { data: 0, error: null });

    const response = await GET(new Request("http://localhost/api/cron/notifications", {
      headers: { authorization: "Bearer test-secret" }
    }) as never);

    expect(response.status).toBe(200);
    expect((await response.json()).overdueInstallmentsMarked).toBe(0);
  });

  it("si falla el cierre de reservas, el cron termina igual y lo deja en el log", async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: "boom" } });

    const response = await GET(new Request("http://localhost/api/cron/notifications", {
      headers: { authorization: "Bearer test-secret" }
    }) as never);

    expect(response.status).toBe(200);
    expect((await response.json()).reservationsExpired).toBe(0);
  });

  it("agrega cuotas vencidas por encima de 1,000 y 20,000 filas por dealer antes de refrescar", async () => {
    const callOrder: string[] = [];
    const receivables = [
      { id: "rec-a", dealer_id: "dealer-1", currency: "DOP", status: "active" },
      { id: "rec-b", dealer_id: "dealer-other", currency: "USD", status: "active" }
    ];
    const amortizations = Array.from({ length: 20_001 }, (_, i) => ({
      id: `am-${i}`,
      dealer_id: "dealer-1",
      receivable_id: "rec-a",
      amount: 10,
      paid_amount: 0,
      status: i % 2 === 0 ? "overdue" : "pending",
      due_date: "2026-10-01"
    }));
    const upsertedAlerts: Array<Array<Record<string, unknown>>> = [];

    rpcMock.mockImplementation(async (name: string) => {
      callOrder.push(`rpc:${name}`);
      return name === "refresh_receivable_overdue"
        ? { data: { installments_marked: 10_000, receivables_defaulted: 1 }, error: null }
        : { data: 0, error: null };
    });

    createSupabaseAdminClientMock.mockReturnValue({
      rpc: rpcMock,
      from: (table: string) => {
        if (table === "dealers") {
          return createQuery({
            data: [{ id: "dealer-1", name: "Dealer", settings: {}, ecf_enabled: false, ecf_cert_meta: null, ecf_mandatory_at: null }],
            error: null
          });
        }
        if (table === "receivables") {
          let dealerFilter: unknown = null;
          let rangeBounds: [number, number] | null = null;
          const q: Query = {
            select: () => q,
            eq: (col, val) => {
              if (col === "dealer_id") dealerFilter = val;
              return q;
            },
            neq: () => q,
            in: () => q,
            is: () => q,
            not: () => q,
            gte: () => q,
            gt: () => q,
            lt: () => q,
            lte: () => q,
            order: () => q,
            limit: () => q,
            range: (from, to) => {
              rangeBounds = [from, to];
              callOrder.push(`read:receivables:${from}`);
              return q;
            },
            maybeSingle: async () => ({ data: null, error: null }),
            upsert: async () => ({ error: null }),
            update: () => q,
            then: (onFulfilled, onRejected) => {
              const filtered = receivables.filter((r) => !dealerFilter || r.dealer_id === dealerFilter);
              return Promise.resolve({
                data: rangeBounds ? filtered.slice(rangeBounds[0], rangeBounds[1] + 1) : filtered,
                error: null
              }).then(onFulfilled, onRejected);
            }
          };
          return q;
        }
        if (table === "amortizations") {
          let dealerFilter: unknown = null;
          let rangeBounds: [number, number] | null = null;
          const q: Query = {
            select: () => q,
            eq: (col, val) => {
              if (col === "dealer_id") dealerFilter = val;
              return q;
            },
            neq: () => q,
            in: () => q,
            is: () => q,
            not: () => q,
            gte: () => q,
            gt: () => q,
            lt: () => q,
            lte: () => q,
            order: () => q,
            limit: () => q,
            range: (from, to) => {
              rangeBounds = [from, to];
              callOrder.push(`read:amortizations:${from}`);
              return q;
            },
            maybeSingle: async () => ({ data: null, error: null }),
            upsert: async () => ({ error: null }),
            update: () => q,
            then: (onFulfilled, onRejected) => {
              const filtered = amortizations.filter((a) => !dealerFilter || a.dealer_id === dealerFilter);
              return Promise.resolve({
                data: rangeBounds ? filtered.slice(rangeBounds[0], rangeBounds[1] + 1) : filtered,
                error: null
              }).then(onFulfilled, onRejected);
            }
          };
          return q;
        }
        if (table === "notifications") {
          const q = createQuery({ data: [], error: null });
          q.upsert = async (rows: unknown) => {
            upsertedAlerts.push(rows as Array<Record<string, unknown>>);
            return { error: null };
          };
          return q;
        }
        return createQuery({ data: [], count: table === "vehicles" ? 10 : 0, error: null });
      },
      auth: { admin: { getUserById: vi.fn() } }
    });

    const response = await GET(new Request("http://localhost/api/cron/notifications", {
      headers: { authorization: "Bearer test-secret" }
    }) as never);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.cxcFailures).toBe(0);
    expect(callOrder.lastIndexOf("read:amortizations:20000")).toBeGreaterThan(-1);
    expect(callOrder.indexOf("rpc:refresh_receivable_overdue")).toBeGreaterThan(callOrder.lastIndexOf("read:amortizations:20000"));
    const flatAlerts = upsertedAlerts.flat();
    expect(flatAlerts).toHaveLength(1);
    expect(flatAlerts[0]?.type).toBe("cxc_overdue");
    expect(String(flatAlerts[0]?.title ?? "")).toContain("20001");
    expect(String(flatAlerts[0]?.body ?? "")).toContain("200,010.00");
  });

  it("si falla una página tardía de CxC para dealer-1, no llama refresh_receivable_overdue ni emite alerta CxC para dealer-1, reporta cxcFailures y mantiene categorías/otros dealers", async () => {
    logEventMock.mockReset();
    const refreshCalls: Array<unknown> = [];
    const upsertedByDealer: Array<Record<string, unknown>> = [];

    rpcMock.mockImplementation(async (name: string, args?: unknown) => {
      if (name === "refresh_receivable_overdue") {
        refreshCalls.push(args);
        return { data: { installments_marked: 1, receivables_defaulted: 1 }, error: null };
      }
      return { data: 0, error: null };
    });

    createSupabaseAdminClientMock.mockReturnValue({
      rpc: rpcMock,
      from: (table: string) => {
        if (table === "dealers") {
          return createQuery({
            data: [
              { id: "dealer-1", name: "Dealer 1", settings: { low_stock_threshold: 5 }, ecf_enabled: false, ecf_cert_meta: null, ecf_mandatory_at: null },
              { id: "dealer-2", name: "Dealer 2", settings: { low_stock_threshold: 0 }, ecf_enabled: false, ecf_cert_meta: null, ecf_mandatory_at: null }
            ],
            error: null
          });
        }
        if (table === "receivables") {
          let dealerId = "";
          const q: Query = {
            select: () => q,
            eq: (col, val) => {
              if (col === "dealer_id") dealerId = String(val);
              return q;
            },
            neq: () => q,
            in: () => q,
            is: () => q,
            not: () => q,
            gte: () => q,
            gt: () => q,
            lt: () => q,
            lte: () => q,
            order: () => q,
            limit: () => q,
            range: () => q,
            maybeSingle: async () => ({ data: null, error: null }),
            upsert: async () => ({ error: null }),
            update: () => q,
            then: (onFulfilled, onRejected) =>
              Promise.resolve({ data: [{ id: `rec-${dealerId}`, currency: "DOP", status: "active" }], error: null }).then(onFulfilled, onRejected)
          };
          return q;
        }
        if (table === "amortizations") {
          let dealerId = "";
          let rangeFrom = 0;
          const pageOne = Array.from({ length: 1000 }, (_, i) => ({
            id: `am-${i}`,
            receivable_id: "rec-dealer-1",
            amount: 50,
            paid_amount: 0,
            status: "overdue"
          }));
          const q: Query = {
            select: () => q,
            eq: (col, val) => {
              if (col === "dealer_id") dealerId = String(val);
              return q;
            },
            neq: () => q,
            in: () => q,
            is: () => q,
            not: () => q,
            gte: () => q,
            gt: () => q,
            lt: () => q,
            lte: () => q,
            order: () => q,
            limit: () => q,
            range: (from) => {
              rangeFrom = from;
              return q;
            },
            maybeSingle: async () => ({ data: null, error: null }),
            upsert: async () => ({ error: null }),
            update: () => q,
            then: (onFulfilled, onRejected) => {
              if (dealerId === "dealer-1") {
                return Promise.resolve(
                  rangeFrom >= 1000 ? { data: null, error: { message: "late amort page failure" } } : { data: pageOne, error: null }
                ).then(onFulfilled, onRejected);
              }
              return Promise.resolve({
                data: [{ id: "am-d2", receivable_id: "rec-dealer-2", amount: 250, paid_amount: 0, status: "overdue" }],
                error: null
              }).then(onFulfilled, onRejected);
            }
          };
          return q;
        }
        if (table === "notifications") {
          const q = createQuery({ data: [], error: null });
          q.upsert = async (rows: unknown) => {
            upsertedByDealer.push(...(rows as Array<Record<string, unknown>>));
            return { error: null };
          };
          return q;
        }
        if (table === "vehicles") {
          return createQuery({ data: [], count: 1, error: null });
        }
        return createQuery({ data: [], count: 0, error: null });
      },
      auth: { admin: { getUserById: vi.fn() } }
    });

    const response = await GET(new Request("http://localhost/api/cron/notifications", {
      headers: { authorization: "Bearer test-secret" }
    }) as never);

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.cxcFailures).toBe(1);
    expect(refreshCalls).toEqual([{ p_dealer_id: "dealer-2" }]);
    expect(upsertedByDealer.some((n) => n.dealer_id === "dealer-1" && n.type === "cxc_overdue")).toBe(false);
    expect(upsertedByDealer.some((n) => n.dealer_id === "dealer-1" && n.type === "low_stock")).toBe(true);
    expect(upsertedByDealer.some((n) => n.dealer_id === "dealer-2" && n.type === "cxc_overdue")).toBe(true);
    expect(logEventMock).toHaveBeenCalledWith(
      "error",
      "receivable_overdue_refresh_failed",
      expect.objectContaining({ dealerId: "dealer-1", message: "late amort page failure" })
    );
  });

  it("si falla el envío de correo, conserva la clave idempotente y no marca email_sent_at", async () => {
    const notificationsUpdateMock = vi.fn(() => createQuery({ data: [], error: null }));
    const upsertedRows: Array<Record<string, unknown>> = [];
    sendMailMock.mockResolvedValue({ sent: false });

    createSupabaseAdminClientMock.mockReturnValue({
      rpc: rpcMock,
      from: (table: string) => {
        if (table === "dealers") {
          return createQuery({
            data: [{ id: "dealer-1", name: "Dealer", settings: {}, ecf_enabled: false, ecf_cert_meta: null, ecf_mandatory_at: null }],
            error: null
          });
        }
        if (table === "receivables") {
          return createQuery({ data: [{ id: "rec-1", dealer_id: "dealer-1", currency: "DOP", status: "defaulted" }], error: null });
        }
        if (table === "amortizations") {
          return createQuery({ data: [{ id: "am-1", receivable_id: "rec-1", amount: 500, paid_amount: 0, status: "overdue" }], error: null });
        }
        if (table === "profiles") {
          return createQuery({ data: { id: "owner-1" }, error: null });
        }
        if (table === "notifications") {
          const q = createQuery({
            data: [{ id: "notif-1", type: "cxc_overdue", title: "Cuotas vencidas", body: "...", link: "/finance", app: "erp", created_at: "2026-12-07T00:00:00Z" }],
            error: null
          });
          q.upsert = async (rows: unknown) => {
            upsertedRows.push(...(rows as Array<Record<string, unknown>>));
            return { error: null };
          };
          q.update = notificationsUpdateMock;
          return q;
        }
        return createQuery({ data: [], count: table === "vehicles" ? 10 : 0, error: null });
      },
      auth: { admin: { getUserById: vi.fn().mockResolvedValue({ data: { user: { email: "owner@test.local" } }, error: null }) } }
    });

    const response = await GET(new Request("http://localhost/api/cron/notifications", {
      headers: { authorization: "Bearer test-secret" }
    }) as never);

    expect(response.status).toBe(200);
    expect(upsertedRows.some((r) => String(r.dedupe_key ?? "").startsWith("cxc-overdue:"))).toBe(true);
    expect(notificationsUpdateMock).not.toHaveBeenCalled();
  });
});
