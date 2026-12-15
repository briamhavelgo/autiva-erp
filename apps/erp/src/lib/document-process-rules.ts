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
export type FingerprintScope = "parties" | "vehicle" | "pricing" | "financing" | "warranty" | "tradeIn" | "payments" | "dates" | "manualExtras";
export type ComplianceStatus =
  | "pending_generation"
  | "generated"
  | "pending_signature"
  | "signed_pending_review"
  | "accepted"
  | "rejected"
  | "outdated"
  | "pending_evidence";

export const COMPLIANCE_STATUS_LABELS: Record<ComplianceStatus, string> = {
  pending_generation: "Pendiente de generación",
  generated: "Generado",
  pending_signature: "Pendiente de firma",
  signed_pending_review: "Firmado / Pendiente de revisión",
  accepted: "Revisado y aceptado",
  rejected: "Rechazado",
  outdated: "Desactualizado",
  pending_evidence: "Pendiente de evidencia"
};

export interface ManualFieldRule {
  label: string;
  type: "text" | "number" | "date";
  minLength?: number;
  maxLength?: number;
  pattern?: RegExp;
  required?: boolean;
}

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

export interface DocumentRulesJson {
  stage?: DocumentStage;
  process?: "sale" | "recovery";
  always_required?: boolean;
  disabled?: boolean;
  requires_generation?: boolean;
  requires_signature?: boolean;
  requires_external_evidence?: boolean;
  required_signers?: string[];
  payment_modes?: PaymentMode[];
  include_internal_additional?: boolean;
  requires_internal_additional?: boolean;
  requires_non_cash?: boolean;
  trade_in_modes?: Array<"agreed_value" | "consignment_for_initial">;
  requires_trade_in?: boolean;
  requires_trade_in_loan_payoff?: boolean;
  requires_discount?: boolean;
  requires_deposits?: boolean;
  deposits_or_internal_financing?: boolean;
  requires_bank_check_or_commission?: boolean;
  bank_check_or_internal_financing?: boolean;
  requires_pending_registration?: boolean;
  import_or_pending_registration?: boolean;
  any_financing_or_trade_in?: boolean;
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
  rules?: DocumentRulesJson;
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

