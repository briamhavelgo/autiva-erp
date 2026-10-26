import { afterEach, describe, expect, it } from "vitest";
import { decryptPii, decryptSecret, encryptPii, encryptSecret, normalizePii, piiHash } from "@autiva/database/pii";

const KEY_A = "a".repeat(64);
const KEY_B = "b".repeat(64);

afterEach(() => {
  delete process.env.PII_KEY;
  delete process.env.PII_KEY_PREVIOUS;
});

function useKeys(current: string, previous?: string) {
  process.env.PII_KEY = current;
  if (previous) process.env.PII_KEY_PREVIOUS = previous;
  else delete process.env.PII_KEY_PREVIOUS;
}

describe("pii key rotation", () => {
  it("decrypts PII encrypted with the previous key", () => {
    useKeys(KEY_A);
    const { ciphertext } = encryptPii("001-1234567-8");

    useKeys(KEY_B, KEY_A);
    expect(decryptPii(ciphertext)).toBe("00112345678");
  });

  it("decrypts secrets encrypted with the previous key", () => {
    useKeys(KEY_A);
    const ciphertext = encryptSecret("base64-p12-secret");

    useKeys(KEY_B, KEY_A);
    expect(decryptSecret(ciphertext)).toBe("base64-p12-secret");
  });

  it("fails when the old key is no longer available", () => {
    useKeys(KEY_A);
    const { ciphertext } = encryptPii("001-1234567-8");

    useKeys(KEY_B);
    expect(() => decryptPii(ciphertext)).toThrow();
  });

  it("encrypts new values with the current key", () => {
    useKeys(KEY_B, KEY_A);
    const { ciphertext } = encryptPii("402-1300000-9");

    delete process.env.PII_KEY_PREVIOUS;
    expect(decryptPii(ciphertext)).toBe("40213000009");
  });

  it("rejects malformed keys", () => {
    useKeys("short");
    expect(() => encryptPii("x")).toThrow(/64 caracteres hex/);
  });

  it("keeps the deterministic hash independent from the key", () => {
    useKeys(KEY_A);
    const first = piiHash("001-1234567-8");

    useKeys(KEY_B);
    expect(piiHash("00112345678")).toBe(first);
    expect(normalizePii("001-1234567-8")).toBe("00112345678");
  });
});
