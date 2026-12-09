import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  serverFrom: vi.fn(),
  adminFrom: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: vi.fn(async () => ({ from: mocks.serverFrom }))
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc, from: mocks.adminFrom })
}));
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

function setup({
  account = { id: "bank-1", currency: "DOP" },
  rpc = { data: null, error: null },
  savedImport = { data: { total_lines: 1 }, error: null }
}: {
  account?: { id: string; currency: string } | null;
  rpc?: { data: unknown; error: { message: string; code?: string } | null };
  savedImport?: { data: { total_lines: number } | null; error: { message: string } | null };
} = {}) {
  const accountQuery = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue({ data: account, error: null })
  };
  accountQuery.select.mockReturnValue(accountQuery);
  accountQuery.eq.mockReturnValue(accountQuery);
  mocks.serverFrom.mockReturnValue(accountQuery);
  mocks.rpc.mockResolvedValue(rpc);
  const savedImportQuery = {
    select: vi.fn(),
    eq: vi.fn(),
    maybeSingle: vi.fn().mockResolvedValue(savedImport)
  };
  savedImportQuery.select.mockReturnValue(savedImportQuery);
  savedImportQuery.eq.mockReturnValue(savedImportQuery);
  mocks.adminFrom.mockReturnValue(savedImportQuery);
  return { accountQuery, savedImportQuery };
}

function form(content: string, bankAccountId = "bank-1") {
  const data = new FormData();
  data.set("bank_account_id", bankAccountId);
  data.set("file", new File([content], "extracto.csv", { type: "text/csv" }));
  return data;
}

function successfulRpc() {
  return { data: "import-new", error: null };
}

describe("importar extracto bancario mediante RPC atómico", () => {
  it("valida la cuenta por dealer y delega hash/deduplicación e inserción en un único RPC", async () => {
    vi.clearAllMocks();
    const { accountQuery } = setup();
    const content = [HEADER, CARGO, CREDITO].join("\n");
    mocks.rpc.mockResolvedValue(successfulRpc());

    const result = await importBankStatementAction({}, form(content));

    expect(result).toEqual({ success: "Extracto importado (1 nueva; 1 omitida por duplicado)" });
    expect(mocks.serverFrom).toHaveBeenCalledExactlyOnceWith("bank_accounts");
    expect(accountQuery.eq.mock.calls).toEqual([
      ["id", "bank-1"],
      ["dealer_id", "dealer-1"]
    ]);
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("import_bank_statement_atomic", expect.objectContaining({
      p_dealer_id: "dealer-1",
      p_actor_id: "user-1",
      p_bank_account_id: "bank-1",
      p_file_name: "extracto.csv",
      p_file_sha256: createHash("sha256").update(content, "utf8").digest("hex"),
      p_timezone: "America/Santo_Domingo",
    }));
    expect(mocks.adminFrom).toHaveBeenCalledExactlyOnceWith("bank_statement_imports");
    const [, savedIdFilter] = mocks.adminFrom.mock.results[0]!.value.eq.mock.calls[0]!;
    const [, savedDealerFilter] = mocks.adminFrom.mock.results[0]!.value.eq.mock.calls[1]!;
    expect([savedIdFilter, savedDealerFilter]).toEqual(["import-new", "dealer-1"]);
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      meta: expect.objectContaining({ total_lines: 1 })
    }));
    const [, rpcArgs] = mocks.rpc.mock.calls[0]!;
    expect(rpcArgs.p_lines).toHaveLength(2);
    expect(rpcArgs.p_lines[0]).toMatchObject({
      line_no: 1,
      description: "CARGO CENTAVOS",
      reference: "REF-1",
      debit_cents: 5555,
      credit_cents: 0
    });
    expect(rpcArgs.p_lines[1]).toMatchObject({
      line_no: 2,
      description: "CREDITO CENTAVOS",
      reference: "REF-2",
      debit_cents: 0,
      credit_cents: 9999
    });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: "create",
      entity: "bank_statement_import",
      entityId: "import-new",
      dealerId: "dealer-1",
      meta: expect.objectContaining({
        bank_account_id: "bank-1",
        total_lines: 1,
        file_sha256: createHash("sha256").update(content, "utf8").digest("hex")
      })
    }));
    expect(mocks.revalidatePath).toHaveBeenCalledExactlyOnceWith("/accounting/bank-reconciliation");
  });

  it("devuelve el mensaje de extracto duplicado desde la RPC sin auditar ni revalidar", async () => {
    vi.clearAllMocks();
    setup({
      rpc: {
        data: null,
        error: { code: "23505", message: "internal duplicate details" }
      }
    });

    const result = await importBankStatementAction({}, form([HEADER, CARGO].join("\n")));

    expect(result).toEqual({ error: "Este extracto ya fue importado previamente para la cuenta seleccionada." });
    expect(mocks.rpc).toHaveBeenCalledOnce();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("devuelve el mensaje de cero líneas nuevas sin crear efectos de acción", async () => {
    vi.clearAllMocks();
    setup({
      rpc: {
        data: null,
        error: { code: "P0003", message: "internal no-new-lines details" }
      }
    });

    const result = await importBankStatementAction({}, form([HEADER, CARGO].join("\n")));

    expect(result).toEqual({ error: "El extracto no contiene líneas nuevas para importar." });
    expect(mocks.rpc).toHaveBeenCalledOnce();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("no expone errores internos de la RPC", async () => {
    vi.clearAllMocks();
    setup({ rpc: { data: null, error: { code: "XX000", message: "permission denied on bank_statement_lines" } } });

    const result = await importBankStatementAction({}, form([HEADER, CARGO].join("\n")));

    expect(result).toEqual({ error: "No se pudo importar el extracto bancario." });
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("si falla la lectura del total después de guardar, informa éxito sin conteos ni reintento", async () => {
    vi.clearAllMocks();
    const content = [HEADER, CARGO, CREDITO].join("\n");
    setup({
      rpc: successfulRpc(),
      savedImport: { data: null, error: { message: "read failed" } }
    });

    const result = await importBankStatementAction({}, form(content));

    expect(result).toEqual({ success: "Extracto importado." });
    expect(mocks.rpc).toHaveBeenCalledOnce();
    expect(mocks.logAudit).toHaveBeenCalledOnce();
    expect(mocks.revalidatePath).toHaveBeenCalledOnce();
  });

  it("rechaza una respuesta exitosa incompleta sin confiar en su forma", async () => {
    vi.clearAllMocks();
    setup({ rpc: { data: null, error: null } });

    const result = await importBankStatementAction({}, form([HEADER, CARGO].join("\n")));

    expect(result).toEqual({ error: "No se pudo importar el extracto bancario." });
    expect(mocks.rpc).toHaveBeenCalledOnce();
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("mantiene la validación de cuenta no encontrada sin invocar la RPC", async () => {
    vi.clearAllMocks();
    setup({ account: null });

    const result = await importBankStatementAction({}, form([HEADER, CARGO].join("\n")));

    expect(result).toEqual({ error: "Cuenta bancaria no encontrada" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("mantiene la validación CSV antes de invocar la RPC", async () => {
    vi.clearAllMocks();
    setup();

    const result = await importBankStatementAction({}, form("solo encabezado"));

    expect(result).toEqual({ error: "El extracto debe incluir encabezados y al menos una línea de movimiento." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});
