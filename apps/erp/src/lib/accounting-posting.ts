/**
 * Reglas puras de posting por rol de cuenta. No conoce códigos de cuenta, tasas
 * de impuesto, moneda base ni período: los importes ya calculados llegan como
 * parámetros. La contabilización real sigue pendiente de las decisiones C-01–C-14.
 */

export type AccountRole =
  | "inventory"
  | "accounts_payable"
  | "cash"
  | "bank"
  | "accounts_receivable"
  | "sales_revenue"
  | "tax_payable"
  | "tax_receivable"
  | "fees_payable"
  | "cost_of_sales"
  | "consignment_payable"
  | "commission_income"
  | "commission_expense"
  | "commission_payable"
  | "withholding_payable"
  | "interest_income"
  | "supplier_advance";

export type SettlementRole = Extract<AccountRole, "cash" | "bank">;

export type PostingCurrency = "DOP" | "USD";

export type PostingRole =
  | "invoice"
  | "cost"
  | "purchase"
  | "payment"
  | "collection"
  | "consignment"
  | "commission"
  | "interest"
  | "transfer"
  | "credit_note"
  | "reversal"
  | "adjustment";

export type PostingSide = "debit" | "credit";

export interface PostingLine {
  role: AccountRole;
  debit: string;
  credit: string;
  currency: PostingCurrency;
  // shortcut: baseAmount repite el importe; sin conversión FX hasta aprobar C-04.
  baseAmount: string;
}

export type PostingAmounts = Partial<Record<AccountRole, string>>;

export type StandardPostingEventType =
  | "sale_credit"
  | "sale_cash"
  | "cost_of_sale"
  | "purchase_credit"
  | "supplier_payment_withholding"
  | "customer_collection"
  | "consignment_sale"
  | "consignment_settlement_payment"
  | "commission_accrued"
  | "commission_paid"
  | "interest_income"
  | "transfer"
  | "credit_note"
  | "supplier_advance"
  | "supplier_advance_application"
  | "supplier_credit_note"
  | "vehicle_cost_capitalized"
  | "vehicle_cost_expensed"
  | "trade_in_received";

interface PostingEventBase {
  currency: PostingCurrency;
  settlement?: SettlementRole;
}

export type PostingEvent =
  | (PostingEventBase & { type: StandardPostingEventType })
  | (PostingEventBase & { type: "reversal"; originalType: StandardPostingEventType })
  | { type: "adjustment"; currency: PostingCurrency; debitRole: AccountRole; creditRole: AccountRole };

export interface PostingKeyInput {
  dealerId: string;
  sourceType: string;
  sourceId: string;
  role: PostingRole;
}

type RuleRole = AccountRole | "settlement";

interface RuleLine {
  role: RuleRole;
  side: PostingSide;
  optional?: boolean;
}

const ACCOUNT_ROLES = new Set<AccountRole>([
  "inventory",
  "accounts_payable",
  "cash",
  "bank",
  "accounts_receivable",
  "sales_revenue",
  "tax_payable",
  "tax_receivable",
  "fees_payable",
  "cost_of_sales",
  "consignment_payable",
  "commission_income",
  "commission_expense",
  "commission_payable",
  "withholding_payable",
  "interest_income",
  "supplier_advance"
]);

