import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminFrom: vi.fn(),
  serverFrom: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: vi.fn(async () => ({ from: mocks.serverFrom }))
}));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ from: mocks.adminFrom }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "dealer-1", "user-1")
}));

import { importBankStatementAction } from "@/app/(dashboard)/accounting/bank-reconciliation/actions";

const HEADER = "fecha,descripcion,referencia,debito,credito,saldo";
const CARGO = "2026-12-09,CARGO CENTAVOS,REF-1,55.55,,";
const CREDITO = "2026-12-09,CREDITO CENTAVOS,REF-2,,99.99,";

function setup(existingLines: Array<Record<string, unknown>>) {
  const insertedLines: Array<Record<string, unknown>[]> = [];
  const insertedImports: Array<Record<string, unknown>> = [];
  mocks.serverFrom.mockImplementation(() => {
    const self: any = {
      select: () => self,
      eq: () => self,
      maybeSingle: async () => ({ data: { id: "bank-1", currency: "DOP" }, error: null })
    };
    return self;
  });
  mocks.adminFrom.mockImplementation((table: string) => {
    const self: any = {
      select: () => self,
      eq: () => self,
      neq: () => self,
      gte: () => self,
      lte: () => self,
      order: () => self,
      single: async () => ({ data: { id: "import-new" }, error: null }),
      maybeSingle: async () => ({ data: null, error: null }),
      range: async () => ({ data: existingLines, error: null }),
      delete: () => self,
      insert: (value: any) => {
        if (table === "bank_statement_lines") { insertedLines.push(value); return Promise.resolve({ error: null }); }
        insertedImports.push(value);
        return self;
      }
    };
    return self;
  });
  return { insertedLines, insertedImports };
}

function form(content: string) {
  const data = new FormData();
  data.set("bank_account_id", "bank-1");
  data.set("file", new File([content], "extracto.csv", { type: "text/csv" }));
  return data;
}

const existing = (over: Record<string, unknown>) => ({
  posted_on: "2026-12-09", description: "CARGO CENTAVOS", reference: "REF-1", debit_cents: 5555, credit_cents: 0, currency: "DOP", ...over
});

describe("importar extracto bancario: líneas ya importadas (H-3)", () => {
  it("rechaza un extracto con otros bytes cuyas líneas ya están en la cuenta, sin crear nada", async () => {
    vi.clearAllMocks();
    const { insertedLines, insertedImports } = setup([existing({}), existing({ description: "CREDITO CENTAVOS", reference: "REF-2", debit_cents: 0, credit_cents: 9999 })]);

    const result = await importBankStatementAction({}, form([HEADER, CARGO, CREDITO, "", ""].join("\n")));

    expect(result).toEqual({ error: "Todas las líneas de este extracto ya estaban importadas para la cuenta seleccionada." });
    expect(insertedImports).toEqual([]);
    expect(insertedLines).toEqual([]);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("importa solo las líneas nuevas cuando el extracto se solapa y lo dice", async () => {
    vi.clearAllMocks();
    const { insertedLines, insertedImports } = setup([existing({})]);

    const result = await importBankStatementAction({}, form([HEADER, CARGO, CREDITO].join("\n")));

    expect(result).toEqual({ success: "Extracto importado (1 líneas nuevas; 1 ya estaban importadas)" });
    expect(insertedImports[0]).toMatchObject({ total_lines: 1 });
    expect(insertedLines[0]).toHaveLength(1);
    expect(insertedLines[0]![0]).toMatchObject({ description: "CREDITO CENTAVOS", credit_cents: 9999, import_id: "import-new" });
  });

  it("importa todo cuando la cuenta no tiene esas líneas", async () => {
    vi.clearAllMocks();
    const { insertedLines } = setup([]);

    const result = await importBankStatementAction({}, form([HEADER, CARGO, CREDITO].join("\n")));

    expect(result).toEqual({ success: "Extracto importado (2 líneas)" });
    expect(insertedLines[0]).toHaveLength(2);
  });
});