  // 2. Formularios (la solicitud de crédito sigue pendiente de formato fuente; nunca inventar formatos)
  {
    code: "conozca_cliente",
    name: "Formulario Conozca su Cliente",
    family: "formularios",
    parentCode: null,
    variantCode: null,
    processCode: "registro_evaluacion_cliente",
    stage: "before_confirm",
    fulfillmentMode: "generable",
    requiresGeneration: true,
    requiresSignature: true,
    requiresExternalEvidence: false,
    requiredSigners: ["Cliente"],
    defaultModality: "all",
    fileName: "conozca_cliente.md",
    notes: "No existe un formulario oficial único de la DGII: es un modelo propio basado en los datos mínimos del art. 23 de la Norma 02-2018. Cada empresa lo ajusta a su programa de cumplimiento.",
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
  responsible: string;
  applies: (ctx: SaleOperationContext) => boolean;
}

export const EXTERNAL_EVIDENCES_CATALOG: ExternalEvidenceSpec[] = [
  {
    code: "evidencia_aprobacion_bancaria",
    name: "Carta de aprobación emitida por el banco",
    processCode: "financiamiento_bancario",
    stage: "before_invoice",
    responsible: "Finanzas / Ventas",
    applies: hasBankFinancing
  },
  {
    code: "evidencia_comprobante_deposito",
    name: "Comprobante de depósito / transferencia del cliente",
    processCode: "registro_depositos",
    stage: "before_invoice",
    responsible: "Caja / Ventas",
    applies: (ctx) => isNormalSale(ctx) && Boolean(ctx.hasDeposits)
  },
  {
    code: "evidencia_placa_provisional",
    name: "Placa provisional emitida por la DGII",
    processCode: "matricula_traspaso",
    stage: "before_delivery",
    responsible: "Gestoría / Trámites",
    applies: (ctx) => isNormalSale(ctx) && (ctx.vehicleSource === "import" || Boolean(ctx.hasPendingRegistration))
  },
  {
    code: "evidencia_autorizacion_pago_dgii",
    name: "Autorización de pago de impuestos DGII",
    processCode: "matricula_traspaso",
    stage: "post_delivery",
    responsible: "Gestoría / Trámites",
    applies: (ctx) => isNormalSale(ctx) && Boolean(ctx.hasPendingRegistration)
  }
];

export function resolveApplicableDocuments(
  context: SaleOperationContext,
  catalog: GlobalDocumentDefinition[] = GLOBAL_DOCUMENT_CATALOG
): GlobalDocumentDefinition[] {
  const seen = new Set<string>();
  const resolved: GlobalDocumentDefinition[] = [];
  for (const doc of catalog) {
    if (seen.has(doc.code)) continue;
    if (doc.applies(context)) {
      seen.add(doc.code);
      resolved.push(doc);
    }
  }
  return resolved;
}

export function resolveApplicableEvidences(
  context: SaleOperationContext,
  catalog?: GlobalDocumentDefinition[]
): ExternalEvidenceSpec[] {
  if (!catalog) {
    return EXTERNAL_EVIDENCES_CATALOG.filter((item) => item.applies(context));
  }
  const byCode = new Map(catalog.map((d) => [d.code, d]));
  const result: ExternalEvidenceSpec[] = [];
  const seen = new Set<string>();

  for (const ev of EXTERNAL_EVIDENCES_CATALOG) {
    const dbOverride = byCode.get(ev.code);
    if (dbOverride) {
      seen.add(ev.code);
      if (dbOverride.applies(context)) {
        result.push({
          code: dbOverride.code,
          name: dbOverride.name,
          processCode: dbOverride.processCode,
          stage: dbOverride.stage,
          responsible: dbOverride.requiredSigners[0] ?? ev.responsible,
          applies: dbOverride.applies
        });
      }
      continue;
    }
    if (ev.applies(context)) {
      seen.add(ev.code);
      result.push(ev);
    }
  }

  for (const doc of catalog) {
    if (seen.has(doc.code)) continue;
    if (doc.fulfillmentMode === "external_evidence" && doc.applies(context)) {
      seen.add(doc.code);
      result.push({
        code: doc.code,
        name: doc.name,
        processCode: doc.processCode,
        stage: doc.stage,
        responsible: doc.requiredSigners[0] ?? "Ventas / Gestoría",
        applies: doc.applies
      });
    }
  }

  return result;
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

export const PROTECTED_ERP_FIELDS = new Set<string>([
  "order_no",
  "sale_date",
  "delivery_date",
  "sale_currency",
  "currency",
  "sale_price",
  "authorized_additional_fees_total",
  "total_amount",
  "initial_payment",
  "financed_amount",
  "dealer_financed_amount",
  "lender_name",
  "creditor_legal_name",
  "creditor_rnc",
  "salesperson_name",
  "customer_name",
  "customer_document",
  "customer_nationality",
  "customer_civil_status",
  "customer_address",
  "customer_phone",
  "customer_email",
  "buyer_name",
  "buyer_document",
  "buyer_address",
  "buyer_nationality",
  "buyer_civil_status",
  "grantor_name",
  "grantor_document",
  "grantor_address",
  "grantor_nationality",
  "grantor_civil_status",
  "seller_name",
  "seller_document",
  "seller_address",
  "dealer_legal_name",
  "dealer_rnc",
  "dealer_address",
  "dealer_phone",
  "dealer_email",
  "dealer_manager_name",
  "vehicle_make",
  "vehicle_model",
  "vehicle_year",
  "vehicle_type",
  "vehicle_color",
  "vehicle_vin",
  "vehicle_plate",
  "vehicle_stock_no",
  "vehicle_mileage",
  "interest_rate",
  "term_months",
  "dealer_interest_rate",
  "dealer_term_months",
  "warranty_days",
  "warranty_months",
  "warranty_mileage",
  "warranty_coverage",
  "default_grace_days",
  "overdue_balance",
  "trade_in_vehicle_make",
  "trade_in_vehicle_model",
  "trade_in_vehicle_year",
  "trade_in_vehicle_vin",
  "trade_in_vehicle_plate",
  "trade_in_vehicle_color",
  "trade_in_vehicle_type",
  "trade_in_vehicle_mileage",
  "trade_in_owner_name",
  "trade_in_owner_document",
  "trade_in_owner_address",
  "trade_in_buyer_name",
  "trade_in_buyer_document",
  "trade_in_buyer_address",
  "trade_in_currency",
  "trade_in_agreed_value"
]);

export const COMMON_MANUAL_FIELDS: Record<string, ManualFieldRule> = {
  city: { label: "Ciudad de emisión", type: "text", minLength: 2, maxLength: 100 },
  notary_name: { label: "Nombre del notario", type: "text", minLength: 3, maxLength: 140 },
  notary_exequatur: { label: "Exequátur del notario", type: "text", minLength: 2, maxLength: 40 },
  notary_jurisdiction: { label: "Jurisdicción notarial", type: "text", minLength: 2, maxLength: 120 },
  witness_1_name: { label: "Testigo 1", type: "text", minLength: 3, maxLength: 120 },
  witness_2_name: { label: "Testigo 2", type: "text", minLength: 3, maxLength: 120 },
  received_by: { label: "Recibido por", type: "text", minLength: 3, maxLength: 120 }
};

export const MANUAL_FIELDS_BY_DOCUMENT: Record<string, Record<string, ManualFieldRule>> = {
  carta_aprobacion_prestamo: {
    loan_approval_reference: { label: "Referencia de aprobación", type: "text", minLength: 2, maxLength: 80, required: true },
    loan_approval_conditions: { label: "Condiciones de entrega y desembolso", type: "text", minLength: 3, maxLength: 400 },
    registration_delivery_deadline: { label: "Plazo entrega matrícula original", type: "text", minLength: 2, maxLength: 80 },
    creditor_authorized_signer: { label: "Firmante autorizado del acreedor", type: "text", minLength: 3, maxLength: 120 },
    creditor_signer_position: { label: "Cargo del firmante", type: "text", minLength: 2, maxLength: 80 }
  },
  carta_autorizacion_deposito: {
    creditor_bank_name: { label: "Banco del acreedor", type: "text", minLength: 2, maxLength: 100 },
    creditor_bank_account: { label: "Cuenta bancaria del acreedor", type: "text", minLength: 4, maxLength: 60 },
    creditor_collections_phone: { label: "Teléfono de cobros", type: "text", minLength: 7, maxLength: 30 },
    creditor_notification_channel: { label: "Canal de notificación", type: "text", minLength: 2, maxLength: 60 },
    creditor_collections_whatsapp: { label: "WhatsApp de cobros", type: "text", minLength: 7, maxLength: 30 }
  },
  carta_solicitud_de_comision: {
    commission_amount: { label: "Monto de comisión", type: "number", maxLength: 24 },
    bank_executive_name: { label: "Ejecutivo bancario", type: "text", minLength: 2, maxLength: 120 }
  },
  autorizacion_entrega_cheque: {
    authorized_person_name: { label: "Persona autorizada a retirar", type: "text", minLength: 3, maxLength: 140 },
    authorized_person_document: { label: "Documento de identidad del autorizado", type: "text", minLength: 5, maxLength: 30 },
    check_number: { label: "Número de cheque", type: "text", minLength: 1, maxLength: 40 }
  },
  poder_retiro_matricula_original: {
    authorized_person_name: { label: "Persona autorizada a retirar", type: "text", minLength: 3, maxLength: 140 },
    authorized_person_document: { label: "Documento del autorizado", type: "text", minLength: 5, maxLength: 30 }
  },
  reconocimiento_descuento: {
    discount_reason: { label: "Motivo del descuento", type: "text", minLength: 3, maxLength: 300 }
  },
  autorizacion_incautar_vehiculo: {
    seizure_reason: { label: "Motivo de recuperación / incautación", type: "text", minLength: 3, maxLength: 400 }
  },
  autorizacion_venta_entrega_voluntaria: {
    voluntary_surrender_date: { label: "Fecha de entrega voluntaria", type: "date", pattern: /^\d{4}-\d{2}-\d{2}$/ }
  }
};

export function getAllowedManualFields(docCode: string): Record<string, ManualFieldRule> {
  return {
    ...COMMON_MANUAL_FIELDS,
    ...(MANUAL_FIELDS_BY_DOCUMENT[docCode] ?? {})
  };
}

export function validateManualFieldsInput(
  docCode: string,
  raw: Record<string, unknown> | null | undefined
): { valid: Record<string, string>; errors: string[] } {
  const allowed = getAllowedManualFields(docCode);
  const valid: Record<string, string> = {};
  const errors: string[] = [];
  if (!raw) return { valid, errors };

  for (const [key, value] of Object.entries(raw)) {
    if (PROTECTED_ERP_FIELDS.has(key)) {
      errors.push(`El campo protegido "${key}" no puede modificarse manualmente.`);
      continue;
    }
    const rule = allowed[key];
    if (!rule) {
      errors.push(`El campo "${key}" no está permitido para este documento.`);
      continue;
    }
    const str = typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
    if (!str) {
      if (rule.required) errors.push(`El campo "${rule.label}" es obligatorio.`);
      continue;
    }
    if (rule.minLength && str.length < rule.minLength) {
      errors.push(`"${rule.label}" debe tener al menos ${rule.minLength} caracteres.`);
      continue;
    }
    if (rule.maxLength && str.length > rule.maxLength) {
      errors.push(`"${rule.label}" excede el máximo de ${rule.maxLength} caracteres.`);
      continue;
    }
    if (rule.type === "number" && Number.isNaN(Number(str.replace(/,/g, "")))) {
      errors.push(`"${rule.label}" debe ser numérico.`);
      continue;
    }
    if (rule.pattern && !rule.pattern.test(str)) {
      errors.push(`"${rule.label}" tiene formato inválido.`);
      continue;
    }
    valid[key] = str;
  }
  return { valid, errors };
}

export const DOCUMENT_FINGERPRINT_SCOPES: Record<string, FingerprintScope[]> = {
  conduce_vehiculo: ["parties", "vehicle", "dates"],
  conduce_vehiculo_en_proceso_venta: ["parties", "vehicle", "dates"],
  declaracion_responsabilidad_recepcion: ["parties", "vehicle", "dates"],
  declaracion_garantia_vehiculo: ["parties", "vehicle", "warranty", "dates"],
  reconocimiento_garantia_vehiculo: ["parties", "vehicle", "warranty", "dates"],
  cuadre_operacion: ["parties", "vehicle", "pricing", "financing", "tradeIn", "dates"],
  cierre_operacion: ["parties", "vehicle", "pricing", "financing", "tradeIn", "payments", "dates"],
  cierre_ventas: ["parties", "vehicle", "pricing", "financing", "tradeIn", "payments", "dates"],
  declaracion_depositos_cliente: ["parties", "pricing", "payments", "dates"],
  evidencia_comprobante_deposito: ["payments"],
  reconocimiento_descuento: ["parties", "pricing", "dates", "manualExtras"],
  reconocimiento_operacion: ["parties", "vehicle", "pricing", "financing", "dates"],
  contrato_venta_vehiculo: ["parties", "vehicle", "pricing", "financing", "warranty", "tradeIn", "dates"],
  contrato_garantia_mobiliaria: ["parties", "vehicle", "financing", "dates", "manualExtras"],
  pagare_notarial: ["parties", "vehicle", "financing", "dates", "manualExtras"],
  pagare_notarial_con_descripcion: ["parties", "vehicle", "financing", "dates", "manualExtras"],
  pagare_notarial_sin_descripcion: ["parties", "financing", "dates", "manualExtras"],
  declaracion_jurada_terminos_adquisicion: ["parties", "vehicle", "financing", "dates", "manualExtras"],
  carta_aprobacion_prestamo: ["parties", "vehicle", "financing", "dates", "manualExtras"],
  carta_autorizacion_deposito: ["parties", "financing", "dates", "manualExtras"],
  autorizacion_venta_vehiculo_recibido: ["parties", "tradeIn", "dates"],
  venta_firmada_vehiculo_recibido: ["parties", "tradeIn", "dates"],
  conduce_vehiculo_recibido: ["parties", "tradeIn", "dates"],
  pagare_notarial_monto_vehiculo_recibido: ["parties", "tradeIn", "dates", "manualExtras"]
};

export interface DocumentFingerprintData {
  parties: Record<string, unknown>;
  vehicle: Record<string, unknown>;
  pricing: Record<string, unknown>;
  financing: Record<string, unknown>;
  warranty: Record<string, unknown>;
  tradeIn: Record<string, unknown>;
  payments?: unknown;
  dates: Record<string, unknown>;
  manualExtras?: Record<string, unknown>;
}

export function getDocumentFingerprintScopes(docCode: string): FingerprintScope[] {
  return DOCUMENT_FINGERPRINT_SCOPES[docCode] ?? ["parties", "vehicle", "pricing", "financing", "tradeIn", "dates"];
}

function canonicalizeFingerprintValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeFingerprintValue);
  }
  if (value && typeof value === "object") {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) {
        sorted[key] = canonicalizeFingerprintValue(v);
      }
    }
    return sorted;
  }
  return value;
}