const RULES: Record<StandardPostingEventType, readonly RuleLine[]> = {
  sale_credit: [
    { role: "accounts_receivable", side: "debit" },
    { role: "sales_revenue", side: "credit" },
    { role: "tax_payable", side: "credit", optional: true },
    { role: "fees_payable", side: "credit", optional: true }
  ],
  sale_cash: [
    { role: "settlement", side: "debit" },
    { role: "sales_revenue", side: "credit" },
    { role: "tax_payable", side: "credit", optional: true },
    { role: "fees_payable", side: "credit", optional: true }
  ],
  cost_of_sale: [
    { role: "cost_of_sales", side: "debit" },
    { role: "inventory", side: "credit" }
  ],
  purchase_credit: [
    { role: "inventory", side: "debit" },
    { role: "tax_receivable", side: "debit", optional: true },
    { role: "accounts_payable", side: "credit" }
  ],
  supplier_payment_withholding: [
    { role: "accounts_payable", side: "debit" },
    { role: "settlement", side: "credit" },
    { role: "withholding_payable", side: "credit", optional: true }
  ],
  customer_collection: [
    { role: "settlement", side: "debit" },
    { role: "accounts_receivable", side: "credit" }
  ],
  // Anticipo entregado a un proveedor: sale de banco o caja y queda como saldo a su favor.
  supplier_advance: [
    { role: "supplier_advance", side: "debit" },
    { role: "settlement", side: "credit" }
  ],
  // Se aplica el anticipo a una cuenta por pagar: no mueve dinero.
  supplier_advance_application: [
    { role: "accounts_payable", side: "debit" },
    { role: "supplier_advance", side: "credit" }
  ],
  // Nota de crédito del proveedor: reversa la compra (baja la deuda y el gasto/inventario y el ITBIS).
  supplier_credit_note: [
    { role: "accounts_payable", side: "debit" },
    { role: "inventory", side: "credit" },
    { role: "tax_receivable", side: "credit", optional: true }
  ],
  consignment_sale: [
    { role: "accounts_receivable", side: "debit" },
    { role: "consignment_payable", side: "credit" },
    { role: "commission_income", side: "credit" },
    { role: "tax_payable", side: "credit", optional: true },
    { role: "fees_payable", side: "credit", optional: true }
  ],
  consignment_settlement_payment: [
    { role: "consignment_payable", side: "debit" },
    { role: "settlement", side: "credit" }
  ],
  commission_accrued: [
    { role: "commission_expense", side: "debit" },
    { role: "commission_payable", side: "credit" }
  ],
  commission_paid: [
    { role: "commission_payable", side: "debit" },
    { role: "settlement", side: "credit" }
  ],
  interest_income: [
    { role: "accounts_receivable", side: "debit" },
    { role: "interest_income", side: "credit" }
  ],
  // shortcut: solo caja→banco; una transferencia banco→banco requiere una
  // dimensión de cuenta que este modelo por rol todavía no tiene.
  transfer: [
    { role: "bank", side: "debit" },
    { role: "cash", side: "credit" }
  ],
  credit_note: [
    { role: "sales_revenue", side: "debit" },
    { role: "tax_payable", side: "debit", optional: true },
    { role: "fees_payable", side: "debit", optional: true },
    { role: "accounts_receivable", side: "credit" }
  ],
  vehicle_cost_capitalized: [
    { role: "inventory", side: "debit" },
    { role: "accounts_payable", side: "credit", optional: true },
    { role: "settlement", side: "credit" }
  ],
  vehicle_cost_expensed: [
    { role: "cost_of_sales", side: "debit" },
    { role: "accounts_payable", side: "credit", optional: true },
    { role: "settlement", side: "credit" }
  ],
  trade_in_received: [
    { role: "inventory", side: "debit" },
    { role: "accounts_receivable", side: "credit" }
  ]
};

/**
 * Roles de cuenta que usa un tipo de evento en sus reglas (en orden de aparición, sin repetir). El rol de
 * liquidación depende de cómo se cobra o paga, así que se ofrecen los dos: caja y banco. Un tipo desconocido
 * no tiene roles.
 */
export function rolesForEventType(eventType: string): AccountRole[] {
  if (!Object.prototype.hasOwnProperty.call(RULES, eventType)) return [];
  const rules = RULES[eventType as StandardPostingEventType];
  const roles: AccountRole[] = [];
  for (const rule of rules) {
    for (const role of rule.role === "settlement" ? (["cash", "bank"] as const) : [rule.role]) {
      if (!roles.includes(role)) roles.push(role);
    }
  }
  return roles;
}

/** Normaliza a centavos (mitad hacia arriba); no aprueba la política de redondeo C-04. */
function parseAmount(value: string, label: string): bigint {
  if (typeof value !== "string") throw new Error(`Importe inválido en ${label}`);

  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) throw new Error(`Importe inválido en ${label}: ${String(value)}`);

  const fraction = match[2] ?? "";
  let cents = BigInt(match[1]!) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));
  if (fraction.length > 2 && fraction.charAt(2) >= "5") cents++;
  return cents;
}

