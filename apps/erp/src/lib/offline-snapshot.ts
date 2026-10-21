export interface OfflineInventoryItem {
  stock_no: string;
  make: string;
  model: string;
  year: number | null;
  status: string;
  mileage: number;
  list_price: number | null;
  list_currency: string;
}

export interface OfflineSectionColumn {
  key: string;
  label: string;
  align?: "left" | "right";
}

export interface OfflineSectionRow {
  id: string;
  cells: Record<string, string>;
}

export interface OfflineSection {
  key: string;
  label: string;
  columns: OfflineSectionColumn[];
  rows: OfflineSectionRow[];
  total: number;
}

export interface OfflineSnapshot {
  version: number;
  dealer_name: string;
  role: string;
  plan: string;
  generated_at: string;
  summary: {
    available: number;
    leads_active: number;
    sales_six_months: number;
    sales_amount_dop: number;
    inventory_value_dop: number;
    inventory_value_usd: number;
  };
  inventory_status: { status: string; label: string; count: number }[];
  sections: OfflineSection[];
}

export const OFFLINE_DB_NAME = "autiva-erp-offline";
export const OFFLINE_STORE = "snapshots";
export const OFFLINE_KEY = "current";
export const OFFLINE_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const OFFLINE_SNAPSHOT_VERSION = 3;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(OFFLINE_DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(OFFLINE_STORE)) {
        request.result.createObjectStore(OFFLINE_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveOfflineSnapshot(snapshot: OfflineSnapshot): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(OFFLINE_STORE, "readwrite");
      transaction.objectStore(OFFLINE_STORE).put(snapshot, OFFLINE_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export async function readOfflineSnapshot(): Promise<OfflineSnapshot | null> {
  if (typeof indexedDB === "undefined") return null;
  const database = await openDatabase();
  try {
    return await new Promise<OfflineSnapshot | null>((resolve, reject) => {
      const transaction = database.transaction(OFFLINE_STORE, "readonly");
      const request = transaction.objectStore(OFFLINE_STORE).get(OFFLINE_KEY);
      request.onsuccess = () => resolve(normalizeOfflineSnapshot(request.result));
      request.onerror = () => reject(request.error);
    });
  } finally {
    database.close();
  }
}

export async function clearOfflineSnapshot(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase(OFFLINE_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

export function isOfflineSnapshotFresh(snapshot: OfflineSnapshot): boolean {
  const generated = new Date(snapshot.generated_at).getTime();
  return Number.isFinite(generated) && Date.now() - generated <= OFFLINE_MAX_AGE_MS;
}

/**
 * Rellena campos nuevos para snapshots guardados por versiones anteriores.
 * Sin esto, un snapshot viejo rompe la vista offline al leer `inventory_status`.
 */
export function normalizeOfflineSnapshot(value: unknown): OfflineSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as {
    version?: unknown;
    dealer_name?: unknown;
    role?: unknown;
    plan?: unknown;
    generated_at?: unknown;
    summary?: Partial<Record<keyof OfflineSnapshot["summary"], unknown>>;
    inventory_status?: unknown;
    sections?: unknown;
  };
  if (typeof raw.generated_at !== "string" || raw.generated_at.length === 0) return null;

  const summary = raw.summary ?? {};
  const sections: OfflineSection[] = Array.isArray(raw.sections)
    ? raw.sections
        .filter((section): section is Record<string, unknown> => Boolean(section) && typeof section === "object")
        .map((section) => ({
          key: typeof section.key === "string" ? section.key : "section",
          label: typeof section.label === "string" ? section.label : "",
          columns: Array.isArray(section.columns) ? (section.columns as OfflineSection["columns"]) : [],
          rows: Array.isArray(section.rows) ? (section.rows as OfflineSection["rows"]) : [],
          total: typeof section.total === "number" ? section.total : 0
        }))
    : [];

  return {
    version: typeof raw.version === "number" ? raw.version : 1,
    dealer_name: typeof raw.dealer_name === "string" ? raw.dealer_name : "Concesionario",
    role: typeof raw.role === "string" ? raw.role : "viewer",
    plan: typeof raw.plan === "string" ? raw.plan : "starter",
    generated_at: raw.generated_at,
    summary: {
      available: Number(summary.available) || 0,
      leads_active: Number(summary.leads_active) || 0,
      sales_six_months: Number(summary.sales_six_months) || 0,
      sales_amount_dop: Number(summary.sales_amount_dop) || 0,
      inventory_value_dop: Number(summary.inventory_value_dop) || 0,
      inventory_value_usd: Number(summary.inventory_value_usd) || 0
    },
    inventory_status: Array.isArray(raw.inventory_status)
      ? (raw.inventory_status as OfflineSnapshot["inventory_status"])
      : [],
    sections
  };
}
