import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

type Query = Record<string, unknown>;

function query(finalResult: () => unknown): Query {
  const chain: Query = {};
  for (const method of ["select", "eq"]) chain[method] = () => chain;
  chain.update = (values: unknown) => {
    mocks.update(values);
    return chain;
  };
  chain.maybeSingle = () => Promise.resolve(finalResult());
  return chain;
}

let readResult: unknown;
let writeResult: unknown;

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({}),
  encryptPii: (value: string) => value
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => {
      let updating = false;
      const chain = query(() => (updating ? writeResult : readResult));
      const originalUpdate = chain.update as (values: unknown) => Query;
      chain.update = (values: unknown) => {
        updating = true;
        return originalUpdate(values);
      };
      return chain;
    }
  })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) =>
      action(formData, "e6111111-1111-4111-8111-000000000001", "e6111111-1111-4111-8111-000000000901")
}));

import { updateSupplierEcfStatusAction } from "@/app/(dashboard)/impuestos/606/actions";

const documentId = "e6111111-1111-4111-8111-000000000201";

function form(overrides: Record<string, string> = {}) {
  const formData = new FormData();
  formData.set("document_id", documentId);
  formData.set("ecf_status", "accepted");
  for (const [key, value] of Object.entries(overrides)) formData.set(key, value);
  return formData;
}

const pendingEcf = { id: documentId, ncf: "E310000000001", ecf_status: "pending_review", ecf_track_id: null, record_status: "active" };

describe("updateSupplierEcfStatusAction", () => {
  beforeEach(() => {
    mocks.update.mockReset();
    mocks.logAudit.mockReset();
    mocks.revalidatePath.mockReset();
    readResult = { data: pendingEcf, error: null };
    writeResult = { data: { id: documentId }, error: null };
  });

  it("marca el e-CF como aceptado, audita el cambio y refresca la lista", async () => {
    const result = await updateSupplierEcfStatusAction({}, form());

    expect(result).toEqual({ success: "Estado del e-CF actualizado" });
    expect(mocks.update).toHaveBeenCalledWith({ ecf_status: "accepted" });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      entity: "supplier_tax_document",
      entityId: documentId,
      meta: expect.objectContaining({ ecf_status: { from: "pending_review", to: "accepted" } })
    }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/impuestos/606");
  });

  it("guarda el TrackID solo cuando se escribe uno", async () => {
    await updateSupplierEcfStatusAction({}, form({ ecf_track_id: "TRK-1" }));
    expect(mocks.update).toHaveBeenCalledWith({ ecf_status: "accepted", ecf_track_id: "TRK-1" });
  });

  it("rechaza estados fuera de la lista, incluido not_applicable", async () => {
    for (const ecf_status of ["not_applicable", "otro", ""]) {
      expect(await updateSupplierEcfStatusAction({}, form({ ecf_status }))).toEqual({ error: "Selecciona un estado de e-CF válido" });
    }
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("rechaza un identificador que no es uuid", async () => {
    expect(await updateSupplierEcfStatusAction({}, form({ document_id: "no-uuid" }))).toEqual({ error: "Documento inválido" });
  });

  it("no cambia comprobantes de serie B", async () => {
    readResult = { data: { ...pendingEcf, ncf: "B0100000001", ecf_status: "not_applicable" }, error: null };
    const result = await updateSupplierEcfStatusAction({}, form());
    expect(result).toEqual({ error: "El estado de e-CF solo aplica a comprobantes electrónicos (serie E)" });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("no cambia documentos anulados ni inexistentes", async () => {
    readResult = { data: { ...pendingEcf, record_status: "voided" }, error: null };
    expect(await updateSupplierEcfStatusAction({}, form())).toEqual({ error: "El documento no existe o está anulado" });
    readResult = { data: null, error: null };
    expect(await updateSupplierEcfStatusAction({}, form())).toEqual({ error: "El documento no existe o está anulado" });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("no escribe si el estado ya era ese", async () => {
    readResult = { data: { ...pendingEcf, ecf_status: "accepted" }, error: null };
    const result = await updateSupplierEcfStatusAction({}, form());
    expect(result).toEqual({ success: "El estado del e-CF ya estaba actualizado" });
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("avisa si otra persona cambió el documento mientras tanto", async () => {
    writeResult = { data: null, error: null };
    const result = await updateSupplierEcfStatusAction({}, form());
    expect(result).toEqual({ error: "El documento cambió mientras se procesaba; recarga la lista." });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });
});
