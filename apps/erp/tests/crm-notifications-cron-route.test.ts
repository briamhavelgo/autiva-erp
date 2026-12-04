import { beforeEach, describe, expect, it, vi } from "vitest";

const { createSupabaseAdminClientMock, purgeOrphanClaimAttachmentsMock, rpcMock } = vi.hoisted(() => ({
  createSupabaseAdminClientMock: vi.fn(),
  purgeOrphanClaimAttachmentsMock: vi.fn(),
  rpcMock: vi.fn()
}));

vi.mock("server-only", () => ({}));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: createSupabaseAdminClientMock }));
vi.mock("@/lib/claim-attachments-cleanup", () => ({ purgeOrphanClaimAttachments: purgeOrphanClaimAttachmentsMock }));
vi.mock("@/lib/logger", () => ({ logEvent: vi.fn() }));
vi.mock("@/lib/mailer", () => ({ sendMail: vi.fn() }));
vi.mock("@/lib/notification-email", () => ({ renderNotificationDigest: vi.fn() }));

import { GET } from "@/app/api/cron/notifications/route";

type QueryResult = { data: unknown; count?: number; error: null };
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
  maybeSingle: () => Promise<QueryResult>;
  upsert: (...args: unknown[]) => Promise<{ error: null }>;
  then: Promise<QueryResult>["then"];
};

function createQuery(result: QueryResult, agreementsFilters: Array<[string, unknown]> = []): Query {
  const promise = Promise.resolve(result);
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
    maybeSingle: async () => result,
    upsert: async () => ({ error: null }),
    then: promise.then.bind(promise)
  };
  return query;
}

describe("GET /api/cron/notifications CRM agreements", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", "test-secret");
    purgeOrphanClaimAttachmentsMock.mockResolvedValue(0);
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
    expect((await response.json()).claimAttachmentsPurged).toBe(0);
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
});
