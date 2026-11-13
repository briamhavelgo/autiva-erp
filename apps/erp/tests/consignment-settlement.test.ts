import { describe, expect, it } from "vitest";
import { activeSettlement, settlementErrorMessage } from "../src/lib/consignment-settlement";

describe("settlementErrorMessage", () => {
  it("muestra las reglas de negocio del RPC", () => {
    expect(settlementErrorMessage({ code: "23514", message: "La consignación aún no figura como vendida; factura la orden antes de liquidar" }))
      .toBe("La consignación aún no figura como vendida; factura la orden antes de liquidar");
    expect(settlementErrorMessage({ code: "42501", message: "El usuario no puede liquidar consignaciones de este concesionario" }))
      .toBe("El usuario no puede liquidar consignaciones de este concesionario");
  });

  it("oculta errores internos de la base de datos", () => {
    expect(settlementErrorMessage({ code: "XX000", message: "relation public.x does not exist" }))
      .toBe("No se pudo calcular la liquidación. Intenta de nuevo.");
    expect(settlementErrorMessage(null)).toBe("No se pudo calcular la liquidación. Intenta de nuevo.");
  });
});

describe("activeSettlement", () => {
  it("ignora las anuladas y devuelve la vigente", () => {
    const rows = [{ id: "a", status: "void" }, { id: "b", status: "open" }];
    expect(activeSettlement(rows)?.id).toBe("b");
  });

  it("devuelve null cuando solo hay anuladas o ninguna", () => {
    expect(activeSettlement([{ id: "a", status: "void" }])).toBeNull();
    expect(activeSettlement([])).toBeNull();
  });
});
