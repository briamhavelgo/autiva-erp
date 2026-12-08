import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ adminFrom: vi.fn(), adminRpc: vi.fn(), logAudit: vi.fn(), revalidatePath: vi.fn() }));

vi.mock("@autiva/database", () => ({ createSupabaseServerClient: async () => ({ from: vi.fn() }) }));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ from: mocks.adminFrom, rpc: mocks.adminRpc }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "dealer-1", "user-1")
}));

import { transferFundsAction } from "@/app/(dashboard)/finance/actions";

type Row = Record<string, unknown>;

function form(values: Record<string, string>) {
  const result = new FormData();
  for (const [key, value] of Object.entries(values)) result.set(key, value);
  return result;
}

const base = { from: "bank:bank-a", to: "bank:bank-b", amount: "3000", date: "2026-12-08" };

describe("transferencias: cuenta contable obligatoria", () => {
  let rules: Row[];
  let banks: Record<string, Row>;
  let boxes: Record<string, Row>;

  beforeEach(() => {
    vi.clearAllMocks();
    rules = [];
    banks = { "bank-a": { name: "Banco A", accounting_account_id: "acc-a" }, "bank-b": { name: "Segundo Banco", accounting_account_id: "acc-b" } };
    boxes = { "box-1": { name: "Caja Taller", accounting_account_id: null } };
    mocks.adminRpc.mockResolvedValue({ data: null, error: null });
    mocks.adminFrom.mockImplementation((table: string) => {
      const filters: Record<string, unknown> = {};
      const self: any = {
        select: () => self,
        eq: (key: string, value: unknown) => { filters[key] = value; return self; },
        in: () => self,
        maybeSingle: async () => ({
          data: (table === "bank_accounts" ? banks : boxes)[String(filters.id)] ?? null,
          error: null
        }),
        then: (resolve: (value: { data: Row[]; error: null }) => unknown) =>
          Promise.resolve({ data: table === "accounting_posting_rules" ? rules : [], error: null }).then(resolve)
      };
      return self;
    });
  });

  it("registra la transferencia cuando origen y destino tienen cuenta contable", async () => {
    expect(await transferFundsAction({}, form(base))).toEqual({ success: "Transferencia registrada" });
    expect(mocks.adminRpc).toHaveBeenCalledWith("transfer_funds", expect.objectContaining({ p_to_bank_id: "bank-b", p_amount: 3000 }));
  });

  it("bloquea antes de registrar si el destino no tiene cuenta contable ni regla que la reemplace", async () => {
    banks["bank-b"] = { name: "Segundo Banco", accounting_account_id: null };
    const result = await transferFundsAction({}, form(base)) as { error?: string };
    expect(result.error).toContain("La cuenta bancaria «Segundo Banco» no tiene cuenta contable");
    expect(result.error).toContain("no se podría contabilizar después");
    expect(mocks.adminRpc).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("nombra la caja cuando es la que no tiene cuenta contable", async () => {
    const result = await transferFundsAction({}, form({ ...base, from: "cash:box-1" })) as { error?: string };
    expect(result.error).toContain("La caja «Caja Taller» no tiene cuenta contable");
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("deja pasar una cuenta sin cuenta propia si la regla de transferencia del rol la cubre, como hace transfer_funds", async () => {
    banks["bank-b"] = { name: "Segundo Banco", accounting_account_id: null };
    rules = [{ role: "bank", account_id: "rule-bank-account" }];
    expect(await transferFundsAction({}, form(base))).toEqual({ success: "Transferencia registrada" });
    expect(mocks.adminRpc).toHaveBeenCalledTimes(1);
  });

  it("una regla de banco no cubre a una caja sin cuenta", async () => {
    rules = [{ role: "bank", account_id: "rule-bank-account" }];
    const result = await transferFundsAction({}, form({ ...base, from: "cash:box-1" })) as { error?: string };
    expect(result.error).toContain("La caja «Caja Taller»");
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("ignora una regla sin cuenta asignada", async () => {
    banks["bank-b"] = { name: "Segundo Banco", accounting_account_id: null };
    rules = [{ role: "bank", account_id: null }];
    const result = await transferFundsAction({}, form(base)) as { error?: string };
    expect(result.error).toContain("Segundo Banco");
  });

  it("si la cuenta no existe, deja que transfer_funds responda con su propio error", async () => {
    banks = {};
    mocks.adminRpc.mockResolvedValue({ data: null, error: { message: "La cuenta de origen no existe" } });
    const result = await transferFundsAction({}, form(base)) as { error?: string };
    expect(mocks.adminRpc).toHaveBeenCalledTimes(1);
    expect(result.error).toBeTruthy();
  });
});
