export type TemplateFamily =
  | "contratos"
  | "formularios"
  | "cuadre_cierre"
  | "recepcion_entrega"
  | "declaraciones_reconocimientos"
  | "garantia_vehiculo"
  | "pagares"
  | "autorizaciones_poderes"
  | "cartas_solicitudes"
  | "recuperacion";

export type OperationalProcess =
  | "registro_evaluacion_cliente"
  | "negociacion_estructuracion"
  | "formalizacion_venta"
  | "financiamiento_interno"
  | "financiamiento_bancario"
  | "recepcion_vehiculo_pago"
  | "registro_depositos"
  | "cierre_operacion"
  | "entrega_comprador"
  | "matricula_traspaso"
  | "recuperacion_incumplimiento";

export type DocumentStage = "before_confirm" | "before_invoice" | "before_delivery" | "post_delivery";
export type FulfillmentMode = "generable" | "pending_content" | "external_evidence";
export type VehicleOrigin = "import" | "purchase" | "consignment" | "trade_in";
export type PaymentMode = "cash" | "bank" | "internal_financing";
export type TradeInMode = "none" | "agreed_value" | "consignment_for_initial";

export interface SaleOperationContext {
  process: "sale" | "recovery";
  vehicleSource: VehicleOrigin | string;
  paymentMode: PaymentMode;
  hasInternalAdditional: boolean;
  tradeInMode: TradeInMode;
  hasTradeInLoanPayoff?: boolean;
  hasDiscount?: boolean;
  hasDeposits?: boolean;
  hasBankCheckOrCommission?: boolean;
  hasPendingRegistration?: boolean;
  creditApproved?: boolean;
}

export interface GlobalDocumentDefinition {
  code: string;
  name: string;
  family: TemplateFamily;
  parentCode: string | null;
  variantCode: string | null;
  processCode: OperationalProcess;
  stage: DocumentStage;
  fulfillmentMode: FulfillmentMode;
  requiresGeneration: boolean;
  requiresSignature: boolean;
  requiresExternalEvidence: boolean;
  requiredSigners: string[];
  defaultModality: string;
  fileName: string | null;
  notes?: string;
  applies: (ctx: SaleOperationContext) => boolean;
}

export const FAMILY_LABELS: Record<TemplateFamily, string> = {
  contratos: "Contratos",
  formularios: "Formularios",
  cuadre_cierre: "Cuadre y cierre",
  recepcion_entrega: "Recepción y entrega",
  declaraciones_reconocimientos: "Declaraciones y reconocimientos",
  garantia_vehiculo: "Garantía del vehículo",
  pagares: "Pagarés",
  autorizaciones_poderes: "Autorizaciones y poderes",
  cartas_solicitudes: "Cartas y solicitudes",
  recuperacion: "Recuperación (Incumplimiento)"
};

export const PROCESS_LABELS: Record<OperationalProcess, string> = {
  registro_evaluacion_cliente: "Registro y evaluación del cliente",
  negociacion_estructuracion: "Negociación y estructuración de venta",
  formalizacion_venta: "Formalización de venta",
  financiamiento_interno: "Financiamiento interno",
  financiamiento_bancario: "Financiamiento bancario",
  recepcion_vehiculo_pago: "Recepción de vehículo como parte de pago",
  registro_depositos: "Registro de depósitos",
  cierre_operacion: "Cierre de operación",
  entrega_comprador: "Entrega al comprador",
  matricula_traspaso: "Matrícula y traspaso",
  recuperacion_incumplimiento: "Recuperación por incumplimiento"
};

export const STAGE_LABELS: Record<DocumentStage, string> = {
  before_confirm: "Antes de confirmar la venta",
  before_invoice: "Antes de emitir factura",
  before_delivery: "Antes de entregar el vehículo",
  post_delivery: "Después de la entrega / Trámites"
};

export const FULFILLMENT_LABELS: Record<FulfillmentMode, string> = {
  generable: "Generable desde el ERP",
  pending_content: "Formato fuente pendiente",
  external_evidence: "Evidencia externa adjunta"
};

