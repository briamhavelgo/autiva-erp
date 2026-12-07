export interface SupplierBatchAttempt {
  batchId: string;
  payloadHash: string | null;
}

export interface BatchAttemptStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/;

export function supplierBatchAttemptStorageKey(dealerId: string, actorId: string): string {
  return `autiva:supplier-payment-batch:${dealerId}:${actorId}`;
}

export function supplierBatchAttemptFormField(attempt: SupplierBatchAttempt): { name: "batch_id"; value: string } {
  return { name: "batch_id", value: attempt.batchId };
}

export function loadSupplierBatchAttempt(storage: BatchAttemptStorage, key: string, fallbackId: string): SupplierBatchAttempt {
  const stored = storage.getItem(key);
  if (stored === null) {
    if (!UUID.test(fallbackId)) throw new Error("Invalid supplier payment batch id");
    const initial = { batchId: fallbackId, payloadHash: null };
    storage.setItem(key, JSON.stringify(initial));
    return initial;
  }

  let attempt: unknown;
  try {
    attempt = JSON.parse(stored);
  } catch {
    throw new Error("Invalid pending supplier payment attempt");
  }
  if (
    typeof attempt !== "object" ||
    attempt === null ||
    !("batchId" in attempt) ||
    typeof attempt.batchId !== "string" ||
    !UUID.test(attempt.batchId) ||
    !("payloadHash" in attempt) ||
    (attempt.payloadHash !== null && (typeof attempt.payloadHash !== "string" || !SHA256.test(attempt.payloadHash)))
  ) {
    throw new Error("Invalid pending supplier payment attempt");
  }
  return { batchId: attempt.batchId, payloadHash: attempt.payloadHash };
}

export function saveSupplierBatchAttempt(storage: BatchAttemptStorage, key: string, attempt: SupplierBatchAttempt): void {
  storage.setItem(key, JSON.stringify(attempt));
}

export function rotateSupplierBatchAttempt(storage: BatchAttemptStorage, key: string, nextId: string): SupplierBatchAttempt {
  const nextAttempt = { batchId: nextId, payloadHash: null };
  saveSupplierBatchAttempt(storage, key, nextAttempt);
  return nextAttempt;
}

export function matchesPendingSupplierBatchPayload(attempt: SupplierBatchAttempt, payloadHash: string): boolean {
  return attempt.payloadHash === null || attempt.payloadHash === payloadHash;
}

export function supplierBatchStatusForAttempt(
  currentAttemptId: string,
  responseAttemptId: string,
  status: "active" | "voided"
): "active" | "voided" | null {
  return currentAttemptId === responseAttemptId ? status : null;
}

export function resolveSupplierBatchAttempt(
  attempt: SupplierBatchAttempt,
  hadPendingPayload: boolean,
  result: { success?: string; error?: string; notWritten?: boolean },
  nextBatchId: string
): SupplierBatchAttempt {
  if (result.success) return { batchId: nextBatchId, payloadHash: null };
  if (result.error && result.notWritten && !hadPendingPayload) return { ...attempt, payloadHash: null };
  return attempt;
}

export async function fingerprintSupplierBatchPayload(formData: FormData): Promise<string> {
  const entries: [string, string][] = [];
  for (const [name, value] of formData.entries()) {
    if (name !== "batch_id" && typeof value === "string") entries.push([name, value]);
  }
  entries.sort(([nameA, valueA], [nameB, valueB]) => nameA.localeCompare(nameB) || valueA.localeCompare(valueB));
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(entries)));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
