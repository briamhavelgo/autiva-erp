import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  existingRows: [] as { id: string; name: string; rnc: string | null }[],
  lookupError: null as { message: string } | null,
  insert: vi.fn(),
  insertResult: { data: null as { id: string; name: string; rnc: string | null } | null, error: null as { code?: string; message?: string } | null }
}));

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) => {
    const wrapped = (_previous: unknown, formData: FormData) => action(formData, "f2333333-3333-4333-8333-000000000001", "f2333333-3333-4333-8333-000000000011");
    (wrapped as unknown as { module: string }).module = module;
    return wrapped;
  }
}));

import { createSupplierQuickAction } from "@/app/(dashboard)/finance/supplier-actions";
import {
  findSupplierByDocument,
  inferSupplierDocumentType,
  normalizeSupplierDocument,
  parseQuickSupplier,
  quickSupplierErrorMessage,
  toQuickSupplier
} from "@/lib/supplier-quick-create";

const VALID_RNC = "131000002";
const INVALID_RNC = "131000003";

function raw(overrides: Record<string, unknown> = {}) {
  return { name: "Repuestos del Caribe", document_type: "rnc", document: VALID_RNC, phone: "", email: "", ...overrides };
}

function form(overrides: Record<string, string> = {}) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(raw(overrides))) formData.set(key, String(value));
  return formData;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.existingRows = [];
  mocks.lookupError = null;
  mocks.insertResult = { data: { id: "s-new", name: "Repuestos del Caribe", rnc: VALID_RNC }, error: null };
  mocks.insert.mockImplementation(() => ({
    select: () => ({ maybeSingle: async () => mocks.insertResult })
  }));
  mocks.serverFrom.mockImplementation(() => ({
    select: () => ({
      eq: () => ({
        not: () => ({
          limit: async () => ({ data: mocks.lookupError ? null : mocks.existingRows, error: mocks.lookupError })
        })
      })
    }),
    insert: mocks.insert
  }));
});

describe("normalización del documento", () => {
  it("quita guiones, espacios y cualquier carácter que no sea un dígito", () => {
    expect(normalizeSupplierDocument("1-31-00000-2")).toBe("131000002");
    expect(normalizeSupplierDocument(" 001 0000000-9 ")).toBe("00100000009");
    expect(normalizeSupplierDocument("")).toBe("");
  });

  it("11 dígitos es cédula y el resto RNC", () => {
    expect(inferSupplierDocumentType("00100000009")).toBe("cedula");
    expect(inferSupplierDocumentType(VALID_RNC)).toBe("rnc");
    expect(inferSupplierDocumentType("")).toBe("rnc");
  });

  it("convierte una fila de la base al formato del diálogo", () => {
    expect(toQuickSupplier({ id: "s1", name: "Acme", rnc: "1-31-00000-2" })).toEqual({
      id: "s1", name: "Acme", document: "131000002", documentType: "rnc"
    });
    expect(toQuickSupplier({ id: "s2", name: "Sin documento", rnc: null })).toEqual({
      id: "s2", name: "Sin documento", document: "", documentType: "rnc"
    });
  });
});

describe("parseQuickSupplier", () => {
  it("acepta un RNC con su dígito verificador y lo deja sin guiones", () => {
    const result = parseQuickSupplier(raw({ document: "1-31-00000-2" }));
    expect(result).toEqual({
      ok: true,
      data: { name: "Repuestos del Caribe", document: VALID_RNC, documentType: "rnc", phone: null, email: null }
    });
  });

  it("acepta una cédula válida", () => {
    const result = parseQuickSupplier(raw({ document_type: "cedula", document: "001-0000000-9" }));
    expect(result).toMatchObject({ ok: true, data: { document: "00100000009", documentType: "cedula" } });
  });

  it("rechaza un RNC con el dígito verificador incorrecto", () => {
    expect(parseQuickSupplier(raw({ document: INVALID_RNC }))).toEqual({
      ok: false, error: "El RNC no es válido: revisa el dígito verificador"
    });
  });

  it("rechaza una cédula con el dígito verificador incorrecto", () => {
    expect(parseQuickSupplier(raw({ document_type: "cedula", document: "00100000010" }))).toEqual({
      ok: false, error: "La cédula no es válida: revisa el dígito verificador"
    });
  });

  it("rechaza un número con otra cantidad de dígitos", () => {
    expect(parseQuickSupplier(raw({ document: "1310000" }))).toEqual({ ok: false, error: "El RNC debe tener 9 dígitos" });
    expect(parseQuickSupplier(raw({ document_type: "cedula", document: VALID_RNC }))).toEqual({
      ok: false, error: "La cédula debe tener 11 dígitos"
    });
  });

  it("exige nombre, tipo y número", () => {
    expect(parseQuickSupplier(raw({ name: " a " }))).toMatchObject({ ok: false, error: expect.stringContaining("nombre") });
    expect(parseQuickSupplier(raw({ document_type: "pasaporte" }))).toMatchObject({ ok: false, error: "Elige RNC o cédula" });
    expect(parseQuickSupplier(raw({ document: "  " }))).toMatchObject({ ok: false, error: expect.stringContaining("RNC o la cédula") });
  });

  it("valida el correo solo si se escribe", () => {
    expect(parseQuickSupplier(raw({ email: "no-es-correo" }))).toEqual({ ok: false, error: "El correo no es válido" });
    expect(parseQuickSupplier(raw({ email: "compras@acme.do", phone: "809-555-0100" }))).toMatchObject({
      ok: true, data: { email: "compras@acme.do", phone: "809-555-0100" }
    });
  });
});

