import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Offline: no modifica plantillas existentes, datos de tenants ni estados de aprobación.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const output = path.join(root, 'docs/plantillas-ventas');
const previousCatalog = JSON.parse(await fs.readFile(path.join(output, 'catalogo.json'), 'utf8'));
const generatedCodes = ['cierre_operacion', 'venta_firmada_vehiculo_recibido', 'conduce_vehiculo_recibido', 'carta_aprobacion_prestamo'];
const updatedDraftCodes = new Set(['contrato_venta_vehiculo', 'declaracion_responsabilidad_recepcion', 'cuadre_operacion']);
const models = previousCatalog.templates.filter(model =>
  model.source?.startsWith('docs/plantillas-limpias/') && !generatedCodes.includes(model.code));
if (models.length === 0) throw new Error('El catálogo no contiene modelos fuente de plantillas limpias.');
const retainedTemplates = previousCatalog.templates.filter(model =>
  !model.source?.startsWith('docs/plantillas-limpias/') && !generatedCodes.includes(model.code));
await fs.mkdir(output, { recursive: true });
const catalog = [];
const pendingVariablesByCode = {
  contrato_venta_vehiculo: [
    'seller_nationality', 'seller_civil_status', 'vehicle_registration_no', 'vehicle_registration_date', 'registration_recipient_name',
    'registration_recipient_document', 'city', 'attorney_name', 'notary_name',
    'notary_jurisdiction', 'notary_license'
  ],
  declaracion_responsabilidad_recepcion: ['city', 'notary_name', 'notary_jurisdiction', 'notary_license'],
  venta_firmada_vehiculo_recibido: [
    'city', 'attorney_name', 'notary_name', 'notary_jurisdiction', 'notary_license',
    'registration_recipient_name', 'registration_recipient_document',
    'trade_in_vehicle_registration_no', 'trade_in_vehicle_registration_date'
  ]
};
function variables(content) {
  return [...new Set([...content.matchAll(/\{\{\s*([a-z0-9_]+)\s*\}\}/g)].map(m => m[1]))].sort();
}
async function save(code, name, content, metadata, writeFile = true) {
  const file = `${code}.md`;
  if (writeFile) await fs.writeFile(path.join(output, file), content.trim() + '\n', 'utf8');
  const existing = previousCatalog.templates.find(model => model.code === code);
  const pendingVariables = pendingVariablesByCode[code];
  if (pendingVariables) metadata = { ...metadata, pending_variables: [...pendingVariables].sort() };
  catalog.push(existing
    ? { ...existing, ...metadata, code, name, file, status: 'draft', variables: variables(content) }
    : { code, name, file, status: 'draft', ...metadata, variables: variables(content) });
}
for (const model of models) {
  const { code, name, source, ...metadata } = model;
  delete metadata.file;
  delete metadata.status;
  delete metadata.variables;
  let body;
  if (updatedDraftCodes.has(code)) {
    const raw = await fs.readFile(path.join(root, source), 'utf8');
    // El editor recibe el cuerpo, sin mostrar metadatos YAML en el documento firmado.
    body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  } else {
    body = await fs.readFile(path.join(output, `${code}.md`), 'utf8');
  }
  if (code === 'contrato_venta_vehiculo') {
    body = body.replace('**{{total_amount_words}} ({{sale_currency}} {{total_amount}})**', '**{{sale_currency}} {{total_amount}}**')
      .replace('- Monto financiado: {{sale_currency}} {{financed_amount}}',
        `- Monto financiado: {{sale_currency}} {{financed_amount}}

Para ventas de contado, el monto financiado debe ser cero. Si la operación contempla financiamiento externo, registrar las condiciones configuradas por el dealer: financiera **{{external_financier_name}}**, tasa **{{external_financing_rate}}**, moneda **{{external_financing_currency}}**, monto **{{external_financing_amount}}** y base de GPS/seguro **{{external_financing_gps_insurance_basis}}**. Completar o marcar como no aplicable según el expediente antes de emitir.`);
  } else if (code === 'declaracion_responsabilidad_recepcion') {
    body = body.replace('- **PLACA:** {{vehicle_plate}}',
      '- **PLACA:** {{vehicle_plate}}\n- **KILOMETRAJE:** {{vehicle_mileage}}');
  } else if (code === 'cuadre_operacion') {
    body = body.replace('| Financiamiento banco ({{lender_name}}) | {{sale_currency}} | {{bank_financed_amount}} |',
      '| Financiamiento ({{lender_name}}) | {{sale_currency}} | {{financed_amount}} |')
      .replace('| Valor vehículo recibido en permuta | {{sale_currency}} | {{trade_in_amount}} |',
        '| Tasa y plazo registrados | — | {{interest_rate}} / {{term_months}} meses |')
      .replace('**Notas de cargos incluidos / informativos (no se suman dos veces):** {{non_chargeable_fees_note}}',
        `**Resumen del cuadre:** {{settlement_summary}}

**Pagos verificados:** {{verified_payments_summary}}

**Desembolsos pendientes:** {{pending_disbursements_summary}}

**Vehículo recibido en parte de pago:** {{trade_in_settlement_summary}}`)
      .replace('- Revisado por: _______________________ ({{reviewed_by}})',
        '- Revisado por: _______________________')
      .replace('- Autorizado por: _______________________ ({{authorized_by}})',
        '- Autorizado por: _______________________');
  }
  await save(code, name, body, { ...metadata, source,
    condition: code === 'reconocimiento_descuento' ? 'hasDiscount' :
      code === 'compromiso_anular_pagare' ? 'pendingOriginalRegistrationAndPromissoryNote' : 'accordingToSaleRequirements',
    provenance: 'Modelo parametrizado existente; conservar revisión de su contenido antes de aprobación.' },
    updatedDraftCodes.has(code));
}
await save('cierre_operacion', 'Cierre de operación', `# CIERRE DE OPERACIÓN

**Dealer:** {{dealer_legal_name}} — **RNC:** {{dealer_rnc}}
**Orden:** {{order_no}} — **Fecha:** {{issue_date}}
**Cliente:** {{customer_name}} — **Documento:** {{customer_document}}
**Vehículo:** {{vehicle_make}} {{vehicle_model}} {{vehicle_year}} — **Chasis:** {{vehicle_vin}}

Precio del vehículo: {{sale_currency}} {{sale_price}}
Cargos autorizados: {{sale_currency}} {{authorized_additional_fees_total}}
Total de la operación: {{sale_currency}} {{total_amount}}
Resumen del cuadre validado: {{settlement_summary}}
Pagos y depósitos verificados: {{verified_payments_summary}}
Desembolsos pendientes: {{pending_disbursements_summary}}
Vehículo recibido y aplicación acordada: {{trade_in_settlement_summary}}
Condiciones del cierre: {{closing_conditions}}

Preparado por: {{prepared_by}}
Revisado por: ____________________
Autorizado por: ____________________
`, { source: 'NUEVO CIERRE.xlsx (familia documental)', document_type: 'cuadre_cierre', required_phase: 'before_delivery', modality: 'all', condition: 'closing', provenance: 'Nuevo resumen operativo; no reproduce las fórmulas del Excel. Importes provenientes del cuadre validado.' });
const originalContract = await fs.readFile(path.join(output, 'contrato_venta_vehiculo.md'), 'utf8');
const tradeContract = originalContract.replace(/\{\{vehicle_([a-z0-9_]+)\}\}/g, '{{trade_in_vehicle_$1}}')
  .replace(/\{\{seller_([a-z0-9_]+)\}\}/g, '{{trade_in_owner_$1}}')
  .replace(/\{\{buyer_([a-z0-9_]+)\}\}/g, '{{trade_in_buyer_$1}}')
  .replace(/\{\{sale_currency\}\}/g, '{{trade_in_currency}}')
  .replace(/\{\{initial_payment\}\}/g, '{{trade_in_initial_payment}}')
  .replace(/\{\{financed_amount\}\}/g, '{{trade_in_financed_amount}}')
  .replace(/\{\{authorized_additional_fees_total\}\}/g, '{{trade_in_authorized_fees}}')
  .replace(/\{\{(?:sale_price|total_amount)\}\}/g, '{{trade_in_agreed_value}}')
  .replace(/\{\{total_amount_words\}\}/g, '{{trade_in_agreed_value_words}}');
