export type TemplateType = "inventory" | "customers";
export type TemplateFormat = "xlsx" | "csv";

export interface TemplateColumnDefinition {
  key: string;
  header: string;
  aliases: string[];
  description: string;
  required: boolean;
  type: "string" | "number" | "boolean" | "enum" | "date";
  allowedValues?: string[];
  example: string | number | boolean;
}

export interface VehicleImportData {
  stock_no?: string | null;
  vin: string;
  make: string;
  model: string;
  year?: number | null;
  color?: string | null;
  mileage: number;
  engine?: string | null;
  transmission?: string | null;
  status: "in_transit" | "in_stock" | "available" | "reserved" | "sold" | "in_repair" | "consigned" | "in_auction" | "returned" | "lost";
  source: string;
  lot_number?: string | null;
  purchase_price?: number | null;
  purchase_currency: "DOP" | "USD";
  supplier_name?: string | null;
  supplier_rnc?: string | null;
  dealer_invoice_no?: string | null;
  cif_usd?: number | null;
  cif_exchange_rate?: number | null;
  co2_g_km?: number | null;
  placa_amount?: number | null;
  marbete_amount?: number | null;
  co2_amount?: number | null;
  list_price?: number | null;
  list_currency: "DOP" | "USD";
  acquired_at?: string | null;
  cif_issued_at?: string | null;
  arrived_at?: string | null;
  location?: string | null;
  description?: string | null;
}

export interface CustomerImportData {
  full_name: string;
  is_company: boolean;
  cedula?: string | null;
  rnc?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  notes?: string | null;
}

export interface ParsedRow<T> {
  rowIndex: number;
  data: T;
  raw: Record<string, string | number | boolean | null>;
  errors: Record<string, string>;
  isValid: boolean;
}

export interface ParseResult<T> {
  type: TemplateType;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  rows: ParsedRow<T>[];
  headers: string[];
  unmatchedHeaders: string[];
}

export interface ImportOptions {
  upsertDuplicates: boolean;
  defaultBranchId?: string | null;
}

export interface ImportSummary {
  total: number;
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  errors: Array<{ row: number; field?: string; message: string }>;
}