export function computeDocumentFingerprint(docCode: string, data: DocumentFingerprintData): string {
  const scopes = getDocumentFingerprintScopes(docCode);
  const picked: Record<string, unknown> = {};
  for (const scope of scopes) {
    picked[scope] = canonicalizeFingerprintValue(data[scope] ?? (scope === "payments" ? [] : {}));
  }
  return JSON.stringify(picked);
}

export function isDocumentArtifactStale(
  docCode: string,
  snapshot: Record<string, unknown> | null | undefined,
  currentData: DocumentFingerprintData
): boolean {
  if (!snapshot) return false;
  const savedDocFp = snapshot._doc_fingerprint;
  if (typeof savedDocFp === "string" && savedDocFp.length > 0) {
    return savedDocFp !== computeDocumentFingerprint(docCode, currentData);
  }
  return false;
}

const VALID_FAMILIES = new Set<TemplateFamily>([
  "contratos",
  "formularios",
  "cuadre_cierre",
  "recepcion_entrega",
  "declaraciones_reconocimientos",
  "garantia_vehiculo",
  "pagares",
  "autorizaciones_poderes",
  "cartas_solicitudes",
  "recuperacion"
]);

const VALID_PROCESSES = new Set<OperationalProcess>([
  "registro_evaluacion_cliente",
  "negociacion_estructuracion",
  "formalizacion_venta",
  "financiamiento_interno",
  "financiamiento_bancario",
  "recepcion_vehiculo_pago",
  "registro_depositos",
  "cierre_operacion",
  "entrega_comprador",
  "matricula_traspaso",
  "recuperacion_incumplimiento"
]);

