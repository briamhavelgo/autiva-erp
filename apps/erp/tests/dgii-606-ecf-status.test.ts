import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  revalidatePath: vi.fn()
}));

type Query = Record<string, unknown>;

function query(finalResult: () => unknown): Query {
  const chain: Query = {};
  for (const method of ["select", "eq"]) chain[method] = () => chain;
  chain.maybeSingle = () => Promise.resolve(finalResult());
  return chain;
}

let readResult: unknown;

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({
    from: () => query(() => readResult),
    rpc: mocks.rpc
  }),
  encryptPii: (value: string) => value
}));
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
    mocks.rpc.mockReset().mockResolvedValue({ data: true, error: null });
    mocks.revalidatePath.mockReset();
    readResult = { data: pendingEcf, error: null };
  });

  it("registra el estado mediante el RPC atómico de estado y auditoría", async () => {
    const result = await updateSupplierEcfStatusAction({}, form());

    expect(result).toEqual({ success: "Estado del e-CF registrado manualmente" });
    expect(mocks.rpc).toHaveBeenCalledWith("update_supplier_tax_document_ecf_status", {
      p_document_id: documentId,
      p_dealer_id: "e6111111-1111-4111-8111-000000000001",
      p_actor_id: "e6111111-1111-4111-8111-000000000901",
      p_expected_status: "pending_review",
      p_expected_track_id: null,
      p_status: "accepted",
      p_track_id: null
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/impuestos/606");
  });

  it("pasa el TrackID nuevo y conserva el anterior cuando se omite", async () => {
    await updateSupplierEcfStatusAction({}, form({ ecf_track_id: "TRK-1" }));
    expect(mocks.rpc).toHaveBeenCalledWith("update_supplier_tax_document_ecf_status", expect.objectContaining({
      p_expected_track_id: null,
      p_track_id: "TRK-1"
    }));
  });

  it("rechaza estados fuera de la lista, incluido not_applicable", async () => {
    for (const ecf_status of ["not_applicable", "otro", ""]) {
      expect(await updateSupplierEcfStatusAction({}, form({ ecf_status }))).toEqual({ error: "Selecciona un estado de e-CF válido" });
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rechaza un identificador que no es uuid", async () => {
    expect(await updateSupplierEcfStatusAction({}, form({ document_id: "no-uuid" }))).toEqual({ error: "Documento inválido" });
  });

  it("no cambia comprobantes de serie B", async () => {
    readResult = { data: { ...pendingEcf, ncf: "B0100000001", ecf_status: "not_applicable" }, error: null };
    const result = await updateSupplierEcfStatusAction({}, form());
    expect(result).toEqual({ error: "El estado de e-CF solo aplica a comprobantes electrónicos (serie E)" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("no cambia documentos anulados ni inexistentes", async () => {
    readResult = { data: { ...pendingEcf, record_status: "voided" }, error: null };
    expect(await updateSupplierEcfStatusAction({}, form())).toEqual({ error: "El documento no existe o está anulado" });
    readResult = { data: null, error: null };
    expect(await updateSupplierEcfStatusAction({}, form())).toEqual({ error: "El documento no existe o está anulado" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("no escribe si el estado ya era ese", async () => {
    readResult = { data: { ...pendingEcf, ecf_status: "accepted" }, error: null };
    const result = await updateSupplierEcfStatusAction({}, form());
    expect(result).toEqual({ success: "El estado del e-CF ya estaba actualizado" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rechaza si el estado o TrackID cambió antes de guardar", async () => {
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    const result = await updateSupplierEcfStatusAction({}, form());
    expect(result).toEqual({ error: "El documento cambió mientras se procesaba; recarga la lista." });
  });
});
