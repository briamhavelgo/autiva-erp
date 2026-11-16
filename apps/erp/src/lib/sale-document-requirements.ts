// Inventario literal de D2. La unión aprobada por Producto no aprueba modelos legales.

export type SaleDocumentModality = "alfa_global" | "bank" | "bank_trade_in" | "bank_additional" | "bank_cash";
export type SaleDocumentBaseModality = "alfa_global" | "bank" | "bank_cash";

export interface SaleDocumentRequirementInput {
  modality: SaleDocumentModality | string;
  hasTradeIn?: boolean;
  hasDealerAdditional?: boolean;
  hasDiscount?: boolean;
}

export const SALE_DOCUMENT_LABELS: Record<string, string> = {
  conozca_cliente: "Formulario conozca su cliente",
  solicitud_credito_alfa: "Formulario solicitud de crédito Alfa Global",
  carta_aprobacion_prestamo_alfa: "Carta aprobación de préstamo Alfa",
  carta_autorizacion_deposito_alfa: "Carta autorización de depósito en Alfa Global",
  conduce_vehiculo: "Conduce de vehículo",
  contrato_garantia_mobiliaria: "Contrato de garantía mobiliaria",
  pagare_notarial: "Pagaré notarial",
  cuadre_operacion: "Cuadre de operación",
  cierre_ventas: "Cierre de ventas",
  cierre_operacion: "Cierre de operación",
  declaracion_depositos_cliente: "Declaración de depósitos realizados por el cliente",
  declaracion_jurada_terminos_adquisicion: "Declaración jurada sobre términos de adquisición del vehículo",
  declaracion_garantia_vehiculo: "Declaración de garantía de vehículo",
  contrato_venta_blanco: "Contrato de venta en blanco para traspaso",
  contrato_venta_vehiculo: "Contrato de venta de vehículo",
  declaracion_responsabilidad_recepcion: "Declaración de responsabilidad del comprador y constancia de recepción",
  reconocimiento_garantia_vehiculo: "Reconocimiento de garantía de vehículo",
  reconocimiento_operacion: "Reconocimiento de operación",
  reconocimiento_descuento: "Reconocimiento de descuento (solo si aplica)",
  autorizacion_venta_vehiculo_recibido: "Autorización de venta del vehículo recibido",
  venta_firmada_vehiculo_recibido: "Venta firmada del vehículo recibido",
  conduce_vehiculo_recibido: "Conduce del vehículo recibido",
  pagare_notarial_monto_vehiculo_recibido: "Pagaré notarial por el monto del vehículo recibido",
  conduce_vehiculo_en_proceso_venta: "Conduce del vehículo en proceso de venta",
  pagare_notarial_con_descripcion: "Pagaré notarial con descripción del vehículo",
  pagare_notarial_sin_descripcion: "Pagaré notarial sin descripción del vehículo",
  certificacion_autorizacion_informacion_prestamo: "Certificación de autorización para suministrar información de préstamo",
  poder_retiro_matricula_original: "Poder de autorización para retiro de matrícula original",
  autorizacion_incautar_vehiculo: "Autorización de incautar vehículo",
  autorizacion_saldar_prestamo_vehiculo: "Autorización de saldar préstamo de vehículo"
};

interface LiteralDocumentList {
  label: string;
  ambiguous: boolean;
  codes: string[];
}