const VALID_STAGES = new Set<DocumentStage>([
  "before_confirm",
  "before_invoice",
  "before_delivery",
  "post_delivery"
]);

const VALID_FULFILLMENT_MODES = new Set<FulfillmentMode>([
  "generable",
  "pending_content",
  "external_evidence"
]);

const RULE_APPLICABILITY_KEYS = [
  "process",
  "always_required",
  "payment_modes",
  "include_internal_additional",
  "requires_internal_additional",
  "requires_non_cash",
  "trade_in_modes",
  "requires_trade_in",
  "requires_trade_in_loan_payoff",
  "requires_discount",
  "requires_deposits",
  "deposits_or_internal_financing",
  "requires_bank_check_or_commission",
  "bank_check_or_internal_financing",
  "requires_pending_registration",
  "import_or_pending_registration",
  "any_financing_or_trade_in"
] as const;

function hasDeclarativeApplicabilityRules(rules: Record<string, unknown>): boolean {
  return RULE_APPLICABILITY_KEYS.some((key) => rules[key] !== undefined);
}

export function evaluateDocumentRule(
  rawRules: DocumentRulesJson | Record<string, unknown> | null | undefined,
  processCode: OperationalProcess,
  ctx: SaleOperationContext
): boolean {
  const rules = (rawRules ?? {}) as DocumentRulesJson;
  if (rules.disabled === true) return false;

  const ruleProcess = rules.process ?? (processCode === "recuperacion_incumplimiento" ? "recovery" : "sale");
  if (ruleProcess !== ctx.process) return false;
  if (ruleProcess === "recovery") return true;

  let hasExplicitCond = false;

  if (Array.isArray(rules.payment_modes)) {
    hasExplicitCond = true;
    const matchedPayment = rules.payment_modes.includes(ctx.paymentMode);
    const matchedAdditional =
      rules.include_internal_additional === true &&
      ctx.hasInternalAdditional &&
      rules.payment_modes.includes("internal_financing");
    if (!matchedPayment && !matchedAdditional) return false;
  }

  if (rules.requires_internal_additional === true) {
    hasExplicitCond = true;
    if (!ctx.hasInternalAdditional) return false;
  }

  if (rules.requires_non_cash === true) {
    hasExplicitCond = true;
    if (ctx.paymentMode === "cash" && !ctx.hasInternalAdditional) return false;
  }

  if (Array.isArray(rules.trade_in_modes)) {
    hasExplicitCond = true;
    if (ctx.tradeInMode === "none" || !rules.trade_in_modes.includes(ctx.tradeInMode)) return false;
  }

  if (rules.requires_trade_in === true) {
    hasExplicitCond = true;
    if (!hasTradeIn(ctx)) return false;
  }

  if (rules.requires_trade_in_loan_payoff === true) {
    hasExplicitCond = true;
    if (!(hasTradeIn(ctx) && Boolean(ctx.hasTradeInLoanPayoff))) return false;
  }

  if (rules.requires_discount === true) {
    hasExplicitCond = true;
    if (!ctx.hasDiscount) return false;
  }

  if (rules.requires_deposits === true) {
    hasExplicitCond = true;
    if (!ctx.hasDeposits) return false;
  }

  if (rules.deposits_or_internal_financing === true) {
    hasExplicitCond = true;
    if (!(Boolean(ctx.hasDeposits) || hasInternalFinancing(ctx))) return false;
  }

  if (rules.requires_bank_check_or_commission === true) {
    hasExplicitCond = true;
    if (!(hasBankFinancing(ctx) && Boolean(ctx.hasBankCheckOrCommission))) return false;
  }

  if (rules.bank_check_or_internal_financing === true) {
    hasExplicitCond = true;
    if (!(hasInternalFinancing(ctx) || (hasBankFinancing(ctx) && Boolean(ctx.hasBankCheckOrCommission)))) return false;
  }

  if (rules.requires_pending_registration === true) {
    hasExplicitCond = true;
    if (!ctx.hasPendingRegistration) return false;
  }

  if (rules.import_or_pending_registration === true) {
    hasExplicitCond = true;
    if (!(ctx.vehicleSource === "import" || Boolean(ctx.hasPendingRegistration))) return false;
  }

  if (rules.any_financing_or_trade_in === true) {
    hasExplicitCond = true;
    if (!(ctx.paymentMode !== "cash" || ctx.hasInternalAdditional || hasTradeIn(ctx))) return false;
  }

  if (rules.always_required === true) return true;
  if (hasExplicitCond) return true;

  if (processCode === "financiamiento_interno") return hasInternalFinancing(ctx);
  if (processCode === "financiamiento_bancario") return hasBankFinancing(ctx);
  if (processCode === "recepcion_vehiculo_pago") return hasTradeIn(ctx);
  if (processCode === "registro_depositos") return Boolean(ctx.hasDeposits);
  return false;
}

