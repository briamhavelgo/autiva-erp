/**
 * Origen de un movimiento de banco o caja: de qué documento salió (un pago, un cobro, un anticipo,
 * un vale de caja chica…) o si lo registró una persona a mano.
 *
 * Los enlaces viven en la vista `transaction_origins`; aquí solo se traducen a texto y a rutas.
 * Un movimiento puede tener más de un origen (la solicitud de pago y el pago que produjo): el
 * principal es el documento más específico, el que el usuario abriría para entender el movimiento.
 */

export interface MovementOriginRow {
  transaction_id: string;
  origin_kind: string;
  origin_id: string;
  payable_id: string | null;
  receivable_id: string | null;
  sale_order_id: string | null;
  vehicle_id: string | null;
}

export const MOVEMENT_ORIGIN_LABELS: Record<string, string> = {
  petty_cash_disbursement: "Vale de caja chica",
  petty_cash_return: "Devolución de vale de caja chica",
  petty_cash_replenishment: "Reposición de caja chica",
  consignment_payment: "Pago de consignación",
  consignment_payment_reversal: "Reverso de pago de consignación",
  commission_payment: "Pago de comisión",
  vehicle_cost: "Costo de vehículo",
  supplier_payment_batch: "Pago en lote a proveedor",
  supplier_advance: "Anticipo a proveedor",
  supplier_payment: "Pago de cuenta por pagar",
  receivable_payment: "Cobro de cuenta por cobrar",
  payment: "Cobro o pago",
  payment_request: "Solicitud de pago"
};

/** Nombre del origen. Un pago sin CxP ni CxC que cuelga de una venta es el cobro de esa venta. */
export function movementOriginTitle(row: MovementOriginRow): string {
  if (row.origin_kind === "payment" && row.sale_order_id) return "Cobro de venta";
  return MOVEMENT_ORIGIN_LABELS[row.origin_kind] ?? "Documento";
}

/** De más específico a menos: el primero que exista es el origen principal. */
const ORIGIN_PRIORITY = Object.keys(MOVEMENT_ORIGIN_LABELS);

/** Tipo de asiento que genera cada origen; su id de origen es el del documento. */
const JOURNAL_SOURCE_BY_ORIGIN: Record<string, string> = {
  petty_cash_disbursement: "petty_cash_disbursement",
  petty_cash_replenishment: "petty_cash_replenishment",
  consignment_payment: "consignment_settlement_payment",
  consignment_payment_reversal: "consignment_settlement_payment",
  commission_payment: "commission_paid",
  vehicle_cost: "vehicle_cost_component",
  supplier_advance: "supplier_advance",
  supplier_payment: "payment_supplier",
  receivable_payment: "payment_collection",
  payment: "payment_collection"
};

const MANUAL_ORIGIN_TYPES = new Set(["legacy", "manual", "audit_adjustment"]);

export function isManualMovement(originType: string): boolean {
  return MANUAL_ORIGIN_TYPES.has(originType);
}

function priority(kind: string): number {
  const index = ORIGIN_PRIORITY.indexOf(kind);
  return index === -1 ? ORIGIN_PRIORITY.length : index;
}

/** Orígenes de un movimiento, del principal al secundario. Descarta los tipos que la app no conoce. */
export function sortMovementOrigins(rows: MovementOriginRow[]): MovementOriginRow[] {
  return rows
    .filter((row) => Object.hasOwn(MOVEMENT_ORIGIN_LABELS, row.origin_kind))
    .sort((a, b) => priority(a.origin_kind) - priority(b.origin_kind) || a.origin_id.localeCompare(b.origin_id));
}

/** Ruta del documento de origen, o `null` cuando ese documento no tiene pantalla propia. */
export function movementOriginHref(row: MovementOriginRow): string | null {
  switch (row.origin_kind) {
    case "supplier_payment":
      return row.payable_id ? `/finance/payables/${row.payable_id}` : null;
    case "receivable_payment":
      return row.receivable_id ? `/finance/receivables/${row.receivable_id}` : null;
    case "payment":
    case "commission_payment":
      return row.sale_order_id ? `/sales/${row.sale_order_id}` : null;
    case "vehicle_cost":
      return row.vehicle_id ? `/inventory/${row.vehicle_id}` : null;
    case "petty_cash_disbursement":
    case "petty_cash_return":
    case "petty_cash_replenishment":
      return "/accounting/petty-cash";
    case "consignment_payment":
    case "consignment_payment_reversal":
      return "/purchases";
    case "payment_request":
      return "/finance/payment-requests";
    default:
      return null;
  }
}

export interface MovementOriginSummary {
  label: string;
  href: string | null;
  /** `true` cuando lo registró una persona: es el único caso en que el tipo (ingreso o egreso) lo eligió alguien. */
  manual: boolean;
}