export const SALE_DOCUMENT_LITERAL_LISTS: Record<SaleDocumentModality, LiteralDocumentList> = {
  alfa_global: {
    label: "Financiamiento vía Alfa Global",
    ambiguous: false,
    codes: [
      "conozca_cliente",
      "solicitud_credito_alfa",
      "carta_aprobacion_prestamo_alfa",
      "carta_autorizacion_deposito_alfa",
      "conduce_vehiculo",
      "contrato_garantia_mobiliaria",
      "pagare_notarial",
      "cuadre_operacion",
      "cierre_ventas",
      "declaracion_depositos_cliente",
      "declaracion_jurada_terminos_adquisicion",
      "declaracion_garantia_vehiculo",
      "contrato_venta_blanco",
      "contrato_venta_vehiculo"
    ]
  },
  bank: {
    label: "Financiamiento vía banco",
    ambiguous: false,
    codes: [
      "conozca_cliente",
      "conduce_vehiculo",
      "cuadre_operacion",
      "cierre_operacion",
      "declaracion_depositos_cliente",
      "declaracion_responsabilidad_recepcion",
      "reconocimiento_garantia_vehiculo",
      "contrato_venta_vehiculo",
      "reconocimiento_operacion"
    ]
  },
  bank_trade_in: {
    label: "Financiamiento vía banco con permuta",
    ambiguous: false,
    codes: [
      "conozca_cliente",
      "autorizacion_venta_vehiculo_recibido",
      "venta_firmada_vehiculo_recibido",
      "conduce_vehiculo_recibido",
      "pagare_notarial_monto_vehiculo_recibido",
      "conduce_vehiculo_en_proceso_venta",
      "cuadre_operacion",
      "cierre_operacion",
      "declaracion_depositos_cliente",
      "declaracion_responsabilidad_recepcion",
      "reconocimiento_garantia_vehiculo",
      "contrato_venta_vehiculo",
      "reconocimiento_operacion"
    ]
  },
  bank_additional: {
    label: "Banco con pago adicional",
    ambiguous: false,
    codes: [
      "conozca_cliente",
      "solicitud_credito_alfa",
      "carta_autorizacion_deposito_alfa",
      "conduce_vehiculo",
      "contrato_garantia_mobiliaria",
      "pagare_notarial_con_descripcion",
      "pagare_notarial_sin_descripcion",
      "certificacion_autorizacion_informacion_prestamo",
      "poder_retiro_matricula_original",
      "autorizacion_incautar_vehiculo",
      "autorizacion_saldar_prestamo_vehiculo",
      "contrato_venta_blanco",
      "cuadre_operacion",
      "cierre_operacion",
      "declaracion_depositos_cliente",
      "declaracion_responsabilidad_recepcion",
      "reconocimiento_garantia_vehiculo",
      "contrato_venta_vehiculo",
      "reconocimiento_operacion"
    ]
  },
  bank_cash: {
    label: "Venta al contado (base D2; contraste oficial pendiente)",
    ambiguous: false,
    codes: [
      "conozca_cliente",
      "conduce_vehiculo",
      "cuadre_operacion",
      "cierre_operacion",
      "declaracion_depositos_cliente",
      "declaracion_responsabilidad_recepcion",
      "reconocimiento_garantia_vehiculo",
      "contrato_venta_vehiculo",
      "reconocimiento_operacion"
    ]
  }
};

const SUPPORTED_MODALITIES = new Set<SaleDocumentModality>([
  "alfa_global",
  "bank",
  "bank_cash",
  "bank_trade_in",
  "bank_additional"
]);

export function requiredSaleDocumentCodes(input: SaleDocumentRequirementInput): string[] {
  if (!SUPPORTED_MODALITIES.has(input.modality as SaleDocumentModality)) {
    throw new Error(`Modalidad documental no aprobada: ${input.modality}`);
  }
  const modality = input.modality as SaleDocumentModality;
  const baseModality: SaleDocumentBaseModality = modality === "bank_trade_in" || modality === "bank_additional"
    ? "bank"
    : modality;
  const codes = [...SALE_DOCUMENT_LITERAL_LISTS[baseModality].codes];
  if (input.hasTradeIn || modality === "bank_trade_in") {
    if (baseModality === "alfa_global") throw new Error("La permuta no está definida para esta modalidad documental.");
    codes.push(...SALE_DOCUMENT_LITERAL_LISTS.bank_trade_in.codes);
  }
  if (input.hasDealerAdditional || modality === "bank_additional") {
    codes.push(...SALE_DOCUMENT_LITERAL_LISTS.bank_additional.codes);
  }
  if (input.hasDiscount && baseModality !== "alfa_global") {
    codes.push("reconocimiento_descuento");
  }
  return [...new Set(codes)];
}
