import "server-only";
import crypto from "node:crypto";

const KEY_BYTES = 32;
const KEY_PATTERN = /^[0-9a-f]{64}$/i;

function readKey(name: string, value: string | undefined): Buffer | null {
  if (!value) return null;
  if (!KEY_PATTERN.test(value)) throw new Error(`${name} debe tener 64 caracteres hex (AES-256)`);
  return Buffer.from(value, "hex");
}

/** Clave activa + clave anterior durante una rotación sin ventana. */
function getKeys(): { current: Buffer; previous: Buffer | null } {
  const current = readKey("PII_KEY", process.env.PII_KEY);
  if (!current) throw new Error("PII_KEY no está configurada (64 hex chars / AES-256)");
  return { current, previous: readKey("PII_KEY_PREVIOUS", process.env.PII_KEY_PREVIOUS) };
}

function decryptWith(key: Buffer, stored: string, label: string): string {
  const [iv, tag, data] = stored.split(":");
  if (!iv || !tag || !data) throw new Error(label);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

/** Intenta la clave activa y, si falla, la anterior (rotación en curso). */
function decryptStored(stored: string, label: string): string {
  const { current, previous } = getKeys();
  try {
    return decryptWith(current, stored, label);
  } catch (error) {
    if (!previous) throw error;
    try {
      return decryptWith(previous, stored, label);
    } catch {
      throw new Error(`${label}: la clave anterior tampoco pudo descifrarlo`);
    }
  }
}

/** Normalización idéntica a public.pii_normalize() en la BD. */
export function normalizePii(value: string): string {
  return value.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
}

/** Hash determinístico para búsqueda exacta y unicidad (sha256). */
export function piiHash(value: string): string {
  return crypto.createHash("sha256").update(normalizePii(value)).digest("hex");
}

export interface EncryptedPii {
  /** formato "iv:tag:data" en base64 */
  ciphertext: string;
  hash: string;
}

/** AES-256-GCM. El texto plano nunca toca la BD. */
export function encryptPii(plaintext: string): EncryptedPii {
  const key = getKeys().current;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(normalizePii(plaintext), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ciphertext: [iv.toString("base64"), tag.toString("base64"), data.toString("base64")].join(":"),
    hash: piiHash(plaintext)
  };
}

export function decryptPii(stored: string): string {
  return decryptStored(stored, "ciphertext PII inválido");
}

/**
 * AES-256-GCM sin normalización — para secretos que deben conservarse byte a byte
 * (p. ej. certificados .p12 en base64 y passphrases). Mismo formato "iv:tag:data".
 */
export function encryptSecret(plaintext: string): string {
  const key = getKeys().current;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64"), tag.toString("base64"), data.toString("base64")].join(":");
}

export function decryptSecret(stored: string): string {
  return decryptStored(stored, "secreto cifrado inválido");
}

/** Genera una clave AES-256-GCM nueva (hex). Útil para .env y tests. */
export function generatePiiKey(): string {
  return crypto.randomBytes(KEY_BYTES).toString("hex");
}
