import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminFrom: vi.fn(),
  rpc: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  getUser: vi.fn()
}));

type Result = { data?: unknown; error?: { message: string } | null };
type Builder = {
  select: () => Builder;
  insert: (row: unknown) => Builder;
  update: (row: unknown) => Builder;
  eq: () => Builder;
  order: () => Builder;
  limit: () => Builder;
  maybeSingle: () => Promise<Result>;
  single: () => Promise<Result>;
  then: (resolve: (value: Result) => unknown) => Promise<unknown>;
};

function builder(result: Result, onWrite?: (value: unknown) => void, singleResult: Result = result): Builder {
  const query: Builder = {
    select: () => query,
    insert: (row) => { onWrite?.(row); return query; },
    update: (row) => { onWrite?.(row); return query; },
    eq: () => query,
    order: () => query,
    limit: () => query,
    maybeSingle: async () => result,
    single: async () => singleResult,
    then: (resolve) => Promise.resolve(result).then(resolve)
  };
  return query;
}

vi.mock("@autiva/database", () => ({ createSupabaseServerClient: async () => ({ auth: { getUser: mocks.getUser } }) }));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ from: mocks.adminFrom, rpc: mocks.rpc }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (form: FormData, dealer: string, actor: string) => Promise<unknown>) =>
    (_previous: unknown, form: FormData) => action(form, "dealer-1", "actor-1")
}));

import { activateAccountingProfileAction, saveAccountingProfileAction } from "@/app/(dashboard)/accounting/settings/actions";

function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  data.set("legal_name", "Dealer Contable SRL");
  data.set("document_type", "rnc");
  data.set("document_number", "131-00000-1");
  data.set("framework_code", "niif_pymes");
  data.set("framework_name", "NIIF para Pymes");
  data.set("base_currency", "DOP");
  data.set("presentation_currency", "DOP");
  data.set("fiscal_year_start_month", "1");
  for (const [key, value] of Object.entries(overrides)) data.set(key, value);
  return data;
}

function activationForm(overrides: Record<string, string> = {}) {
  const data = new FormData();
  data.set("profile_id", "a7100000-0000-4000-8000-000000000001");
  data.set("approver_name", "Contadora QA");
  data.set("approver_function", "Contadora");
  data.set("evidence_reference", "Aprobación QA");
  data.set("effective_from", "2026-11-11");
  for (const [key, value] of Object.entries(overrides)) data.set(key, value);
  return data;
}

describe("accounting profile actions", () => {
  it("crea una versión borrador nueva cuando no hay versiones", async () => {
    let inserted: Record<string, unknown> | null = null;
    mocks.adminFrom.mockImplementation((table: string) => {
      if (table === "profiles") return builder({ data: { role: "owner", is_active: true }, error: null });
      if (table === "dealer_accounting_profiles") return builder(
        { data: null, error: null },
        (row) => { inserted = row as Record<string, unknown>; },
        { data: { id: "p1", version: 1 }, error: null }
      );
      return builder({ data: null, error: null });
    });

    const result = await saveAccountingProfileAction({}, form());
    expect(result).toHaveProperty("success");
    expect(inserted).toMatchObject({ dealer_id: "dealer-1", version: 1, status: "draft", document_number: "131000001" });
  });

  it("rechaza USD como moneda base antes de consultar o guardar el perfil", async () => {
    mocks.adminFrom.mockClear();

    expect(await saveAccountingProfileAction({}, form({ base_currency: "USD" }))).toHaveProperty("error");
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });

  it("actualiza el borrador existente en vez de duplicarlo", async () => {
    let updated: Record<string, unknown> | null = null;
    mocks.adminFrom.mockImplementation((table: string) => {
      if (table === "profiles") return builder({ data: { role: "owner", is_active: true }, error: null });
      if (table === "dealer_accounting_profiles") {
        return builder({ data: { id: "p1", version: 3, status: "draft" }, error: null }, (row) => { updated = row as Record<string, unknown>; });
      }
      return builder({ data: null, error: null });
    });

    const result = await saveAccountingProfileAction({}, form());
    expect(result).toHaveProperty("success");
    expect(updated).toMatchObject({ framework_code: "niif_pymes" });
    expect(updated).not.toHaveProperty("dealer_id");
  });

  it("rechaza a finanzas como editor de la configuración", async () => {
    mocks.adminFrom.mockImplementation((table: string) =>
      table === "profiles" ? builder({ data: { role: "finance", is_active: true }, error: null }) : builder({ data: null, error: null })
    );
    expect(await saveAccountingProfileAction({}, form())).toMatchObject({ error: expect.stringMatching(/owner o admin/i) });
  });

  it("activa el perfil con el aprobador y la evidencia", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "actor-1" } } });
    mocks.adminFrom.mockImplementation((table: string) =>
      table === "profiles" ? builder({ data: { role: "owner", is_active: true }, error: null }) : builder({ data: null, error: null })
    );
    mocks.rpc.mockResolvedValueOnce({ error: null });

    expect(await activateAccountingProfileAction({}, activationForm())).toHaveProperty("success");
    expect(mocks.rpc).toHaveBeenCalledWith("activate_dealer_accounting_profile", expect.objectContaining({
      p_profile_id: "a7100000-0000-4000-8000-000000000001",
      p_actor_id: "actor-1",
      p_approver_name: "Contadora QA",
      p_evidence_reference: "Aprobación QA"
    }));
  });

  it("rechaza una vigencia futura antes de llamar al RPC", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "actor-1" } } });
    mocks.adminFrom.mockImplementation((table: string) =>
      table === "profiles" ? builder({ data: { role: "owner", is_active: true }, error: null }) : builder({ data: null, error: null })
    );
    mocks.rpc.mockClear();
    expect(await activateAccountingProfileAction({}, activationForm({ effective_from: "2999-01-01" }))).toMatchObject({ error: expect.stringMatching(/vigencia no puede ser futura/i) });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("no permite que finanzas active el perfil", async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: "actor-1" } } });
    mocks.adminFrom.mockImplementation((table: string) =>
      table === "profiles" ? builder({ data: { role: "finance", is_active: true }, error: null }) : builder({ data: null, error: null })
    );
    mocks.rpc.mockClear();
    expect(await activateAccountingProfileAction({}, activationForm())).toMatchObject({ error: expect.stringMatching(/owner o admin/i) });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
