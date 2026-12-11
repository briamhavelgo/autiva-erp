import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  rpc: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  insert: vi.fn(),
  catalogFilters: vi.fn()
}));

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom, rpc: mocks.rpc })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "f1222222-2222-4222-8222-000000000001", "f1222222-2222-4222-8222-000000000011")
}));

import {
  createFinancingInstitutionAction,
  reactivateFinancingInstitutionAction
} from "@/app/(dashboard)/sales/new/financing-institution-actions";
import {
  financingInstitutionErrorMessage,
  financingInstitutionSchema,
  findInstitutionByName,
  inactiveInstitutionMessage,
  normalizeInstitutionRnc,
  parseFinancingInstitution,
  reactivateInstitutionErrorMessage,
  sameInstitutionName
} from "@/lib/financing-institutions";

const DEALER_ID = "f1222222-2222-4222-8222-000000000001";
const ENTITY_ID = "f1222222-2222-4222-8222-000000000901";
// Mismo par que las pruebas del alta rápida de proveedores: el segundo falla el dígito verificador.
const VALID_RNC = "131000002";
const INVALID_RNC = "131000003";

function form(fields: Record<string, string | undefined>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) formData.set(key, value);
  }
  return formData;
}

type DbError = { code?: string; message: string };
type CatalogRow = { id: string; name: string; is_active: boolean };

/** `from("dealer_financial_entities")`: el alta (`insert`) y la lectura del catálogo tras un nombre repetido (`select`). */
function tableResult(
  inserted: { data: unknown; error: DbError | null },
  catalog: { data: CatalogRow[] | null; error: DbError | null } = { data: [], error: null }
) {
  mocks.serverFrom.mockImplementation(() => ({
    insert: (row: unknown) => {
      mocks.insert(row);
      return { select: () => ({ maybeSingle: async () => inserted }) };
    },
    select: () => ({
      eq: (firstColumn: string, firstValue: unknown) => ({
        eq: async (secondColumn: string, secondValue: unknown) => {
          mocks.catalogFilters({ [firstColumn]: firstValue, [secondColumn]: secondValue });
          return catalog;
        }
      })
    })
  }));
}

const duplicate: DbError = { code: "23505", message: "duplicate key value violates unique constraint" };