export interface PersistedDbTemplateRule {
  code: string;
  name: string;
  scope: string;
  status: string;
  family?: string | null;
  process_code?: string | null;
  fulfillment_mode?: string | null;
  rules?: Record<string, unknown> | null;
}

function selectEffectiveDbTemplate(
  dealerTpl: PersistedDbTemplateRule | undefined,
  globalTpl: PersistedDbTemplateRule | undefined
): PersistedDbTemplateRule | undefined {
  const dealerDisabled = (dealerTpl?.rules as Record<string, unknown> | undefined)?.disabled === true;
  if (dealerTpl && (dealerTpl.status === "active" || dealerDisabled)) {
    return dealerTpl;
  }
  const globalDisabled = (globalTpl?.rules as Record<string, unknown> | undefined)?.disabled === true;
  if (globalTpl && (globalTpl.status === "active" || globalDisabled)) {
    return globalTpl;
  }
  return dealerTpl ?? globalTpl;
}

export function mergeCatalogRulesWithDatabase(
  dbTemplates: PersistedDbTemplateRule[]
): GlobalDocumentDefinition[] {
  const byCode = new Map<string, { dealer?: PersistedDbTemplateRule; global?: PersistedDbTemplateRule }>();
  for (const tpl of dbTemplates) {
    const entry = byCode.get(tpl.code) ?? {};
    if (tpl.scope === "dealer") {
      entry.dealer = tpl;
    } else {
      entry.global = tpl;
    }
    byCode.set(tpl.code, entry);
  }

  const effectiveByCode = new Map<string, PersistedDbTemplateRule>();
  for (const [code, pair] of byCode.entries()) {
    const selected = selectEffectiveDbTemplate(pair.dealer, pair.global);
    if (selected) effectiveByCode.set(code, selected);
  }

  const knownCodes = new Set(GLOBAL_DOCUMENT_CATALOG.map((d) => d.code));

  const mergedStatic = GLOBAL_DOCUMENT_CATALOG.filter((doc) => {
    const db = effectiveByCode.get(doc.code);
    if (!db) return true;
    const rules = (db.rules ?? {}) as Record<string, unknown>;
    if (rules.disabled === true) return false;
    if (db.status === "retired" && doc.fulfillmentMode !== "pending_content") {
      return false;
    }
    return true;
  }).map((doc) => {
    const db = effectiveByCode.get(doc.code);
    if (!db) return doc;
    const rules = (db.rules ?? {}) as Record<string, unknown>;
    const stage = typeof rules.stage === "string" && VALID_STAGES.has(rules.stage as DocumentStage)
      ? (rules.stage as DocumentStage)
      : doc.stage;
    const fulfillmentMode = db.fulfillment_mode && VALID_FULFILLMENT_MODES.has(db.fulfillment_mode as FulfillmentMode)
      ? (db.fulfillment_mode as FulfillmentMode)
      : doc.fulfillmentMode;
    const processCode = db.process_code && VALID_PROCESSES.has(db.process_code as OperationalProcess)
      ? (db.process_code as OperationalProcess)
      : doc.processCode;
    const requiresSignature =
      typeof rules.requires_signature === "boolean" ? rules.requires_signature : doc.requiresSignature;
    const requiresGeneration =
      typeof rules.requires_generation === "boolean" ? rules.requires_generation : doc.requiresGeneration;
    const requiresExternalEvidence =
      typeof rules.requires_external_evidence === "boolean"
        ? rules.requires_external_evidence
        : fulfillmentMode === "external_evidence";
    const requiredSigners = Array.isArray(rules.required_signers)
      ? rules.required_signers.map(String)
      : doc.requiredSigners;

    return {
      ...doc,
      name: db.name || doc.name,
      stage,
      processCode,
      fulfillmentMode,
      requiresSignature,
      requiresGeneration,
      requiresExternalEvidence,
      requiredSigners,
      rules: rules as DocumentRulesJson,
      applies: hasDeclarativeApplicabilityRules(rules)
        ? (ctx: SaleOperationContext) => evaluateDocumentRule(rules, processCode, ctx)
        : doc.applies
    };
  });

  const dynamicFromDb: GlobalDocumentDefinition[] = [];
  for (const [code, db] of effectiveByCode.entries()) {
    if (knownCodes.has(code) || code === "contrato_venta_blanco") continue;
    if (db.status !== "active") continue;
    const rules = (db.rules ?? {}) as Record<string, unknown>;
    if (rules.disabled === true) continue;

    const stage = typeof rules.stage === "string" && VALID_STAGES.has(rules.stage as DocumentStage)
      ? (rules.stage as DocumentStage)
      : null;
    const processCode = db.process_code && VALID_PROCESSES.has(db.process_code as OperationalProcess)
      ? (db.process_code as OperationalProcess)
      : null;
    const fulfillmentMode = db.fulfillment_mode && VALID_FULFILLMENT_MODES.has(db.fulfillment_mode as FulfillmentMode)
      ? (db.fulfillment_mode as FulfillmentMode)
      : null;
    const family = db.family && VALID_FAMILIES.has(db.family as TemplateFamily)
      ? (db.family as TemplateFamily)
      : "formularios";

    if (!stage || !processCode || !fulfillmentMode) continue;

    const requiresGeneration =
      typeof rules.requires_generation === "boolean"
        ? rules.requires_generation
        : fulfillmentMode === "generable";
    const requiresSignature =
      typeof rules.requires_signature === "boolean"
        ? rules.requires_signature
        : fulfillmentMode !== "external_evidence";
    const requiresExternalEvidence =
      typeof rules.requires_external_evidence === "boolean"
        ? rules.requires_external_evidence
        : fulfillmentMode === "external_evidence";

    dynamicFromDb.push({
      code,
      name: db.name || code,
      family,
      parentCode: null,
      variantCode: null,
      processCode,
      stage,
      fulfillmentMode,
      requiresGeneration,
      requiresSignature,
      requiresExternalEvidence,
      requiredSigners: Array.isArray(rules.required_signers) ? rules.required_signers.map(String) : ["Comprador"],
      defaultModality: "general",
      fileName: null,
      rules: rules as DocumentRulesJson,
      applies: (ctx: SaleOperationContext) => evaluateDocumentRule(rules, processCode, ctx)
    });
  }

  return [...mergedStatic, ...dynamicFromDb];
}

