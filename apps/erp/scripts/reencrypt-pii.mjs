#!/usr/bin/env node
/**
 * Re-cifra los datos PII/secrets con la PII_KEY activa.
 *
 * Rotación sin ventana:
 *   1. Configura PII_KEY (nueva) y PII_KEY_PREVIOUS (vieja) en el entorno.
 *   2. Ejecuta el dry-run:
 *        pnpm --filter @autiva/erp db:reencrypt-pii
 *   3. Aplica:
 *        RE_ENCRYPT_CONFIRM=YES pnpm --filter @autiva/erp db:reencrypt-pii -- --apply
 *   4. Verifica y retira PII_KEY_PREVIOUS.
 *
 * El dry-run descifra cada valor (sin escribir) para detectar una clave anterior
 * incorrecta. No imprime valores descifrados ni ciphertexts.
 */
import { createClient } from "@supabase/supabase-js";
import { decryptPii, decryptSecret, encryptPii, encryptSecret } from "@autiva/database/pii";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
const currentKey = process.env.PII_KEY ?? "";
const previousKey = process.env.PII_KEY_PREVIOUS ?? "";
const apply = process.argv.includes("--apply");
const PAGE_SIZE = 200;

const COLUMNS = [
  { table: "customers", key: "id", columns: [["cedula_enc", "pii"], ["rnc_enc", "pii"]] },
  { table: "dealers", key: "id", columns: [["ecf_cert_enc", "secret"], ["ecf_cert_pass_enc", "secret"]] },
  { table: "supplier_tax_documents", key: "id", columns: [["supplier_document_enc", "pii"]] },
  {
    table: "mseller_tenant_configs",
    key: "dealer_id",
    columns: [["account_email_enc", "secret"], ["account_password_enc", "secret"], ["api_key_enc", "secret"]]
  }
];

function assertEnvironment() {
  if (!url || !serviceKey) {
    throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL/SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY (usa --env-file=.env.local).");
  }
  if (!currentKey || !previousKey) {
    throw new Error("Configura PII_KEY (nueva) y PII_KEY_PREVIOUS (vieja).");
  }
  if (currentKey === previousKey) {
    throw new Error("PII_KEY y PII_KEY_PREVIOUS no pueden ser iguales.");
  }
  if (apply && process.env.RE_ENCRYPT_CONFIRM !== "YES") {
    throw new Error("Para escribir define RE_ENCRYPT_CONFIRM=YES. Sin --apply solo se hace dry-run.");
  }
}

const decrypt = (mode, stored) => (mode === "pii" ? decryptPii(stored) : decryptSecret(stored));
const encrypt = (mode, plaintext) => (mode === "pii" ? encryptPii(plaintext).ciphertext : encryptSecret(plaintext));

async function rotateColumn(supabase, { table, key, column, mode }) {
  const stats = { table, column, rows: 0, rotated: 0, failed: 0 };
  let offset = 0;

  for (;;) {
    const { data, error } = await supabase
      .from(table)
      .select(`${key}, ${column}`)
      .not(column, "is", null)
      .order(key)
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(`${table}.${column}: ${error.message}`);
    if (!data?.length) break;

    for (const row of data) {
      stats.rows += 1;
      const stored = row[column];
      if (typeof stored !== "string" || !stored) continue;

      let plaintext;
      try {
        plaintext = decrypt(mode, stored);
      } catch {
        stats.failed += 1;
        continue;
      }

      if (apply) {
        const { error: updateError } = await supabase
          .from(table)
          .update({ [column]: encrypt(mode, plaintext) })
          .eq(key, row[key]);
        if (updateError) throw new Error(`${table}.${column} (${row[key]}): ${updateError.message}`);
      }
      stats.rotated += 1;
    }

    offset += data.length;
    if (data.length < PAGE_SIZE) break;
  }

  return stats;
}

async function rotateInvoiceSnapshots(supabase) {
  const stats = { table: "invoices", column: "customer_snapshot.document_enc", rows: 0, rotated: 0, failed: 0 };
  let offset = 0;

  for (;;) {
    const { data, error } = await supabase
      .from("invoices")
      .select("id, customer_snapshot")
      .not("customer_snapshot", "is", null)
      .order("id")
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(`invoices.customer_snapshot: ${error.message}`);
    if (!data?.length) break;

    for (const row of data) {
      const snapshot = row.customer_snapshot;
      const stored = snapshot && typeof snapshot === "object" ? snapshot.document_enc : null;
      if (typeof stored !== "string" || !stored) continue;
      stats.rows += 1;

      let plaintext;
      try {
        plaintext = decryptPii(stored);
      } catch {
        stats.failed += 1;
        continue;
      }

      if (apply) {
        const { error: updateError } = await supabase
          .from("invoices")
          .update({ customer_snapshot: { ...snapshot, document_enc: encryptPii(plaintext).ciphertext } })
          .eq("id", row.id);
        if (updateError) throw new Error(`invoices.customer_snapshot (${row.id}): ${updateError.message}`);
      }
      stats.rotated += 1;
    }

    offset += data.length;
    if (data.length < PAGE_SIZE) break;
  }

  return stats;
}

async function main() {
  assertEnvironment();
  const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  console.log(`Modo: ${apply ? "APPLY (escribe)" : "DRY-RUN (no escribe)"}`);
  const results = [];
  for (const entry of COLUMNS) {
    for (const [column, mode] of entry.columns) {
      results.push(await rotateColumn(supabase, { table: entry.table, key: entry.key, column, mode }));
    }
  }
  results.push(await rotateInvoiceSnapshots(supabase));

  for (const stats of results) {
    console.log(`${stats.table}.${stats.column}: ${stats.rows} filas, ${stats.rotated} re-cifradas, ${stats.failed} fallidas`);
  }

  const failed = results.reduce((total, stats) => total + stats.failed, 0);
  if (failed > 0) {
    console.error(`Hay ${failed} valores que no se pudieron descifrar con PII_KEY ni PII_KEY_PREVIOUS.`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
