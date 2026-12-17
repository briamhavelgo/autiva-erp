import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@autiva/ui/components";

vi.mock("@/lib/use-toast-action", () => ({
  useToastAction: () => ({ submit: vi.fn(), pending: false })
}));
vi.mock("@/app/(dashboard)/sales/actions", () => ({
  cancelSaleOrderAction: vi.fn(),
  confirmSaleOrderAction: vi.fn(),
  emitInvoiceAction: vi.fn()
}));

import { OrderActions } from "@/app/(dashboard)/sales/[id]/order-actions";

function render(props: Parameters<typeof OrderActions>[0]) {
  return renderToStaticMarkup(createElement(TooltipProvider, null, createElement(OrderActions, props)));
}

describe("OrderActions: ayuda para completar la orden de venta", () => {
  it("explica qué documentos faltan para confirmar la orden", () => {
    const html = render({
      orderId: "order-1",
      status: "draft",
      ncfType: "B02",
      pendingStages: { before_confirm: ["Formulario conozca su cliente"] }
    });

    expect(html).toContain("Confirmar orden");
    expect(html).toContain(
      "Ayuda: Para confirmar, completa y aprueba en el Expediente de la venta (Checklist documental): Formulario conozca su cliente."
    );
    expect(html).toContain("Aceptar firma / copia");
    expect(html).toContain("autorizar una excepción");
  });

  it("indica cuando los documentos de la etapa Confirmar ya están aprobados", () => {
    const html = render({
      orderId: "order-1",
      status: "draft",
      ncfType: "B02",
      pendingStages: {}
    });

    expect(html).toContain("Los documentos de la etapa Confirmar están aprobados o tienen excepción vigente.");
    expect(html).toContain("pasa a Confirmada");
  });

  it("explica qué falta para emitir la factura, incluido «Faltan datos ERP» y la excepción", () => {
    const html = render({
      orderId: "order-1",
      status: "confirmed",
      ncfType: "B02",
      pendingStages: { before_invoice: ["Contrato de venta de vehículo", "Cuadre de operación"] }
    });

    expect(html).toContain("Emitir factura NCF (B02)");
    expect(html).toContain(
      "Ayuda: Para emitir la factura (B02), completa y aprueba en el Expediente de la venta (Checklist documental): Contrato de venta de vehículo, Cuadre de operación."
    );
    expect(html).toContain("Faltan datos ERP");
    expect(html).toContain("autorizar una excepción");
  });

  it("indica cuando la etapa Facturar ya está aprobada o con excepción", () => {
    const html = render({
      orderId: "order-1",
      status: "confirmed",
      ncfType: "B02",
      pendingStages: { before_invoice: [] }
    });

    expect(html).toContain("Los documentos de la etapa Facturar están aprobados o tienen excepción vigente.");
    expect(html).toContain("NCF (B02)");
    expect(html).toContain("pasa a Facturada");
  });
});