export function resolveOperationContextFromPersistedOrder(input: {
  saleType: string;
  financedAmount: number;
  dealerFinancedAmount: number;
  financingInstitution?: string | null;
  vehicleSource?: string | null;
  hasTradeIn: boolean;
  tradeInSettlementMode?: string | null;
  tradeInHasPendingLoan?: boolean;
  hasActiveDeposits: boolean;
  persistedContext?: Record<string, unknown> | null;
}): SaleOperationContext {
  const persisted = input.persistedContext ?? {};
  const bankPortion = Math.max(0, Number(input.financedAmount) - Number(input.dealerFinancedAmount));
  const isInternalText = String(input.financingInstitution ?? "").toLowerCase().includes("financiamiento propio");
  const paymentMode: PaymentMode =
    input.saleType === "cash"
      ? "cash"
      : isInternalText || (Number(input.dealerFinancedAmount) > 0 && bankPortion <= 0)
        ? "internal_financing"
        : "bank";

  const tradeInMode: TradeInMode = !input.hasTradeIn
    ? "none"
    : input.tradeInSettlementMode === "consignment_for_initial"
      ? "consignment_for_initial"
      : "agreed_value";

  return {
    process: persisted.process === "recovery" ? "recovery" : "sale",
    vehicleSource: input.vehicleSource ?? "purchase",
    paymentMode,
    hasInternalAdditional: Number(input.dealerFinancedAmount) > 0 && bankPortion > 0,
    tradeInMode,
    hasTradeInLoanPayoff: Boolean(input.tradeInHasPendingLoan),
    hasDiscount: Boolean(persisted.has_discount),
    hasDeposits: input.hasActiveDeposits,
    hasBankCheckOrCommission:
      typeof persisted.has_bank_check_or_commission === "boolean"
        ? persisted.has_bank_check_or_commission
        : paymentMode === "bank",
    hasPendingRegistration:
      typeof persisted.has_pending_registration === "boolean"
        ? persisted.has_pending_registration
        : input.vehicleSource === "import",
    creditApproved: Boolean(persisted.credit_approved)
  };
}