function formatCents(cents: bigint): string {
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
}

function ruleRoles(event: PostingEvent): readonly RuleLine[] {
  if (event.type === "adjustment") {
    return [
      { role: event.debitRole, side: "debit" },
      { role: event.creditRole, side: "credit" }
    ];
  }

  if (event.type === "reversal") {
    const original = RULES[event.originalType];
    if (!original) throw new Error(`Evento original desconocido: ${event.originalType}`);
    return original.map((rule) => ({
      ...rule,
      side: rule.side === "debit" ? "credit" : "debit"
    }));
  }

  const rules = RULES[event.type];
  if (!rules) throw new Error(`Evento contable desconocido: ${event.type}`);
  return rules;
}

function resolveRole(role: RuleRole, event: PostingEvent): AccountRole {
  if (role !== "settlement") return role;
  if (event.type === "adjustment" || !event.settlement) {
    throw new Error(`El evento ${event.type} requiere settlement "cash" o "bank"`);
  }
  return event.settlement;
}

/** Clave idempotente por grupo de asiento: dealer, origen y rol. */
export function postingKey(input: PostingKeyInput): string {
  return [input.dealerId, input.sourceType, input.sourceId, input.role]
    .map((part) => {
      if (typeof part !== "string" || part.trim() === "") {
        throw new Error("Los componentes de la clave no pueden estar vacíos");
      }
      if (part.includes(":")) {
        throw new Error("Los componentes de la clave no pueden contener ':'");
      }
      return part;
    })
    .join(":");
}

export function buildPosting(event: PostingEvent, amounts: PostingAmounts): PostingLine[] {
  const lines: PostingLine[] = [];

  for (const rule of ruleRoles(event)) {
    const role = resolveRole(rule.role, event);
    const value = amounts[role];

    if (value === undefined) {
      if (rule.optional) continue;
      throw new Error(`Falta el importe del rol ${role}`);
    }

    const cents = parseAmount(value, role);
    if (cents <= 0n) throw new Error(`El importe de ${role} debe ser mayor que cero`);

    lines.push({
      role,
      debit: rule.side === "debit" ? formatCents(cents) : "0.00",
      credit: rule.side === "credit" ? formatCents(cents) : "0.00",
      currency: event.currency,
      baseAmount: formatCents(cents)
    });
  }

  validatePosting(lines);
  return lines;
}

/** Valida balance y forma de las líneas; cada rol debe aparecer una sola vez. */
export function validatePosting(lines: readonly PostingLine[]): void {
  if (lines.length === 0) throw new Error("El asiento no tiene líneas");

  const seen = new Set<AccountRole>();
  let debitTotal = 0n;
  let creditTotal = 0n;
  let baseDebitTotal = 0n;
  let baseCreditTotal = 0n;

  for (const line of lines) {
    if (!ACCOUNT_ROLES.has(line.role)) throw new Error(`Rol de cuenta inválido: ${line.role}`);
    if (seen.has(line.role)) throw new Error(`Rol duplicado en el asiento: ${line.role}`);
    seen.add(line.role);

    const debit = parseAmount(line.debit, `${line.role}.debit`);
    const credit = parseAmount(line.credit, `${line.role}.credit`);
    const base = parseAmount(line.baseAmount, `${line.role}.baseAmount`);

    if ((debit > 0n) === (credit > 0n)) {
      throw new Error(`La línea ${line.role} debe tener débito o crédito, no ambos ni ninguno`);
    }
    if (base <= 0n) throw new Error(`El importe base de ${line.role} debe ser mayor que cero`);

    debitTotal += debit;
    creditTotal += credit;
    if (debit > 0n) baseDebitTotal += base;
    else baseCreditTotal += base;
  }

  if (debitTotal !== creditTotal) throw new Error("El asiento está desbalanceado");
  if (baseDebitTotal !== baseCreditTotal) throw new Error("El asiento está desbalanceado en moneda base");
}