describe("findSupplierByDocument", () => {
  it("encuentra el proveedor aunque el existente tenga el RNC con guiones", () => {
    const rows = [{ id: "a", rnc: "1-31-00000-2" }, { id: "b", rnc: null }, { id: "c", rnc: "101010101" }];
    expect(findSupplierByDocument(rows, VALID_RNC)?.id).toBe("a");
    expect(findSupplierByDocument(rows, "999999999")).toBeNull();
  });
});

describe("quickSupplierErrorMessage", () => {
  it("explica la falta de permiso", () => {
    expect(quickSupplierErrorMessage({ code: "42501" }, "x")).toContain("Tu rol no puede crear proveedores");
    expect(quickSupplierErrorMessage({ code: "XX000" }, "No se pudo")).toBe("No se pudo");
    expect(quickSupplierErrorMessage(null, "No se pudo")).toBe("No se pudo");
  });
});

describe("createSupplierQuickAction", () => {
  it("se protege con el permiso finance.suppliers", () => {
    expect((createSupplierQuickAction as unknown as { module: string }).module).toBe("finance.suppliers");
  });

  it("crea el proveedor con el documento sin guiones y devuelve el proveedor", async () => {
    const result = await createSupplierQuickAction({}, form({ document: "1-31-00000-2", phone: "809-555-0100" }));

    expect(mocks.insert).toHaveBeenCalledWith({
      dealer_id: "f2333333-3333-4333-8333-000000000001",
      name: "Repuestos del Caribe",
      rnc: VALID_RNC,
      phone: "809-555-0100",
      email: null
    });
    expect(result).toEqual({
      success: "Proveedor creado",
      supplier: { id: "s-new", name: "Repuestos del Caribe", document: VALID_RNC, documentType: "rnc" }
    });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "create", entity: "supplier", entityId: "s-new" }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/finance");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/ncf/606/new");
  });

  it("avisa si ya existe un proveedor con ese documento y no crea otro", async () => {
    mocks.existingRows = [{ id: "s-old", name: "Repuestos Viejos", rnc: "1-31-00000-2" }];

    const result = await createSupplierQuickAction({}, form());

    expect(mocks.insert).not.toHaveBeenCalled();
    expect(result).toEqual({
      error: "Ya existe un proveedor con ese documento: Repuestos Viejos",
      existing: { id: "s-old", name: "Repuestos Viejos", document: VALID_RNC, documentType: "rnc" }
    });
  });

  it("rechaza un RNC con dígito verificador incorrecto sin consultar la base", async () => {
    const result = await createSupplierQuickAction({}, form({ document: INVALID_RNC }));

    expect(result).toEqual({ error: "El RNC no es válido: revisa el dígito verificador" });
    expect(mocks.serverFrom).not.toHaveBeenCalled();
  });

  it("traduce la falta de permiso de la base", async () => {
    mocks.insertResult = { data: null, error: { code: "42501", message: "new row violates row-level security policy" } };

    const result = await createSupplierQuickAction({}, form());

    expect(result.error).toContain("Tu rol no puede crear proveedores");
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("no crea nada si no se pudo comprobar si el proveedor ya existía", async () => {
    mocks.lookupError = { message: "boom" };

    const result = await createSupplierQuickAction({}, form());

    expect(result).toEqual({ error: "No se pudo comprobar si el proveedor ya existe" });
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});
