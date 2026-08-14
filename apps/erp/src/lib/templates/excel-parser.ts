import * as XLSX from "xlsx";
import type {
  TemplateType,
  TemplateColumnDefinition,
  ParseResult,
  ParsedRow,
  VehicleImportData,
  CustomerImportData
} from "./types";
import { INVENTORY_COLUMNS, CUSTOMER_COLUMNS } from "./template-definitions";
import { vehicleRowSchema, customerRowSchema } from "./schemas";

export function normalizeHeader(str: string): string {
  if (!str) return "";
  return String(str)
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // remove accents
    .replace(/[^a-z0-9]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchHeaderToColumn(
  rawHeader: string,
  columns: TemplateColumnDefinition[]
): TemplateColumnDefinition | null {
  const normRaw = normalizeHeader(rawHeader);
  if (!normRaw) return null;

  for (const col of columns) {
    if (normalizeHeader(col.key) === normRaw) return col;
    if (normalizeHeader(col.header) === normRaw) return col;
    for (const alias of col.aliases) {
      if (normalizeHeader(alias) === normRaw) return col;
    }
  }

  return null;
}

export function parseSpreadsheetBuffer(
  buffer: ArrayBuffer | Uint8Array | string,
  type: TemplateType
): ParseResult<VehicleImportData> | ParseResult<CustomerImportData> {
  const columns = type === "inventory" ? INVENTORY_COLUMNS : CUSTOMER_COLUMNS;
  const schema = type === "inventory" ? vehicleRowSchema : customerRowSchema;

  const readType = typeof buffer === "string" ? "string" : buffer instanceof Uint8Array ? "array" : "buffer";
  const wb = XLSX.read(buffer, { type: readType as XLSX.ParsingOptions["type"], raw: true, cellDates: true });

  const sheetNames = wb.SheetNames;
  if (!sheetNames || sheetNames.length === 0) {
    return {
      type,
      totalRows: 0,
      validRows: 0,
      invalidRows: 0,
      rows: [],
      headers: [],
      unmatchedHeaders: []
    };
  }

  // Pick sheet: "Plantilla" or "Vehiculos" or "Clientes" or first sheet (avoid "Guía de Llenado" if others exist)
  let sheetName = sheetNames[0]!;
  for (const name of sheetNames) {
    const norm = normalizeHeader(name);
    if (norm === "plantilla" || norm === "vehiculos" || norm === "clientes" || norm === "data" || norm === "hoja1" || norm === "sheet1") {
      sheetName = name;
      break;
    }
  }
  if (normalizeHeader(sheetName).includes("guia") && sheetNames.length > 1) {
    sheetName = sheetNames.find((n) => !normalizeHeader(n).includes("guia")) || sheetNames[0]!;
  }

  const sheet = wb.Sheets[sheetName];
  if (!sheet) {
    return {
      type,
      totalRows: 0,
      validRows: 0,
      invalidRows: 0,
      rows: [],
      headers: [],
      unmatchedHeaders: []
    };
  }

  const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, blankrows: false, defval: "" });
  if (rawRows.length === 0) {
    return {
      type,
      totalRows: 0,
      validRows: 0,
      invalidRows: 0,
      rows: [],
      headers: [],
      unmatchedHeaders: []
    };
  }

  // Find header row: the row with the most matching headers
  let headerRowIndex = 0;
  let maxMatchedCount = 0;
  let bestHeaderMappings: Map<number, TemplateColumnDefinition> = new Map();

  for (let i = 0; i < Math.min(rawRows.length, 5); i++) {
    const row = rawRows[i];
    if (!Array.isArray(row)) continue;

    let matched = 0;
    const currentMappings = new Map<number, TemplateColumnDefinition>();

    row.forEach((cellVal, colIdx) => {
      if (cellVal != null && String(cellVal).trim()) {
        const matchedCol = matchHeaderToColumn(String(cellVal), columns);
        if (matchedCol) {
          matched++;
          currentMappings.set(colIdx, matchedCol);
        }
      }
    });

    if (matched > maxMatchedCount) {
      maxMatchedCount = matched;
      headerRowIndex = i;
      bestHeaderMappings = currentMappings;
    }
  }

  const headerRow = Array.isArray(rawRows[headerRowIndex]) ? (rawRows[headerRowIndex] as unknown[]) : [];
  const headersList: string[] = headerRow.map((c) => String(c ?? "").trim()).filter(Boolean);
  const unmatchedHeaders: string[] = [];

  headerRow.forEach((c, idx) => {
    const str = String(c ?? "").trim();
    if (str && !bestHeaderMappings.has(idx)) {
      unmatchedHeaders.push(str);
    }
  });

  const parsedRows: ParsedRow<any>[] = [];
  let validCount = 0;
  let invalidCount = 0;

  for (let i = headerRowIndex + 1; i < rawRows.length; i++) {
    const rawRow = rawRows[i];
    if (!Array.isArray(rawRow)) continue;

    // Check if entire row is empty
    const hasAnyContent = rawRow.some((val) => val !== null && val !== undefined && String(val).trim() !== "");
    if (!hasAnyContent) continue;

    const rowDataObj: Record<string, any> = {};
    const rawDataMap: Record<string, any> = {};

    rawRow.forEach((cellVal, colIdx) => {
      const colDef = bestHeaderMappings.get(colIdx);
      const headerName = headerRow[colIdx] ? String(headerRow[colIdx]).trim() : `Columna ${colIdx + 1}`;
      rawDataMap[headerName] = cellVal;

      if (colDef) {
        rowDataObj[colDef.key] = cellVal;
      }
    });

    const parseValidation = schema.safeParse(rowDataObj);
    const errors: Record<string, string> = {};

    if (!parseValidation.success) {
      parseValidation.error.issues.forEach((issue) => {
        const fieldName = issue.path[0] ? String(issue.path[0]) : "general";
        const colDef = columns.find((c) => c.key === fieldName);
        const label = colDef ? colDef.header : fieldName;
        errors[fieldName] = `${label}: ${issue.message}`;
      });
    }

    const isValid = Object.keys(errors).length === 0;
    if (isValid) {
      validCount++;
    } else {
      invalidCount++;
    }

    parsedRows.push({
      rowIndex: i + 1, // 1-indexed for Excel user
      data: isValid ? parseValidation.data : rowDataObj,
      raw: rawDataMap,
      errors,
      isValid
    });
  }

  return {
    type,
    totalRows: parsedRows.length,
    validRows: validCount,
    invalidRows: invalidCount,
    rows: parsedRows,
    headers: headersList,
    unmatchedHeaders
  };
}
