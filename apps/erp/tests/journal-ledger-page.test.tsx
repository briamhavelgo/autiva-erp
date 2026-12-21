import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());

const { requireActiveDealerMock, createSupabaseServerClientMock, notFoundMock } = vi.hoisted(() => ({
  requireActiveDealerMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
  notFoundMock: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); })
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: requireActiveDealerMock }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: createSupabaseServerClientMock }));
vi.mock("next/navigation", () => ({ notFound: notFoundMock }));
vi.mock("@autiva/ui/components", () => ({}));
vi.mock("@/components/page-header", () => ({ PageHeader: () => null }));
vi.mock("@/lib/format", () => ({ fmtDate: () => "", fmtMoneyDecimal: () => "" }));

import LedgerPage from "@/app/(dashboard)/accounting/ledger/page";

describe("página del libro mayor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("niega el acceso al rol sin permiso financiero antes de crear el cliente de base de datos", async () => {
    requireActiveDealerMock.mockResolvedValue({ profile: { role: "service", dealer_id: "dealer-a" } });

    await expect(LedgerPage({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_NOT_FOUND");

    expect(notFoundMock).toHaveBeenCalledOnce();
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });
});