describe("financing institution validation", () => {
  it("recorta el nombre y exige entre 2 y 80 caracteres", () => {
    expect(financingInstitutionSchema.parse({ name: "  Banco Popular  " }).name).toBe("Banco Popular");
    expect(financingInstitutionSchema.safeParse({ name: " a " }).success).toBe(false);
    expect(financingInstitutionSchema.safeParse({ name: "x".repeat(81) }).success).toBe(false);
    expect(financingInstitutionSchema.safeParse({ name: "x".repeat(80) }).success).toBe(true);
  });

  it("acepta la financiera sin RNC: es opcional", () => {
    expect(parseFinancingInstitution({ name: "  Alfa Global  " })).toEqual({ ok: true, data: { name: "Alfa Global", rnc: null } });
    expect(parseFinancingInstitution({ name: "Alfa Global", rnc: "" })).toEqual({ ok: true, data: { name: "Alfa Global", rnc: null } });
    expect(parseFinancingInstitution({ name: "Alfa Global", rnc: "   " })).toEqual({ ok: true, data: { name: "Alfa Global", rnc: null } });
  });

  it("guarda el RNC solo con dígitos, se escriba con o sin guiones", () => {
    expect(normalizeInstitutionRnc(" 1-31-00000-2 ")).toBe(VALID_RNC);
    expect(parseFinancingInstitution({ name: "Alfa Global", rnc: VALID_RNC })).toEqual({ ok: true, data: { name: "Alfa Global", rnc: VALID_RNC } });
    expect(parseFinancingInstitution({ name: "Alfa Global", rnc: " 1-31-00000-2 " })).toEqual({ ok: true, data: { name: "Alfa Global", rnc: VALID_RNC } });
  });

  it("rechaza un RNC con otra cantidad de dígitos o con el dígito verificador mal", () => {
    expect(parseFinancingInstitution({ name: "Alfa Global", rnc: "13100000" })).toEqual({ ok: false, error: "El RNC debe tener 9 dígitos" });
    expect(parseFinancingInstitution({ name: "Alfa Global", rnc: "00112345678" })).toEqual({ ok: false, error: "El RNC debe tener 9 dígitos" });
    expect(parseFinancingInstitution({ name: "Alfa Global", rnc: "sin número" })).toEqual({ ok: false, error: "El RNC debe tener 9 dígitos" });
    expect(parseFinancingInstitution({ name: "Alfa Global", rnc: INVALID_RNC })).toEqual({ ok: false, error: "El RNC no es válido: revisa el dígito verificador" });
  });

  it("valida el nombre antes que el RNC", () => {
    expect(parseFinancingInstitution({ name: "a", rnc: INVALID_RNC })).toEqual({ ok: false, error: expect.stringContaining("nombre") });
  });

  it("compara nombres sin importar mayúsculas ni espacios de los extremos", () => {
    expect(sameInstitutionName("Banco Popular", "  banco popular ")).toBe(true);
    expect(sameInstitutionName("Banco Popular", "Banco Popular Dominicano")).toBe(false);
  });

  it("encuentra en el catálogo la financiera que choca con un nombre", () => {
    const catalog = [
      { id: "a", name: "Banco Popular", is_active: true },
      { id: "b", name: " Alfa Global ", is_active: false }
    ];
    expect(findInstitutionByName(catalog, "alfa global")).toEqual(catalog[1]);
    expect(findInstitutionByName(catalog, "Alfa")).toBeNull();
    expect(findInstitutionByName([], "Alfa Global")).toBeNull();
  });

  it("explica que la financiera existe pero está desactivada y que se puede reactivar", () => {
    const message = inactiveInstitutionMessage("Alfa Global");
    expect(message).toContain("«Alfa Global»");
    expect(message).toContain("desactivada");
    expect(message).toContain("Reactívala");
  });

  it("traduce los errores conocidos de la base y oculta el resto", () => {
    const fallback = "No se pudo agregar la financiera";
    expect(financingInstitutionErrorMessage({ code: "23505", message: "duplicate key" }, fallback)).toBe("Ya existe una financiera con ese nombre");
    expect(financingInstitutionErrorMessage({ code: "42501", message: "violates row-level security policy" }, fallback)).toBe("Tu rol no puede agregar financieras");
    expect(financingInstitutionErrorMessage({ code: "XX000", message: "detalle interno" }, fallback)).toBe(fallback);
    expect(financingInstitutionErrorMessage(null, fallback)).toBe(fallback);
  });

  it("traduce los errores del RPC de reactivación y oculta el resto", () => {
    const fallback = "No se pudo reactivar la financiera";
    expect(reactivateInstitutionErrorMessage({ code: "42501", message: "Tu rol no puede reactivar financieras" }, fallback)).toBe("Tu rol no puede reactivar financieras");
    expect(reactivateInstitutionErrorMessage({ code: "P0002", message: "no existe" }, fallback)).toContain("ya no está en el catálogo");
    expect(reactivateInstitutionErrorMessage({ code: "XX000", message: "detalle interno" }, fallback)).toBe(fallback);
    expect(reactivateInstitutionErrorMessage(null, fallback)).toBe(fallback);
  });
});

