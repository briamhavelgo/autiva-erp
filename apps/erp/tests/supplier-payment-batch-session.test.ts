import { describe, expect, it } from "vitest";
import {
  fingerprintSupplierBatchPayload,
  loadSupplierBatchAttempt,
  matchesPendingSupplierBatchPayload,
  rotateSupplierBatchAttempt,
  resolveSupplierBatchAttempt,
  saveSupplierBatchAttempt,
  supplierBatchAttemptFormField,
  supplierBatchAttemptStorageKey,
  supplierBatchStatusForAttempt
} from "@/lib/supplier-payment-batch-session";

class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
}

const DEALER = "dealer-1";
const ACTOR = "actor-1";
const FIRST_ID = "11111111-1111-4111-8111-111111111111";
const RELOAD_ID = "22222222-2222-4222-8222-222222222222";

describe("supplier payment batch session", () => {
  it("reuses the pending attempt key after a page reload and isolates dealer/actor", () => {
    const storage = new MemoryStorage();
    const key = supplierBatchAttemptStorageKey(DEALER, ACTOR);

    expect(loadSupplierBatchAttempt(storage, key, FIRST_ID)).toEqual({ batchId: FIRST_ID, payloadHash: null });
    const restored = loadSupplierBatchAttempt(storage, key, RELOAD_ID);
    expect(restored).toEqual({ batchId: FIRST_ID, payloadHash: null });
    expect(supplierBatchAttemptFormField(restored)).toEqual({ name: "batch_id", value: FIRST_ID });
    expect(supplierBatchAttemptStorageKey(DEALER, "actor-2")).not.toBe(key);
    expect(supplierBatchAttemptStorageKey("dealer-2", ACTOR)).not.toBe(key);
  });

  it("fingerprints the exact submitted payload without storing its fields", async () => {
    const first = new FormData();
    first.set("batch_id", FIRST_ID);
    first.set("note", "Sensitive note");
    first.set("lines", '[{"payable_id":"invoice-1","amount":10}]');
    const retry = new FormData();
    retry.set("lines", '[{"payable_id":"invoice-1","amount":10}]');
    retry.set("note", "Sensitive note");
    retry.set("batch_id", RELOAD_ID);
    const changed = new FormData();
    changed.set("batch_id", RELOAD_ID);
    changed.set("note", "Different note");
    changed.set("lines", '[{"payable_id":"invoice-1","amount":10}]');

    const storage = new MemoryStorage();
    const key = supplierBatchAttemptStorageKey(DEALER, ACTOR);
    const attempt = loadSupplierBatchAttempt(storage, key, FIRST_ID);
    const fingerprint = await fingerprintSupplierBatchPayload(first);
    const retryFingerprint = await fingerprintSupplierBatchPayload(retry);
    const changedFingerprint = await fingerprintSupplierBatchPayload(changed);

    expect(retryFingerprint).toBe(fingerprint);
    expect(changedFingerprint).not.toBe(fingerprint);
    expect(matchesPendingSupplierBatchPayload({ ...attempt, payloadHash: fingerprint }, retryFingerprint)).toBe(true);
    expect(matchesPendingSupplierBatchPayload({ ...attempt, payloadHash: fingerprint }, changedFingerprint)).toBe(false);
    saveSupplierBatchAttempt(storage, key, { ...attempt, payloadHash: fingerprint });
    const restored = loadSupplierBatchAttempt(storage, key, RELOAD_ID);
    expect(restored).toEqual({ batchId: FIRST_ID, payloadHash: fingerprint });
    expect(supplierBatchAttemptFormField(restored).value).toBe(FIRST_ID);
    expect(storage.getItem(key)).not.toContain("Sensitive note");
    expect(rotateSupplierBatchAttempt(storage, key, RELOAD_ID)).toEqual({ batchId: RELOAD_ID, payloadHash: null });
    expect(loadSupplierBatchAttempt(storage, key, FIRST_ID).batchId).toBe(RELOAD_ID);
  });

  it("ignores status returned for an attempt that is no longer current", () => {
    expect(supplierBatchStatusForAttempt(RELOAD_ID, FIRST_ID, "active")).toBeNull();
    expect(supplierBatchStatusForAttempt(FIRST_ID, FIRST_ID, "voided")).toBe("voided");
  });

  it("preserves an uncertain retry after a rejection but clears a fresh validated rejection", () => {
    const pending = { batchId: FIRST_ID, payloadHash: "a".repeat(64) };
    expect(resolveSupplierBatchAttempt(pending, true, { error: "replay conflict", notWritten: true }, RELOAD_ID)).toEqual(pending);
    expect(resolveSupplierBatchAttempt(pending, false, { error: "validation", notWritten: true }, RELOAD_ID)).toEqual({
      batchId: FIRST_ID,
      payloadHash: null
    });
    expect(resolveSupplierBatchAttempt(pending, false, { error: "ambiguous" }, RELOAD_ID)).toEqual(pending);
  });
});