const isNormalSale = (ctx: SaleOperationContext) => ctx.process === "sale";
const hasInternalFinancing = (ctx: SaleOperationContext) =>
  isNormalSale(ctx) && (ctx.paymentMode === "internal_financing" || ctx.hasInternalAdditional);
const hasBankFinancing = (ctx: SaleOperationContext) => isNormalSale(ctx) && ctx.paymentMode === "bank";
const hasTradeIn = (ctx: SaleOperationContext) => isNormalSale(ctx) && ctx.tradeInMode !== "none";

export const GLOBAL_DOCUMENT_CATALOG: GlobalDocumentDefinition[] = [
  // 1. Contratos
  {
    code: "contrato_venta_vehiculo",
    name: "Contrato de venta de vehículo",
    family: "contratos",
    parentCode: "contrato_venta",
    variantCode: null,
    processCode: "formalizacion_venta",
    stage: "before_invoice",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Comprador", "Vendedor", "Notario"],
    defaultModality: "all",
    fileName: "contrato_venta_vehiculo.md",
    applies: isNormalSale
  },
  {
    code: "venta_firmada_vehiculo_recibido",
    name: "Contrato de venta del vehículo recibido",
    family: "contratos",
    parentCode: "contrato_venta",
    variantCode: "vehiculo_recibido",
    processCode: "recepcion_vehiculo_pago",
    stage: "before_confirm",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Propietario recibido", "Dealer"],
    defaultModality: "bank_trade_in",
    fileName: "venta_firmada_vehiculo_recibido.md",
    notes: "Aplica al recibir vehículo por valor acordado o consignado para inicial, diferenciando sus variables de las del vendido.",
    applies: hasTradeIn
  },
  {
    code: "contrato_garantia_mobiliaria",
    name: "Contrato de garantía mobiliaria",
    family: "contratos",
    parentCode: null,
    variantCode: null,
    processCode: "financiamiento_interno",
    stage: "before_invoice",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Deudor", "Acreedor"],
    defaultModality: "financing",
    fileName: "contrato_garantia_mobiliaria.md",
    applies: hasInternalFinancing
  },

  // 2. Formularios (pendientes de contenido fuente; nunca inventar formatos)
  {
    code: "conozca_cliente",
    name: "Formulario Conozca su Cliente",
    family: "formularios",
    parentCode: null,
    variantCode: null,
    processCode: "registro_evaluacion_cliente",
    stage: "before_confirm",
    fulfillmentMode: "pending_content",
    requiresGeneration: false,
    requiresSignature: true,
    requiresExternalEvidence: true,
    requiredSigners: ["Cliente"],
    defaultModality: "all",
    fileName: null,
    notes: "Pendiente de formato fuente oficial; no publicar formulario inventado. Se adjunta el formulario firmado al expediente.",
    applies: isNormalSale
  },
  {
    code: "solicitud_credito",
    name: "Formulario solicitud de crédito",
    family: "formularios",
    parentCode: null,
    variantCode: null,
    processCode: "registro_evaluacion_cliente",
    stage: "before_confirm",
    fulfillmentMode: "pending_content",
    requiresGeneration: false,
    requiresSignature: true,
    requiresExternalEvidence: true,
    requiredSigners: ["Solicitante"],
    defaultModality: "financing",
    fileName: null,
    notes: "Pendiente de formato fuente oficial; aplica cuando existe solicitud de financiamiento interno o evaluación crediticia.",
    applies: (ctx) => hasInternalFinancing(ctx)
  },

  // 3. Cuadre y cierre
  {
    code: "cuadre_operacion",
    name: "Cuadre de operación",
    family: "cuadre_cierre",
    parentCode: null,
    variantCode: null,
    processCode: "negociacion_estructuracion",
    stage: "before_invoice",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: false,
    requiresExternalEvidence: false,
    requiredSigners: ["Vendedor", "Finanzas"],
    defaultModality: "all",
    fileName: "cuadre_operacion.md",
    applies: isNormalSale
  },
  {
    code: "cierre_operacion",
    name: "Cierre de operación",
    family: "cuadre_cierre",
    parentCode: null,
    variantCode: null,
    processCode: "cierre_operacion",
    stage: "before_delivery",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Vendedor", "Finanzas", "Gerencia"],
    defaultModality: "all",
    fileName: "cierre_operacion.md",
    applies: isNormalSale
  },

  // 4. Recepción y entrega
  {
    code: "conduce_vehiculo",
    name: "Conduce de entrega de vehículo",
    family: "recepcion_entrega",
    parentCode: "conduce",
    variantCode: "entrega",
    processCode: "entrega_comprador",
    stage: "before_delivery",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Comprador", "Despachador"],
    defaultModality: "all",
    fileName: "conduce_vehiculo.md",
    applies: isNormalSale
  },
  {
    code: "conduce_vehiculo_recibido",
    name: "Conduce de recepción del vehículo recibido",
    family: "recepcion_entrega",
    parentCode: "conduce",
    variantCode: "recepcion_recibido",
    processCode: "recepcion_vehiculo_pago",
    stage: "before_confirm",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Propietario recibido", "Tasador / Receptor"],
    defaultModality: "bank_trade_in",
    fileName: "conduce_vehiculo_recibido.md",
    applies: hasTradeIn
  },

  // 5. Declaraciones y reconocimientos
  {
    code: "declaracion_depositos_cliente",
    name: "Declaración de depósitos realizados por el cliente",
    family: "declaraciones_reconocimientos",
    parentCode: null,
    variantCode: null,
    processCode: "registro_depositos",
    stage: "before_invoice",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: true,
    requiredSigners: ["Cliente"],
    defaultModality: "all",
    fileName: "declaracion_depositos_cliente.md",
    applies: (ctx) => isNormalSale(ctx) && Boolean(ctx.hasDeposits || hasInternalFinancing(ctx))
  },
  {
    code: "declaracion_responsabilidad_recepcion",
    name: "Declaración de responsabilidad y constancia de recepción",
    family: "declaraciones_reconocimientos",
    parentCode: null,
    variantCode: null,
    processCode: "entrega_comprador",
    stage: "before_delivery",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Comprador"],
    defaultModality: "all",
    fileName: "declaracion_responsabilidad_recepcion.md",
    applies: isNormalSale
  },
  {
    code: "declaracion_jurada_terminos_adquisicion",
    name: "Declaración jurada sobre términos de adquisición",
    family: "declaraciones_reconocimientos",
    parentCode: null,
    variantCode: null,
    processCode: "financiamiento_interno",
    stage: "before_invoice",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Comprador", "Notario"],
    defaultModality: "financing",
    fileName: "declaracion_jurada_terminos_adquisicion.md",
    applies: hasInternalFinancing
  },
  {
    code: "reconocimiento_operacion",
    name: "Reconocimiento de operación",
    family: "declaraciones_reconocimientos",
    parentCode: null,
    variantCode: null,
    processCode: "negociacion_estructuracion",
    stage: "before_invoice",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Comprador", "Dealer"],
    defaultModality: "all",
    fileName: "reconocimiento_operacion.md",
    applies: (ctx) => isNormalSale(ctx) && (ctx.paymentMode !== "cash" || ctx.hasInternalAdditional || hasTradeIn(ctx))
  },
  {
    code: "reconocimiento_descuento",
    name: "Reconocimiento de descuento",
    family: "declaraciones_reconocimientos",
    parentCode: null,
    variantCode: null,
    processCode: "negociacion_estructuracion",
    stage: "before_invoice",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Comprador", "Vendedor"],
    defaultModality: "all",
    fileName: "reconocimiento_descuento.md",
    applies: (ctx) => isNormalSale(ctx) && Boolean(ctx.hasDiscount)
  },

  // 6. Garantía del vehículo
  {
    code: "declaracion_garantia_vehiculo",
    name: "Declaración de garantía de vehículo",
    family: "garantia_vehiculo",
    parentCode: "garantia_vehiculo",
    variantCode: "cobertura_parametrizada",
    processCode: "entrega_comprador",
    stage: "before_delivery",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Comprador", "Gerencia", "Notario"],
    defaultModality: "all",
    fileName: "declaracion_garantia_vehiculo.md",
    applies: isNormalSale
  },

  // 7. Pagarés (familia con variantes)
  {
    code: "pagare_notarial_con_descripcion",
    name: "Pagaré notarial con descripción del vehículo",
    family: "pagares",
    parentCode: "pagare_notarial",
    variantCode: "con_vehiculo",
    processCode: "financiamiento_interno",
    stage: "before_invoice",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Deudor", "Notario"],
    defaultModality: "financing",
    fileName: "pagare_notarial_con_descripcion.md",
    applies: (ctx) => isNormalSale(ctx) && ctx.paymentMode === "internal_financing"
  },
  {
    code: "pagare_notarial_sin_descripcion",
    name: "Pagaré notarial sin descripción del vehículo",
    family: "pagares",
    parentCode: "pagare_notarial",
    variantCode: "sin_vehiculo",
    processCode: "financiamiento_interno",
    stage: "before_invoice",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Deudor", "Notario"],
    defaultModality: "bank_additional",
    fileName: "pagare_notarial_sin_descripcion.md",
    applies: (ctx) => isNormalSale(ctx) && ctx.hasInternalAdditional
  },
  {
    code: "pagare_notarial_monto_vehiculo_recibido",
    name: "Pagaré notarial por monto de vehículo recibido",
    family: "pagares",
    parentCode: "pagare_notarial",
    variantCode: "vehiculo_recibido",
    processCode: "recepcion_vehiculo_pago",
    stage: "before_confirm",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Propietario recibido", "Notario"],
    defaultModality: "bank_trade_in",
    fileName: "pagare_notarial_monto_vehiculo_recibido.md",
    applies: (ctx) => isNormalSale(ctx) && ctx.tradeInMode === "agreed_value"
  },
  {
    code: "compromiso_anular_pagare",
    name: "Compromiso de anular pagaré",
    family: "pagares",
    parentCode: "pagare_notarial",
    variantCode: "compromiso_anulacion",
    processCode: "matricula_traspaso",
    stage: "post_delivery",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Acreedor / Dealer", "Notario"],
    defaultModality: "bank",
    fileName: "compromiso_anular_pagare.md",
    applies: (ctx) => isNormalSale(ctx) && (ctx.paymentMode === "bank" || ctx.hasInternalAdditional) && Boolean(ctx.hasPendingRegistration)
  },

  // 8. Autorizaciones y poderes
  {
    code: "autorizacion_venta_vehiculo_recibido",
    name: "Autorización de venta del vehículo recibido",
    family: "autorizaciones_poderes",
    parentCode: null,
    variantCode: null,
    processCode: "recepcion_vehiculo_pago",
    stage: "before_confirm",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Propietario recibido", "Dealer"],
    defaultModality: "bank_trade_in",
    fileName: "autorizacion_venta_vehiculo_recibido.md",
    applies: hasTradeIn
  },
  {
    code: "autorizacion_transferencia",
    name: "Autorización de transferencia / desembolso",
    family: "autorizaciones_poderes",
    parentCode: null,
    variantCode: null,
    processCode: "financiamiento_interno",
    stage: "before_invoice",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Comprador", "Dealer"],
    defaultModality: "all",
    fileName: "autorizacion_transferencia.md",
    applies: (ctx) => hasInternalFinancing(ctx) || Boolean(hasBankFinancing(ctx) && ctx.hasBankCheckOrCommission)
  },
  {
    code: "certificacion_autorizacion_informacion_prestamo",
    name: "Autorización para suministrar información de préstamo",
    family: "autorizaciones_poderes",
    parentCode: null,
    variantCode: null,
    processCode: "financiamiento_bancario",
    stage: "before_invoice",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Cliente"],
    defaultModality: "bank",
    fileName: "certificacion_autorizacion_informacion_prestamo.md",
    applies: hasBankFinancing
  },
  {
    code: "autorizacion_saldar_prestamo_vehiculo",
    name: "Autorización de saldar préstamo de vehículo",
    family: "autorizaciones_poderes",
    parentCode: null,
    variantCode: null,
    processCode: "recepcion_vehiculo_pago",
    stage: "before_invoice",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: true,
    requiredSigners: ["Propietario recibido"],
    defaultModality: "bank_trade_in",
    fileName: "autorizacion_saldar_prestamo_vehiculo.md",
    applies: (ctx) => hasTradeIn(ctx) && Boolean(ctx.hasTradeInLoanPayoff)
  },
  {
    code: "poder_retiro_matricula_original",
    name: "Poder especial para retiro de matrícula original",
    family: "autorizaciones_poderes",
    parentCode: null,
    variantCode: null,
    processCode: "matricula_traspaso",
    stage: "before_delivery",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Otorgante", "Notario"],
    defaultModality: "bank",
    fileName: "poder_retiro_matricula_original.md",
    applies: (ctx) => isNormalSale(ctx) && ctx.paymentMode !== "cash" && Boolean(ctx.hasPendingRegistration)
  },
  {
    code: "autorizacion_entrega_cheque",
    name: "Autorización de entrega o retiro de cheque",
    family: "autorizaciones_poderes",
    parentCode: null,
    variantCode: null,
    processCode: "financiamiento_bancario",
    stage: "before_invoice",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Beneficiario / Comprador"],
    defaultModality: "bank",
    fileName: "autorizacion_entrega_cheque.md",
    applies: (ctx) => hasBankFinancing(ctx) && Boolean(ctx.hasBankCheckOrCommission)
  },

  // 9. Cartas y solicitudes
  {
    code: "carta_aprobacion_prestamo",
    name: "Carta de aprobación de préstamo",
    family: "cartas_solicitudes",
    parentCode: null,
    variantCode: null,
    processCode: "financiamiento_interno",
    stage: "before_delivery",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Emisor autorizado / Acreedor"],
    defaultModality: "financing",
    fileName: "carta_aprobacion_prestamo.md",
    notes: "Solo utilizable por emisor autorizado en financiamiento interno con crédito previamente aprobado.",
    applies: (ctx) => hasInternalFinancing(ctx)
  },
  {
    code: "carta_autorizacion_deposito",
    name: "Carta de instrucciones y autorización de depósito",
    family: "cartas_solicitudes",
    parentCode: null,
    variantCode: null,
    processCode: "financiamiento_interno",
    stage: "before_invoice",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Cliente", "Acreedor"],
    defaultModality: "financing",
    fileName: "carta_autorizacion_deposito.md",
    applies: hasInternalFinancing
  },
  {
    code: "carta_solicitud_de_comision",
    name: "Carta de solicitud de comisión",
    family: "cartas_solicitudes",
    parentCode: null,
    variantCode: null,
    processCode: "financiamiento_bancario",
    stage: "before_invoice",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: false,
    requiresExternalEvidence: false,
    requiredSigners: ["Dealer / Gerencia"],
    defaultModality: "bank",
    fileName: "carta_solicitud_de_comision.md",
    applies: (ctx) => hasBankFinancing(ctx) && Boolean(ctx.hasBankCheckOrCommission)
  },
  {
    code: "carta_dgii_registro_cliente",
    name: "Comunicación a DGII para registro de cliente",
    family: "cartas_solicitudes",
    parentCode: null,
    variantCode: null,
    processCode: "matricula_traspaso",
    stage: "post_delivery",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: false,
    requiresExternalEvidence: false,
    requiredSigners: ["Dealer"],
    defaultModality: "all",
    fileName: "carta_dgii_registro_cliente.md",
    applies: (ctx) => isNormalSale(ctx) && (ctx.vehicleSource === "import" || Boolean(ctx.hasPendingRegistration))
  },

  // 10. Recuperación (exclusivo de flujo de recuperación por incumplimiento)
  {
    code: "autorizacion_incautar_vehiculo",
    name: "Autorización de incautación ante incumplimiento",
    family: "recuperacion",
    parentCode: "autorizacion_recuperacion",
    variantCode: "incautacion",
    processCode: "recuperacion_incumplimiento",
    stage: "post_delivery",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Deudor", "Acreedor"],
    defaultModality: "recovery",
    fileName: "autorizacion_incautar_vehiculo.md",
    notes: "Documento exclusivo del flujo de recuperación por incumplimiento; nunca aparece en ventas normales.",
    applies: (ctx) => ctx.process === "recovery"
  },
  {
    code: "autorizacion_venta_entrega_voluntaria",
    name: "Autorización de venta por entrega voluntaria",
    family: "recuperacion",
    parentCode: "autorizacion_recuperacion",
    variantCode: "entrega_voluntaria",
    processCode: "recuperacion_incumplimiento",
    stage: "post_delivery",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Deudor", "Dealer"],
    defaultModality: "recovery",
    fileName: "autorizacion_venta_entrega_voluntaria.md",
    notes: "Documento exclusivo del flujo de recuperación por incumplimiento; nunca aparece en ventas normales.",
    applies: (ctx) => ctx.process === "recovery"
  }
];