describe("createFinancingInstitutionAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("agrega la financiera como tipo financiamiento del concesionario, la devuelve y deja constancia", async () => {
    tableResult({ data: { id: "entity-1", name: "Alfa Nueva" }, error: null });
    const result = await createFinancingInstitutionAction({}, form({ name: "  Alfa Nueva  " }));
    expect(result).toEqual({ success: "Financiera agregada al catálogo", institution: { id: "entity-1", name: "Alfa Nueva" } });
    expect(mocks.insert).toHaveBeenCalledWith({ dealer_id: DEALER_ID, kind: "financing", name: "Alfa Nueva", rnc: null });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      entity: "dealer_financial_entity", entityId: "entity-1", meta: expect.objectContaining({ kind: "financing", has_rnc: false, from: "sale_form" })
    }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/sales/new");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/settings");
  });

  it("guarda el RNC normalizado cuando se escribe", async () => {
    tableResult({ data: { id: "entity-2", name: "Alfa Global" }, error: null });
    const result = await createFinancingInstitutionAction({}, form({ name: "Alfa Global", rnc: "1-31-00000-2" }));
    expect(result).toEqual({ success: "Financiera agregada al catálogo", institution: { id: "entity-2", name: "Alfa Global" } });
    expect(mocks.insert).toHaveBeenCalledWith({ dealer_id: DEALER_ID, kind: "financing", name: "Alfa Global", rnc: VALID_RNC });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ meta: expect.objectContaining({ has_rnc: true }) }));
  });

  it("rechaza un RNC inválido sin tocar la base", async () => {
    for (const rnc of ["123", INVALID_RNC]) {
      const result = await createFinancingInstitutionAction({}, form({ name: "Alfa Global", rnc }));
      expect(result).toEqual({ error: expect.stringContaining("RNC") });
    }
    expect(mocks.serverFrom).not.toHaveBeenCalled();
  });

  it("rechaza un nombre vacío o demasiado corto sin tocar la base", async () => {
    for (const name of [undefined, "", " ", "a"]) {
      const result = await createFinancingInstitutionAction({}, form({ name }));
      expect(result).toEqual({ error: expect.stringContaining("nombre") });
    }
    expect(mocks.serverFrom).not.toHaveBeenCalled();
  });

  it("avisa cuando la financiera ya existe y está activa, sin ofrecer reactivarla ni dejar rastro", async () => {
    tableResult({ data: null, error: duplicate }, { data: [{ id: ENTITY_ID, name: "Banco Popular", is_active: true }], error: null });
    const result = await createFinancingInstitutionAction({}, form({ name: "Banco Popular" }));
    expect(result).toEqual({ error: "Ya existe una financiera con ese nombre" });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("ofrece reactivar cuando el nombre es el de una financiera desactivada del mismo concesionario", async () => {
    tableResult({ data: null, error: duplicate }, {
      data: [
        { id: "otra", name: "Banco Popular", is_active: true },
        { id: ENTITY_ID, name: "Alfa Global", is_active: false }
      ],
      error: null
    });
    const result = await createFinancingInstitutionAction({}, form({ name: " alfa global " }));
    expect(result).toEqual({
      error: inactiveInstitutionMessage("Alfa Global"),
      inactive: { id: ENTITY_ID, name: "Alfa Global" }
    });
    // Solo se buscan financieras (no bancos) del concesionario de la sesión.
    expect(mocks.catalogFilters).toHaveBeenCalledWith({ dealer_id: DEALER_ID, kind: "financing" });
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("deja el aviso de siempre si no puede leer el catálogo tras el nombre repetido", async () => {
    tableResult({ data: null, error: duplicate }, { data: null, error: { message: "permission denied" } });
    const result = await createFinancingInstitutionAction({}, form({ name: "Alfa Global" }));
    expect(result).toEqual({ error: "Ya existe una financiera con ese nombre" });
  });

  it("explica que el rol no puede cuando la base rechaza el permiso", async () => {
    tableResult({ data: null, error: { code: "42501", message: 'new row violates row-level security policy for table "dealer_financial_entities"' } });
    const result = await createFinancingInstitutionAction({}, form({ name: "Financiera X" }));
    expect(result).toEqual({ error: "Tu rol no puede agregar financieras" });
    expect(mocks.catalogFilters).not.toHaveBeenCalled();
  });
});

describe("reactivateFinancingInstitutionAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reactiva por id con el RPC acotado, devuelve la financiera y deja constancia", async () => {
    mocks.rpc.mockResolvedValue({ data: { id: ENTITY_ID, name: "Alfa Global", is_active: true }, error: null });
    const result = await reactivateFinancingInstitutionAction({}, form({ id: ENTITY_ID }));
    expect(result).toEqual({ success: "Financiera reactivada", institution: { id: ENTITY_ID, name: "Alfa Global" } });
    expect(mocks.rpc).toHaveBeenCalledWith("reactivate_financing_entity", { p_entity_id: ENTITY_ID });
    // No hay escritura directa en la tabla: gerencia y ventas no tienen política de `update`.
    expect(mocks.serverFrom).not.toHaveBeenCalled();
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: "update", entity: "dealer_financial_entity", entityId: ENTITY_ID, dealerId: DEALER_ID,
      meta: expect.objectContaining({ is_active: true, from: "sale_form" })
    }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/sales/new");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/settings");
  });

  it("rechaza un id que no es un uuid sin llamar a la base", async () => {
    for (const id of [undefined, "", "abc", "1 or 1=1"]) {
      const result = await reactivateFinancingInstitutionAction({}, form({ id }));
      expect(result).toEqual({ error: "Financiera inválida" });
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("explica que el rol no puede cuando el RPC lo rechaza y no deja rastro", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "Tu rol no puede reactivar financieras" } });
    const result = await reactivateFinancingInstitutionAction({}, form({ id: ENTITY_ID }));
    expect(result).toEqual({ error: "Tu rol no puede reactivar financieras" });
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("avisa cuando la financiera no existe o es de otro concesionario", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "P0002", message: "La financiera no existe en el catálogo de este concesionario" } });
    const result = await reactivateFinancingInstitutionAction({}, form({ id: ENTITY_ID }));
    expect(result).toEqual({ error: expect.stringContaining("ya no está en el catálogo") });
  });

  it("no muestra el detalle interno de un error desconocido", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "detalle interno" } });
    const result = await reactivateFinancingInstitutionAction({}, form({ id: ENTITY_ID }));
    expect(result).toEqual({ error: "No se pudo reactivar la financiera" });
  });
});
