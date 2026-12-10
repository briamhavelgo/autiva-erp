import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  insert: vi.fn()
}));

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "f1222222-2222-4222-8222-000000000001", "f1222222-2222-4222-8222-000000000011")
}));

import { createFinancingInstitutionAction } from "@/app/(dashboard)/sales/new/financing-institution-actions";
import {
  financingInstitutionErrorMessage,
  financingInstitutionSchema,
  sameInstitutionName
} from "@/lib/financing-institutions";

function form(name?: string) {
  const formData = new FormData();
  if (name !== undefined) formData.set("name", name);
  return formData;
}

function insertResult(result: { data: unknown; error: { code?: string; message: string } | null }) {
  mocks.serverFrom.mockImplementation(() => ({
    insert: (row: unknown) => {
      mocks.insert(row);
      return { select: () => ({ maybeSingle: async () => result }) };
    }
  }));
}

describe("financing institution validation", () => {
  it("recorta el nombre y exige entre 2 y 80 caracteres", () => {
    expect(financingInstitutionSchema.parse({ name: "  Banco Popular  " }).name).toBe("Banco Popular");
    expect(financingInstitutionSchema.safeParse({ name: " a " }).success).toBe(false);
    expect(financingInstitutionSchema.safeParse({ name: "x".repeat(81) }).success).toBe(false);
    expect(financingInstitutionSchema.safeParse({ name: "x".repeat(80) }).success).toBe(true);
  });

  it("compara nombres sin importar mayúsculas ni espacios de los extremos", () => {
    expect(sameInstitutionName("Banco Popular", "  banco popular ")).toBe(true);
    expect(sameInstitutionName("Banco Popular", "Banco Popular Dominicano")).toBe(false);
  });

  it("traduce los errores conocidos de la base y oculta el resto", () => {
    const fallback = "No se pudo agregar la financiera";
    expect(financingInstitutionErrorMessage({ code: "23505", message: "duplicate key" }, fallback)).toBe("Ya existe una financiera con ese nombre");
    expect(financingInstitutionErrorMessage({ code: "42501", message: "violates row-level security policy" }, fallback)).toBe("Tu rol no puede agregar financieras");
    expect(financingInstitutionErrorMessage({ code: "XX000", message: "detalle interno" }, fallback)).toBe(fallback);
    expect(financingInstitutionErrorMessage(null, fallback)).toBe(fallback);
  });
});

describe("createFinancingInstitutionAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("agrega la financiera como tipo financiamiento del concesionario y deja constancia", async () => {
    insertResult({ data: { id: "entity-1" }, error: null });
    const result = await createFinancingInstitutionAction({}, form("  Alfa Nueva  "));
    expect(result).toEqual({ success: "Financiera agregada al catálogo" });
    expect(mocks.insert).toHaveBeenCalledWith({ dealer_id: "f1222222-2222-4222-8222-000000000001", kind: "financing", name: "Alfa Nueva" });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      entity: "dealer_financial_entity", entityId: "entity-1", meta: expect.objectContaining({ kind: "financing", from: "sale_form" })
    }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/sales/new");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/settings");
  });

  it("rechaza un nombre vacío o demasiado corto sin tocar la base", async () => {
    for (const name of [undefined, "", " ", "a"]) {
      const result = await createFinancingInstitutionAction({}, form(name));
      expect(result).toEqual({ error: expect.stringContaining("nombre") });
    }
    expect(mocks.serverFrom).not.toHaveBeenCalled();
  });

  it("avisa cuando la financiera ya existe y no deja rastro", async () => {
    insertResult({ data: null, error: { code: "23505", message: "duplicate key value violates unique constraint" } });
    const result = await createFinancingInstitutionAction({}, form("Banco Popular"));
    expect(result).toEqual({ error: "Ya existe una financiera con ese nombre" });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("explica que el rol no puede cuando la base rechaza el permiso", async () => {
    insertResult({ data: null, error: { code: "42501", message: 'new row violates row-level security policy for table "dealer_financial_entities"' } });
    const result = await createFinancingInstitutionAction({}, form("Financiera X"));
    expect(result).toEqual({ error: "Tu rol no puede agregar financieras" });
  });
});
