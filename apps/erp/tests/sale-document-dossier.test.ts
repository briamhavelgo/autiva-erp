import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { currentDocumentsForOrders, DOSSIER_ORDER_BATCH, groupDossier, type DossierDocument } from "../src/lib/sale-document-dossier";

function doc(id: string, code: string | null, version: number, isCurrent: boolean, createdAt: string): DossierDocument {
  return { id, name: `Doc ${id}`, mime: "application/pdf", size: 10, created_at: createdAt, sale_document_code: code, version, is_current: isCurrent };
}

describe("groupDossier", () => {
  it("agrupa por tipo con la versión vigente y el histórico ordenado", () => {
    const groups = groupDossier([
      doc("a1", "contrato", 1, false, "2026-11-10T10:00:00Z"),
      doc("a3", "contrato", 3, true, "2026-11-12T10:00:00Z"),
      doc("a2", "contrato", 2, false, "2026-11-11T10:00:00Z"),
      doc("b1", "conduce", 1, true, "2026-11-13T10:00:00Z")
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.code).toBe("conduce");
    const contrato = groups.find((group) => group.code === "contrato")!;
    expect(contrato.current.id).toBe("a3");
    expect(contrato.history.map((document) => document.id)).toEqual(["a2", "a1"]);
  });

  it("toma la mayor versión si ninguna está marcada como vigente", () => {
    const [group] = groupDossier([doc("x1", "contrato", 1, false, "2026-11-10T10:00:00Z"), doc("x2", "contrato", 2, false, "2026-11-11T10:00:00Z")]);
    expect(group?.current.id).toBe("x2");
    expect(group?.history.map((document) => document.id)).toEqual(["x1"]);
  });

  it("deja cada documento sin tipo como su propio grupo", () => {
    const groups = groupDossier([doc("u1", null, 1, true, "2026-11-10T10:00:00Z"), doc("u2", null, 1, true, "2026-11-11T10:00:00Z")]);
    expect(groups).toHaveLength(2);
    expect(groups.every((group) => group.code === null && group.history.length === 0)).toBe(true);
  });

  it("devuelve una lista vacía sin documentos", () => {
    expect(groupDossier([])).toEqual([]);
  });
});

describe("currentDocumentsForOrders", () => {
  function fakeSupabase() {
    const batches: string[][] = [];
    const client = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              in: (_column: string, ids: string[]) => {
                batches.push(ids);
                return {
                  order: () => ({
                    data: ids.map((orderId, index) => ({ id: `${orderId}-${index}`, name: "Doc", sale_order_id: orderId, sale_document_code: "contrato", version: 1, created_at: "2026-11-17T10:00:00Z" })),
                    error: null
                  })
                };
              }
            })
          })
        })
      })
    };
    return { client: client as unknown as SupabaseClient, batches };
  }

  it("consulta en lotes de 200 y junta todos los documentos", async () => {
    const { client, batches } = fakeSupabase();
    const orderIds = Array.from({ length: 450 }, (_, i) => `order-${i}`);
    const documents = await currentDocumentsForOrders(client, "dealer-1", orderIds);
    expect(batches.map((batch) => batch.length)).toEqual([DOSSIER_ORDER_BATCH, DOSSIER_ORDER_BATCH, 50]);
    expect(documents).toHaveLength(450);
  });

  it("sin ventas no hace ninguna consulta", async () => {
    const { client, batches } = fakeSupabase();
    expect(await currentDocumentsForOrders(client, "dealer-1", [])).toEqual([]);
    expect(batches).toEqual([]);
  });
});