export interface ExternalEvidenceSpec {
  code: string;
  name: string;
  processCode: OperationalProcess;
  stage: DocumentStage;
  applies: (ctx: SaleOperationContext) => boolean;
}

export const EXTERNAL_EVIDENCES_CATALOG: ExternalEvidenceSpec[] = [
  {
    code: "evidencia_aprobacion_bancaria",
    name: "Carta de aprobación emitida por el banco",
    processCode: "financiamiento_bancario",
    stage: "before_invoice",
    applies: hasBankFinancing
  },
  {
    code: "evidencia_comprobante_deposito",
    name: "Comprobante de depósito / transferencia del cliente",
    processCode: "registro_depositos",
    stage: "before_invoice",
    applies: (ctx) => isNormalSale(ctx) && Boolean(ctx.hasDeposits)
  },
  {
    code: "evidencia_placa_provisional",
    name: "Placa provisional emitida por la DGII",
    processCode: "matricula_traspaso",
    stage: "before_delivery",
    applies: (ctx) => isNormalSale(ctx) && (ctx.vehicleSource === "import" || Boolean(ctx.hasPendingRegistration))
  },
  {
    code: "evidencia_autorizacion_pago_dgii",
    name: "Autorización de pago de impuestos DGII",
    processCode: "matricula_traspaso",
    stage: "post_delivery",
    applies: (ctx) => isNormalSale(ctx) && Boolean(ctx.hasPendingRegistration)
  }
];

