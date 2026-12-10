export const ACCOUNTING_CATALOG_HEADERS = [
  "Identificador",
  "Nombre",
  "Grupo",
  "Nivel",
  "Tipo",
  "Categoría",
  "Cuenta Padre"
] as const;

export const ACCOUNTING_CATALOG_GROUPS = [
  "asset",
  "liability",
  "equity",
  "income",
  "cost",
  "expense",
  "order"
] as const;

export const ACCOUNTING_CATALOG_CASH_FLOWS = [
  "cash",
  "operating",
  "investing",
  "financing",
  "none"
] as const;

export type AccountingCatalogGroup = (typeof ACCOUNTING_CATALOG_GROUPS)[number];
export type AccountingCatalogCategory = "control" | "auxiliar";
export type AccountingCatalogCashFlow = (typeof ACCOUNTING_CATALOG_CASH_FLOWS)[number];

export interface AccountingCatalogRow {
  identifier: string;
  name: string;
  group_key: AccountingCatalogGroup;
  level: number;
  category: AccountingCatalogCategory;
  is_postable: boolean;
  parent_identifier: string | null;
  is_current?: boolean | null;
  cash_flow_category?: AccountingCatalogCashFlow;
}

export interface AccountingCatalogIssue {
  line: number;
  message: string;
}

export interface AccountingCatalogParseResult {
  rows: AccountingCatalogRow[];
  errors: AccountingCatalogIssue[];
}

export interface KnownAccountingAccount {
  code: string;
  level: number;
  group_key?: string | null;
}

const GROUP_DISPLAY: Record<string, string> = {
  asset: "Activo",
  liability: "Pasivo",
  equity: "Patrimonio",
  income: "Ingreso",
  cost: "Costo",
  expense: "Gasto",
  order: "Cuenta de orden"
};

const HEADER_KEYS = ["identificador", "nombre", "grupo", "nivel", "tipo", "categoria", "cuenta padre"] as const;
const HEADER_LABELS: Record<(typeof HEADER_KEYS)[number], string> = {
  identificador: "Identificador",
  nombre: "Nombre",
  grupo: "Grupo",
  nivel: "Nivel",
  tipo: "Tipo",
  categoria: "Categoría",
  "cuenta padre": "Cuenta Padre"
};

const GROUP_LABELS: Record<string, AccountingCatalogGroup> = {
  activo: "asset",
  asset: "asset",
  pasivo: "liability",
  liability: "liability",
  patrimonio: "equity",
  equity: "equity",
  ingreso: "income",
  ingresos: "income",
  income: "income",
  gasto: "expense",
  gastos: "expense",
  expense: "expense",
  costo: "cost",
  costos: "cost",
  cost: "cost",
  "cuenta de orden": "order",
  "cuentas de orden": "order",
  orden: "order",
  order: "order"
};

const TYPE_LABELS: Record<string, boolean> = {
  general: false,
  detalle: true
};

const CASH_FLOW_LABELS: Record<string, AccountingCatalogCashFlow> = {
  efectivo: "cash",
  cash: "cash",
  operativo: "operating",
  operacion: "operating",
  operating: "operating",
  inversion: "investing",
  investing: "investing",
  financiero: "financing",
  financiamiento: "financing",
  financing: "financing",
  ninguno: "none",
  none: "none"
};

