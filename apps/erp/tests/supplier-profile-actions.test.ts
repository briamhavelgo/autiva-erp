import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  currentSupplier: { id: "s1", is_foreign: true } as { id: string; is_foreign: boolean } | null,
  update: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  queryScopes: [] as { column: string; value: string }[]
}));

vi.mock("@autiva/database", () => ({ createSupabaseServerClient: async () => ({ from: mocks.from }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (previous: unknown, formData: FormData) => action(formData, "d1", "u1")
}));

import { updateSupplierProfileAction } from "@/app/(dashboard)/finance/suppliers/actions";

const VALID_RNC = "131000045";

function form(overrides: Record<string, string> = {}) {
  const values = {
    supplier_id: "11111111-1111-4111-8111-111111111111",
    name: "Proveedor",
    supplier_type: "foreign",
    document_type: "",
    document: "",
    phone: "",
    phone_secondary: "",
    email: "",
    contact_name: "",
    address: "",
    payment_terms_days: "",
    default_expense_type: "",
    itbis_retention_pct: "0",
    isr_retention_type: "",
    bank_name: "",
    bank_account_number: "",
    bank_account_type: "checking",
    is_active: "on",
    ...overrides
  };
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.currentSupplier = { id: "s1", is_foreign: true };
  mocks.queryScopes = [];
  mocks.update.mockResolvedValue({ error: null });
  mocks.from.mockImplementation((table: string) => {
    if (table === "suppliers") {
      return {
        select: (columns: string) => ({
          eq: (column: string, value: string) => {
            mocks.queryScopes.push({ column, value });
            return {
              eq: (nextColumn: string, nextValue: string) => {
                mocks.queryScopes.push({ column: nextColumn, value: nextValue });
                return {
                  maybeSingle: async () => columns === "id, is_foreign"
                    ? { data: mocks.currentSupplier, error: null }
                    : { data: [], error: null }
                };
              },
              neq: () => ({ not: () => ({ limit: async () => ({ data: [], error: null }) }) })
            };
          }
        }),
        update: (payload: unknown) => {
          mocks.update(payload);
          return { eq: () => ({ eq: async () => ({ error: null }) }) };
        }
      };
    }
    return { delete: () => ({ eq: () => ({ eq: async () => ({ error: null }) }) }) };
  });
});

describe("updateSupplierProfileAction", () => {
  it("preserves a foreign supplier's existing document while editing contact and inactive status", async () => {
    const result = await updateSupplierProfileAction({}, form({
      phone: "809-555-0100",
      document: VALID_RNC,
      document_type: "rnc",
      is_active: ""
    }));

    expect(result).toMatchObject({ success: expect.any(String) });
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      phone: "809-555-0100",
      is_active: false
    }));
    const payload = mocks.update.mock.calls[0]?.[0] ?? {};
    expect(payload).not.toHaveProperty("rnc");
    expect(payload).not.toHaveProperty("document_type");
    expect(mocks.queryScopes).toContainEqual({ column: "dealer_id", value: "d1" });
  });

  it("updates a national supplier's document from the submitted form", async () => {
    mocks.currentSupplier = { id: "s1", is_foreign: false };

    await updateSupplierProfileAction({}, form({
      supplier_type: "formal",
      document_type: "rnc",
      document: VALID_RNC
    }));

    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({
      rnc: VALID_RNC,
      document_type: "rnc"
    }));
  });

  it("does not update a supplier outside the current dealer", async () => {
    mocks.currentSupplier = null;

    const result = await updateSupplierProfileAction({}, form());

    expect(result).toEqual({ error: "El proveedor no existe en este concesionario" });
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.queryScopes).toContainEqual({ column: "dealer_id", value: "d1" });
  });
});
