import { describe, expect, it } from "vitest";
import { activeDocumentStage, exceptionStagesFor, splitPendingStages } from "@/lib/sale-document-stage-view";

describe("etapa documental activa", () => {
  it("sigue el estado de la venta", () => {
    expect(activeDocumentStage("draft")).toBe("before_confirm");
    expect(activeDocumentStage("confirmed")).toBe("before_invoice");
    expect(activeDocumentStage("invoiced")).toBe("before_delivery");
    expect(activeDocumentStage("delivered")).toBe("post_delivery");
    expect(activeDocumentStage("cancelled")).toBeNull();
    expect(activeDocumentStage("otro")).toBeNull();
  });
});

describe("excepciones ofrecidas en el panel", () => {
  const allStages = ["before_confirm", "before_invoice", "before_delivery"] as const;

  it("al confirmar solo se ofrece la excepción de confirmar, no la de emitir factura ni la de entregar", () => {
    expect(exceptionStagesFor(allStages, "before_confirm")).toEqual(["before_confirm"]);
  });

  it("al facturar y al entregar solo se ofrece la de esa etapa", () => {
    expect(exceptionStagesFor(allStages, "before_invoice")).toEqual(["before_invoice"]);
    expect(exceptionStagesFor(allStages, "before_delivery")).toEqual(["before_delivery"]);
  });

  it("no ofrece nada si el documento no se pide en la etapa actual", () => {
    expect(exceptionStagesFor(["before_invoice", "before_delivery"], "before_confirm")).toEqual([]);
  });

  it("no ofrece nada cuando ya no hay etapa que cumplir o solo quedan trámites", () => {
    expect(exceptionStagesFor(allStages, null)).toEqual([]);
    expect(exceptionStagesFor(["before_delivery", "post_delivery"], "post_delivery")).toEqual([]);
  });
});

describe("documentos pendientes por etapa", () => {
  it("separa lo que bloquea el paso actual de lo que se pedirá después", () => {
    expect(splitPendingStages(["before_confirm", "before_invoice", "before_delivery"], "before_confirm")).toEqual({
      current: ["before_confirm"],
      other: ["before_invoice", "before_delivery"]
    });
    expect(splitPendingStages(["before_invoice", "before_delivery"], "before_confirm")).toEqual({
      current: [],
      other: ["before_invoice", "before_delivery"]
    });
  });

  it("sin etapa activa todo queda como pendiente de otras etapas", () => {
    expect(splitPendingStages(["before_invoice"], null)).toEqual({ current: [], other: ["before_invoice"] });
  });
});
