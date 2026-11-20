import { beforeEach, describe, expect, it, vi } from "vitest";

const { createSupabaseAdminClientMock, logEventMock, listMock, removeMock } = vi.hoisted(() => ({
  createSupabaseAdminClientMock: vi.fn(),
  logEventMock: vi.fn(),
  listMock: vi.fn(),
  removeMock: vi.fn()
}));

vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: createSupabaseAdminClientMock }));
vi.mock("@/lib/logger", () => ({ logEvent: logEventMock }));

import { purgeOrphanClaimAttachments } from "@/lib/claim-attachments-cleanup";

const old = "2026-11-18T00:00:00.000Z";
const young = "2026-11-20T00:00:00.000Z";

function setup(rows: Array<{ file_path: string }> = []) {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    then: (resolve: (result: { data: Array<{ file_path: string }>; error: null }) => unknown) =>
      Promise.resolve({ data: rows, error: null }).then(resolve)
  };
  createSupabaseAdminClientMock.mockReturnValue({
    from: vi.fn(() => query),
    storage: { from: vi.fn(() => ({ list: listMock, remove: removeMock })) }
  });
  listMock.mockImplementation(async (folder: string) => ({
    data: folder === "dealer-1"
      ? [{ name: "claim-1", id: null }]
      : [
          { name: "orphan-old.pdf", id: "object-1", created_at: old },
          { name: "attached-old.pdf", id: "object-2", created_at: old },
          { name: "orphan-young.pdf", id: "object-3", created_at: young }
        ],
    error: null
  }));
  removeMock.mockResolvedValue({ data: [], error: null });
  return { query };
}

describe("purgeOrphanClaimAttachments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-20T12:00:00.000Z"));
  });

  it("deletes only orphaned objects older than 24 hours", async () => {
    setup([{ file_path: "dealer-1/claim-1/attached-old.pdf" }]);

    const count = await purgeOrphanClaimAttachments("dealer-1");

    expect(count).toBe(1);
    expect(removeMock).toHaveBeenCalledWith(["dealer-1/claim-1/orphan-old.pdf"]);
  });

  it("logs Storage errors and resolves without throwing", async () => {
    setup();
    listMock.mockRejectedValueOnce(new Error("Storage unavailable"));

    await expect(purgeOrphanClaimAttachments("dealer-1")).resolves.toBe(0);
    expect(logEventMock).toHaveBeenCalledWith("error", expect.any(String), expect.objectContaining({
      dealerId: "dealer-1",
      message: "Storage unavailable"
    }));
  });
});
