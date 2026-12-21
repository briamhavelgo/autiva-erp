"use server";

import { POST as emitContract } from "@/app/api/contracts/[orderId]/pdf/route";
import { POST as emitSaleDocument } from "@/app/api/sales/[orderId]/documents/[code]/pdf/route";
import { withPermission } from "@/lib/server-action";

const SALE_DOCUMENT_CODES = [
  "contrato_venta_vehiculo",
  "cuadre_operacion",
  "declaracion_responsabilidad_recepcion"
] as const;

export const emitSaleDocumentAction = withPermission("sales.documents", async (formData) => {
  const orderId = formData.get("order_id");
  const code = formData.get("document_code");
  if (typeof orderId !== "string" || !orderId || typeof code !== "string" || !SALE_DOCUMENT_CODES.includes(code as typeof SALE_DOCUMENT_CODES[number])) {
    return { error: "Documento u orden inválidos." };
  }

  const response = code === "contrato_venta_vehiculo"
    ? await emitContract(new Request("http://localhost", { method: "POST" }), { params: Promise.resolve({ orderId }) })
    : await emitSaleDocument(new Request("http://localhost", { method: "POST" }), { params: Promise.resolve({ orderId, code }) });
  if (!response.ok) {
    const body = await response.text();
    try {
      const parsed: unknown = JSON.parse(body);
      if (parsed && typeof parsed === "object" && "error" in parsed && typeof parsed.error === "string") {
        return { error: parsed.error };
      }
    } catch {
      // Mantener el cuerpo original para handlers que no responden JSON.
    }
    return { error: body };
  }
  return { success: "Documento emitido" };
});