export function resolveApplicableDocuments(context: SaleOperationContext): GlobalDocumentDefinition[] {
  const seen = new Set<string>();
  const resolved: GlobalDocumentDefinition[] = [];
  for (const doc of GLOBAL_DOCUMENT_CATALOG) {
    if (seen.has(doc.code)) continue;
    if (doc.applies(context)) {
      seen.add(doc.code);
      resolved.push(doc);
    }
  }
  return resolved;
}

export function resolveApplicableEvidences(context: SaleOperationContext): ExternalEvidenceSpec[] {
  return EXTERNAL_EVIDENCES_CATALOG.filter((item) => item.applies(context));
}

export function findGlobalDocumentDefinition(code: string): GlobalDocumentDefinition | null {
  return GLOBAL_DOCUMENT_CATALOG.find((item) => item.code === code) ?? null;
}

export interface OperationFingerprintInput {
  customerId: string;
  vehicleId: string | null;
  salePrice: number;
  downPayment: number;
  financedAmount: number;
  dealerFinancedAmount: number;
  chargeableFeesTotal: number;
  totalAmount: number;
  saleCurrency: string;
  saleType: string;
  tradeInVehicleId?: string | null;
  tradeInAgreedValue?: number | null;
}

export function computeOperationFingerprint(input: OperationFingerprintInput): string {
  return [
    input.customerId,
    input.vehicleId ?? "",
    input.saleCurrency,
    input.saleType,
    input.salePrice.toFixed(2),
    input.downPayment.toFixed(2),
    input.financedAmount.toFixed(2),
    input.dealerFinancedAmount.toFixed(2),
    input.chargeableFeesTotal.toFixed(2),
    input.totalAmount.toFixed(2),
    input.tradeInVehicleId ?? "",
    input.tradeInAgreedValue != null ? Number(input.tradeInAgreedValue).toFixed(2) : ""
  ].join("|");
}

export function isArtifactStale(
  snapshot: Record<string, unknown> | null | undefined,
  currentFingerprint: string
): boolean {
  if (!snapshot) return false;
  const saved = snapshot._operation_fingerprint;
  return typeof saved === "string" && saved.length > 0 && saved !== currentFingerprint;
}