await save('venta_firmada_vehiculo_recibido', 'Contrato del vehículo recibido', tradeContract,
  { source: 'docs/plantillas-limpias/contrato_venta_vehiculo.md', document_type: 'contrato', required_phase: 'before_confirm', modality: 'bank_trade_in', condition: 'hasTradeIn', provenance: 'Variante del contrato existente. Vendedor = propietario del vehículo recibido; comprador = adquiriente real. Completar forma de pago y cargos propios de esta operación.' }, false);
await save('conduce_vehiculo_recibido', 'Conduce de recepción del vehículo recibido', `# CONDUCE DE RECEPCIÓN DE VEHÍCULO

**{{dealer_legal_name}}** — RNC: {{dealer_rnc}}
Fecha: {{issue_date}} — Orden relacionada: {{order_no}}
Propietario: {{trade_in_owner_name}} — Documento: {{trade_in_owner_document}}
Motivo de recepción: {{vehicle_receipt_reason}}
Marca: {{trade_in_vehicle_make}} — Modelo: {{trade_in_vehicle_model}}
Año: {{trade_in_vehicle_year}} — Color: {{trade_in_vehicle_color}}
Chasis: {{trade_in_vehicle_vin}} — Placa: {{trade_in_vehicle_plate}}
Kilometraje: {{trade_in_vehicle_mileage}}
Estado e inspección: {{receipt_inspection_summary}}
Accesorios, llaves y documentos recibidos: {{received_items_summary}}
Documentos pendientes: {{pending_registration_documents}}
Observaciones: {{receipt_observations}}

Entrega: {{trade_in_owner_name}}
Recibe por el dealer: {{received_by}}
`, { source: 'CONDUCE (5)(3).docx (familia documental)', document_type: 'recepcion_entrega', required_phase: 'before_confirm', modality: 'bank_trade_in', condition: 'hasTradeIn', provenance: 'Formato operativo de recepción; distingue los datos del vehículo recibido de los del vendido.' }, false);
await save('carta_aprobacion_prestamo', 'Carta de aprobación de préstamo', `# CARTA DE APROBACIÓN DE PRÉSTAMO

{{city}}, {{issue_date}}
Señores: {{dealer_legal_name}}

Por medio de la presente, {{creditor_legal_name}}, RNC {{creditor_rnc}}, hace constar que {{customer_name}}, documento {{customer_document}}, tiene un préstamo aprobado por {{loan_currency}} {{approved_loan_amount}} para la adquisición del vehículo {{vehicle_make}} {{vehicle_model}}, año {{vehicle_year}}, color {{vehicle_color}}, chasis {{vehicle_vin}}, placa {{vehicle_plate}}.

Referencia de aprobación: {{loan_approval_reference}}
Condiciones para entrega y desembolso: {{loan_approval_conditions}}
Plazo acordado para entrega de matrícula original: {{registration_delivery_deadline}}

Atentamente,
{{creditor_authorized_signer}}
{{creditor_signer_position}}
`, { source: 'CARTA APROVACION PRESTAMO.docx', document_type: 'autorizacion', required_phase: 'before_delivery', modality: 'financing', condition: 'issuedByAuthorizedCreditor', provenance: 'Borrador para emisión por el acreedor. La aprobación recibida de un tercero se adjunta como evidencia.' }, false);
catalog.push(...retainedTemplates);
await fs.writeFile(path.join(output, 'catalogo.json'), JSON.stringify({ version: 2, templates: catalog,
  missingSourceDocuments: ['conozca_cliente', 'solicitud_credito'],
  attachmentsOnly: ['placa_provisional', 'autorizacion_pago_dgii', 'comprobante_pago', 'aprobacion_bancaria_recibida'],
  deferred: ['autorizacion_incautar_vehiculo', 'autorizacion_venta_por_entrega_voluntaria'],
  note: 'Selección para ventas. Recuperación requiere flujo separado. Todos los archivos del paquete se crean como borradores; no representan aprobación legal ni registros en la base de datos.'
}, null, 2) + '\n');
console.log(`Generadas ${catalog.length} plantillas y catálogo en ${output}`);