/** Resumen de una línea para la lista de Movimientos. */
export function summarizeMovementOrigin(movement: {
  originType: string;
  transferGroupId: string | null;
  saleOrderId: string | null;
  category: string | null;
  origins: MovementOriginRow[];
}): MovementOriginSummary {
  const [primary] = sortMovementOrigins(movement.origins);
  if (primary) {
    return { label: movementOriginTitle(primary), href: movementOriginHref(primary), manual: false };
  }
  if (movement.originType === "transfer_leg" || movement.transferGroupId) {
    return { label: "Transferencia interna", href: null, manual: false };
  }
  if (movement.saleOrderId) {
    return { label: "Venta", href: `/sales/${movement.saleOrderId}`, manual: false };
  }
  if (movement.originType === "audit_adjustment") return { label: "Ajuste de auditoría", href: null, manual: true };
  if (isManualMovement(movement.originType)) return { label: "Registro manual", href: null, manual: true };
  const category = movement.category?.trim();
  return { label: category ? `Automático · ${category}` : "Automático", href: null, manual: false };
}

export interface JournalSource {
  sourceType: string;
  sourceId: string;
}

/**
 * Dónde buscar el asiento de un movimiento. Uno manual lleva el suyo; uno automático no tiene
 * asiento propio: lo genera su documento de origen.
 */
export function journalSourcesForMovement(movement: {
  id: string;
  originType: string;
  transferGroupId: string | null;
  origins: MovementOriginRow[];
}): JournalSource[] {
  if (movement.transferGroupId) return [{ sourceType: "transaction_transfer", sourceId: movement.transferGroupId }];
  const sources: JournalSource[] = [];
  const seen = new Set<string>();
  for (const origin of sortMovementOrigins(movement.origins)) {
    const sourceType = JOURNAL_SOURCE_BY_ORIGIN[origin.origin_kind];
    if (!sourceType) continue;
    const key = `${sourceType}:${origin.origin_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    sources.push({ sourceType, sourceId: origin.origin_id });
  }
  if (sources.length === 0 && isManualMovement(movement.originType)) {
    sources.push({ sourceType: "manual_transaction", sourceId: movement.id });
  }
  return sources;
}

export interface MovementOriginContext {
  payables?: Map<string, { description: string | null; supplier: string | null; documentId: string | null; ncf: string | null }>;
  saleOrders?: Map<string, string>;
  paymentRequests?: Map<string, string>;
  vehicles?: Map<string, string>;
}

export interface MovementOriginDetail {
  kind: string;
  title: string;
  description: string | null;
  links: Array<{ href: string; label: string }>;
}

/** Detalle legible de cada origen, con los enlaces a sus documentos, para la ficha del movimiento. */
export function describeMovementOrigins(rows: MovementOriginRow[], context: MovementOriginContext = {}): MovementOriginDetail[] {
  return sortMovementOrigins(rows).map((row) => {
    const links: MovementOriginDetail["links"] = [];
    const parts: string[] = [];
    const payable = row.payable_id ? context.payables?.get(row.payable_id) : undefined;
    if (row.payable_id) {
      if (payable?.supplier) parts.push(payable.supplier);
      if (payable?.description) parts.push(payable.description);
      links.push({ href: `/finance/payables/${row.payable_id}`, label: "Ver cuenta por pagar" });
      if (payable?.documentId) {
        links.push({ href: `/finance/expenses/${payable.documentId}`, label: payable.ncf ? `Ver factura ${payable.ncf}` : "Ver factura" });
      }
    }
    if (row.receivable_id) links.push({ href: `/finance/receivables/${row.receivable_id}`, label: "Ver cuenta por cobrar" });
    if (row.sale_order_id) {
      const orderNo = context.saleOrders?.get(row.sale_order_id);
      if (orderNo) parts.push(`Venta ${orderNo}`);
      links.push({ href: `/sales/${row.sale_order_id}`, label: orderNo ? `Ver venta ${orderNo}` : "Ver venta" });
    }
    if (row.vehicle_id) {
      const vehicle = context.vehicles?.get(row.vehicle_id);
      if (vehicle) parts.push(vehicle);
      links.push({ href: `/inventory/${row.vehicle_id}`, label: "Ver vehículo" });
    }
    if (row.origin_kind === "payment_request") {
      const requestNo = context.paymentRequests?.get(row.origin_id);
      if (requestNo) parts.push(requestNo);
    }
    const fallback = movementOriginHref(row);
    if (fallback && !links.some((link) => link.href === fallback)) {
      links.push({ href: fallback, label: FALLBACK_LINK_LABELS[row.origin_kind] ?? "Ver documento" });
    }
    return {
      kind: row.origin_kind,
      title: movementOriginTitle(row),
      description: parts.length ? parts.join(" · ") : null,
      links
    };
  });
}

const FALLBACK_LINK_LABELS: Record<string, string> = {
  petty_cash_disbursement: "Ver caja chica",
  petty_cash_return: "Ver caja chica",
  petty_cash_replenishment: "Ver caja chica",
  consignment_payment: "Ver consignaciones",
  consignment_payment_reversal: "Ver consignaciones",
  payment_request: "Ver solicitudes de pago"
};