function normalize(value: string) {
  return value.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export interface CsvRecord {
  values: string[];
  line: number;
}

export function parseCsvRecords(text: string): { records: CsvRecord[]; error?: string } {
  const records: CsvRecord[] = [];
  const input = text.replace(/^\uFEFF/, "");
  let field = "";
  let values: string[] = [];
  let line = 1;
  let recordLine = 1;
  let inQuotes = false;

  const pushRecord = () => {
    values.push(field);
    field = "";
    if (values.some((value) => value.trim() !== "")) {
      records.push({ values, line: recordLine });
    }
    values = [];
  };

  for (let index = 0; index < input.length; index++) {
    const character = input[index]!;
    if (inQuotes) {
      if (character === '"') {
        if (input[index + 1] === '"') {
          field += '"';
          index++;
        } else {
          inQuotes = false;
        }
      } else {
        if (character === "\n") line++;
        field += character;
      }
      continue;
    }
    if (character === '"') {
      inQuotes = true;
      continue;
    }
    if (character === ",") {
      values.push(field);
      field = "";
      continue;
    }
    if (character === "\r" || character === "\n") {
      if (character === "\r" && input[index + 1] === "\n") index++;
      pushRecord();
      line++;
      recordLine = line;
      continue;
    }
    field += character;
  }

  if (inQuotes) return { records, error: "El archivo contiene comillas sin cerrar." };
  if (field !== "" || values.length > 0) pushRecord();
  return { records };
}

export function parseAccountingCatalogCsv(
  text: string,
  existingAccounts: readonly KnownAccountingAccount[] = []
): AccountingCatalogParseResult {
  const errors: AccountingCatalogIssue[] = [];
  const rows: AccountingCatalogRow[] = [];
  const rowLines = new Map<string, number>();

  const parsed = parseCsvRecords(text);
  if (parsed.error) return { rows, errors: [{ line: 1, message: parsed.error }] };
  if (parsed.records.length === 0) {
    return { rows, errors: [{ line: 1, message: "El archivo está vacío." }] };
  }

  const header = parsed.records[0]!;
  const headerIndex = new Map<string, number>();
  header.values.forEach((value, index) => {
    const key = normalize(value);
    if (key && !headerIndex.has(key)) headerIndex.set(key, index);
  });

  const missing = HEADER_KEYS.filter((key) => !headerIndex.has(key));
  if (missing.length > 0) {
    return {
      rows,
      errors: [{
        line: header.line,
        message: `Faltan columnas requeridas: ${missing.map((key) => HEADER_LABELS[key]).join(", ")}.`
      }]
    };
  }

  const indexOf = (key: (typeof HEADER_KEYS)[number]) => headerIndex.get(key)!;
  const existingCodes = new Set(existingAccounts.map((account) => account.code.toLowerCase()));
  const seen = new Map<string, number>();

  for (const record of parsed.records.slice(1)) {
    const line = record.line;
    if (record.values.length !== header.values.length) {
      errors.push({
        line,
        message: `Número de columnas inválido: se esperaban ${header.values.length} y llegaron ${record.values.length}.`
      });
      continue;
    }

    const read = (key: (typeof HEADER_KEYS)[number]) => (record.values[indexOf(key)] ?? "").trim();
    const identifier = read("identificador");
    if (!identifier) {
      errors.push({ line, message: "Identificador requerido." });
      continue;
    }
    const name = read("nombre");
    if (!name) {
      errors.push({ line, message: `Nombre requerido para la cuenta ${identifier}.` });
      continue;
    }

    const groupLabel = read("grupo");
    const group = GROUP_LABELS[normalize(groupLabel)];
    if (!group) {
      errors.push({ line, message: `Grupo inválido: "${groupLabel}".` });
      continue;
    }

    const levelLabel = read("nivel");
    if (!/^\d+$/.test(levelLabel) || Number(levelLabel) < 1) {
      errors.push({ line, message: `Nivel inválido: "${levelLabel}".` });
      continue;
    }
    const level = Number(levelLabel);

    const typeLabel = read("tipo");
    const isPostable = TYPE_LABELS[normalize(typeLabel)];
    if (isPostable === undefined) {
      errors.push({ line, message: `Tipo inválido: "${typeLabel}". Debe ser General o Detalle.` });
      continue;
    }

    const categoryLabel = normalize(read("categoria"));
    if (categoryLabel !== "control" && categoryLabel !== "auxiliar") {
      errors.push({ line, message: `Categoría inválida: "${read("categoria")}".` });
      continue;
    }

    const parentIdentifier = read("cuenta padre") || null;
    const currentIdx = headerIndex.get("corriente");
    const rawCurrent = currentIdx !== undefined ? normalize(record.values[currentIdx] ?? "") : "";
    let isCurrent: boolean | null | undefined;
    if (group === "asset" || group === "liability") {
      if (rawCurrent === "no" || rawCurrent === "false" || rawCurrent === "no corriente") isCurrent = false;
      else if (rawCurrent === "" || rawCurrent === "si" || rawCurrent === "true" || rawCurrent === "corriente") isCurrent = true;
      else {
        errors.push({ line, message: `Valor de Corriente inválido para ${identifier}: "${record.values[currentIdx!] ?? ""}".` });
        continue;
      }
    } else {
      isCurrent = null;
    }

    const cashFlowIdx = headerIndex.get("flujo de efectivo");
    const rawCashFlow = cashFlowIdx !== undefined ? normalize(record.values[cashFlowIdx] ?? "") : "";
    const cashFlowCategory: AccountingCatalogCashFlow | undefined = rawCashFlow === ""
      ? "none"
      : CASH_FLOW_LABELS[rawCashFlow];
    if (!cashFlowCategory) {
      errors.push({ line, message: `Flujo de efectivo inválido para ${identifier}: "${record.values[cashFlowIdx!] ?? ""}".` });
      continue;
    }
    if (parentIdentifier && parentIdentifier.toLowerCase() === identifier.toLowerCase()) {
      errors.push({ line, message: `Una cuenta no puede ser su propio padre: ${identifier}.` });
      continue;
    }

    const key = identifier.toLowerCase();
    const firstLine = seen.get(key);
    if (firstLine !== undefined) {
      errors.push({ line, message: `Identificador duplicado: ${identifier} (ya aparece en la línea ${firstLine}).` });
      continue;
    }
    if (existingCodes.has(key)) {
      errors.push({ line, message: `La cuenta ${identifier} ya existe en el catálogo.` });
      continue;
    }
    seen.set(key, line);
    rowLines.set(key, line);
    rows.push({
      identifier,
      name,
      group_key: group,
      level,
      category: categoryLabel,
      is_postable: isPostable,
      parent_identifier: parentIdentifier,
      is_current: isCurrent,
      cash_flow_category: cashFlowCategory
    });
  }

  const levels = new Map<string, number>();
  for (const account of existingAccounts) levels.set(account.code.toLowerCase(), account.level);
  for (const row of rows) levels.set(row.identifier.toLowerCase(), row.level);
  const groups = new Map<string, string>();
  for (const account of existingAccounts) if (account.group_key) groups.set(account.code.toLowerCase(), account.group_key);
  for (const row of rows) groups.set(row.identifier.toLowerCase(), row.group_key);

  for (const row of rows) {
    const line = rowLines.get(row.identifier.toLowerCase()) ?? 1;
    if (!row.parent_identifier) {
      if (row.level !== 1) {
        errors.push({ line, message: `La cuenta ${row.identifier} requiere cuenta padre para el nivel ${row.level}.` });
      }
      continue;
    }
    if (row.level <= 1) {
      errors.push({ line, message: `La cuenta ${row.identifier} no puede tener nivel ${row.level} y cuenta padre.` });
      continue;
    }
    const parentLevel = levels.get(row.parent_identifier.toLowerCase());
    if (parentLevel === undefined) {
      errors.push({ line, message: `Cuenta padre no encontrada: ${row.parent_identifier} (${row.identifier}).` });
      continue;
    }
    if (row.level !== parentLevel + 1) {
      errors.push({
        line,
        message: `El nivel ${row.level} de ${row.identifier} no coincide con el nivel de su cuenta padre (esperado ${parentLevel + 1}).`
      });
      continue;
    }
    const parentGroup = groups.get(row.parent_identifier.toLowerCase());
    if (parentGroup && parentGroup !== row.group_key) {
      const label = (group: string) => GROUP_DISPLAY[group] ?? group;
      errors.push({
        line,
        message: `El grupo ${label(row.group_key)} de ${row.identifier} no coincide con el grupo ${label(parentGroup)} de su cuenta padre ${row.parent_identifier}. Una cuenta debe colgar de otra del mismo grupo.`
      });
    }
  }

  return { rows, errors };
}
