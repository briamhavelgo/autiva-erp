import { describe, expect, it } from "vitest";
import {
  SALE_DOCUMENT_LABELS,
  SALE_DOCUMENT_LITERAL_LISTS,
  SALE_DOCUMENT_TRADE_IN_CODES,
  requiredSaleDocumentCodes
} from "@/lib/sale-document-requirements";

describe("requiredSaleDocumentCodes", () => {
  it("devuelve la lista literal de financiamiento", () => {
    const codes = requiredSaleDocumentCodes({ modality: "financing" });
    expect(codes).toEqual([
      "conozca_cliente",
      "solicitud_credito",
      "carta_aprobacion_prestamo",
      "carta_autorizacion_deposito",
      "conduce_vehiculo",
      "contrato_garantia_mobiliaria",
      "pagare_notarial",
      "cuadre_operacion",
      "cierre_ventas",
      "declaracion_depositos_cliente",
      "declaracion_jurada_terminos_adquisicion",
      "declaracion_garantia_vehiculo",
      "contrato_venta_vehiculo"
    ]);
    expect(codes).not.toContain("contrato_venta_blanco");
    expect(codes).not.toContain("autorizacion_incautar_vehiculo");
  });

  it("agrega el reconocimiento de descuento solo cuando aplica", () => {
    expect(requiredSaleDocumentCodes({ modality: "bank" })).not.toContain("reconocimiento_descuento");
    expect(requiredSaleDocumentCodes({ modality: "bank", hasDiscount: true })).toContain("reconocimiento_descuento");
  });

  it("usa la lista de contado aprobada como base general de contado", () => {
    expect(requiredSaleDocumentCodes({ modality: "bank_cash" })).toEqual(SALE_DOCUMENT_LITERAL_LISTS.bank_cash.codes);
  });

  it("acumula permuta sobre contado y banco sin duplicar documentos", () => {
    for (const modality of ["bank_cash", "bank"] as const) {
      const codes = requiredSaleDocumentCodes({ modality, hasTradeIn: true });
      const base = SALE_DOCUMENT_LITERAL_LISTS[modality].codes;
      const tradeIn = SALE_DOCUMENT_TRADE_IN_CODES;
      expect(codes).toEqual([...new Set([...base, ...tradeIn.filter((code) => !base.includes(code))])]);
      expect(codes).toContain("conduce_vehiculo_recibido");
      expect(codes).toContain("conduce_vehiculo_en_proceso_venta");
      expect(codes).toContain("pagare_notarial_monto_vehiculo_recibido");
    }
  });

  it("acumula banco, permuta y adicional interno como unión de familias", () => {
    const codes = requiredSaleDocumentCodes({ modality: "bank", hasTradeIn: true, hasDealerAdditional: true });
    const base = SALE_DOCUMENT_LITERAL_LISTS.bank.codes;
    const tradeIn = SALE_DOCUMENT_TRADE_IN_CODES;
    const additional = SALE_DOCUMENT_LITERAL_LISTS.bank_additional.codes;
    expect(codes).toEqual([...new Set([
      ...base,
      ...tradeIn.filter((code) => !base.includes(code)),
      ...additional.filter((code) => !base.includes(code))
    ])]);
    expect(codes.filter((code) => code === "cuadre_operacion")).toHaveLength(1);
    expect(codes).toContain("pagare_notarial_con_descripcion");
    expect(codes).toContain("pagare_notarial_sin_descripcion");
    expect(codes).toContain("conduce_vehiculo_recibido");
  });

  it("mantiene separados los dos conduces y el pagaré de la permuta en la lista literal", () => {
    const codes = SALE_DOCUMENT_TRADE_IN_CODES;
    expect(codes).toContain("conduce_vehiculo_recibido");
    expect(codes).toContain("conduce_vehiculo_en_proceso_venta");
    expect(codes).toContain("pagare_notarial_monto_vehiculo_recibido");
  });

  it("mantiene separados los dos pagarés del adicional y deduplica el cuadre", () => {
    const codes = requiredSaleDocumentCodes({ modality: "bank", hasDealerAdditional: true });
    expect(codes).toContain("pagare_notarial_con_descripcion");
    expect(codes).toContain("pagare_notarial_sin_descripcion");
    expect(codes.filter((code) => code === "cuadre_operacion")).toHaveLength(1);
    expect(codes).toContain("cierre_operacion");
    expect(codes).not.toContain("autorizacion_incautar_vehiculo");
    expect(codes).not.toContain("contrato_venta_blanco");
  });

  it("rechaza modalidades ambiguas o no aprobadas", () => {
    expect(() => requiredSaleDocumentCodes({ modality: "unknown" })).toThrow(/no aprobada/i);
    expect(() => requiredSaleDocumentCodes({ modality: "bank_trade_in" })).toThrow(/no aprobada/i);
  });
});

describe("literal D2 catalog", () => {
  it("expone solo las cuatro modalidades aprobadas", () => {
    expect(Object.keys(SALE_DOCUMENT_LITERAL_LISTS)).toEqual([
      "financing",
      "bank",
      "bank_additional",
      "bank_cash"
    ]);
    expect(SALE_DOCUMENT_LITERAL_LISTS.bank_cash.ambiguous).toBe(false);
    expect(SALE_DOCUMENT_LITERAL_LISTS.financing.ambiguous).toBe(false);
  });

  it("tiene etiqueta visible para cada código literal", () => {
    const codes = Object.values(SALE_DOCUMENT_LITERAL_LISTS).flatMap((entry) => entry.codes);
    expect(codes.every((code) => Boolean(SALE_DOCUMENT_LABELS[code]))).toBe(true);
  });
});
