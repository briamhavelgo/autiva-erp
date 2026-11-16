#!/usr/bin/env node
/**
 * Ensayo reproducible de respaldo/restauración con datos sintéticos en un
 * entorno aislado (contenedores Postgres desechables). No usa la base local
 * compartida ni producción. Falla con código distinto de cero si los saldos,
 * documentos o referencias no coinciden después de restaurar.
 *
 * Uso: node scripts/verify-restore-synthetic.mjs
 *      KEEP=1 node scripts/verify-restore-synthetic.mjs  (conserva contenedores)
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const runId = new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14);
const sourceContainer = `autiva-restore-src-${runId}`;
const targetContainer = `autiva-restore-dst-${runId}`;
const work = join(tmpdir(), `autiva-restore-${runId}`);
const evidenceDir = join("docs", "evidencias", "backlog-29-32", "restauracion-sintetica");
const log = [];
const results = [];

const logLine = (line) => {
  log.push(line);
  console.log(line);
};

function sh(command, args, options = {}) {
  return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...options }).trim();
}

function docker(...args) {
  return sh("docker", args);
}

function sleep(seconds) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, seconds * 1000);
}

function assertCheck(name, condition, detail) {
  results.push({ name, passed: Boolean(condition), detail });
  logLine(`${condition ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!condition) throw new Error(`Check falló: ${name}`);
}

function startPostgres(name) {
  docker("run", "-d", "--name", name, "-e", "POSTGRES_HOST_AUTH_METHOD=trust", "-e", "POSTGRES_DB=autiva", "postgres:17");
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      // pg_isready puede responder durante el servidor temporal de initdb; exige una consulta real.
      if (psql(name, "select 1") === "1") return;
    } catch {}
    sleep(1);
  }
  throw new Error(`Postgres no quedó listo: ${name}`);
}

function psql(container, sql) {
  return docker("exec", container, "psql", "-U", "postgres", "-d", "autiva", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql);
}

const canonicalQuery = `select jsonb_build_object(
  'dealers', (select count(*) from dealers),
  'customers', (select count(*) from customers),
  'vehicles', (select count(*) from vehicles),
  'sale_orders', (select count(*) from sale_orders),
  'invoices', (select count(*) from invoices),
  'invoice_lines', (select count(*) from invoice_lines),
  'receivables', (select count(*) from receivables),
  'payments', (select count(*) from receivable_payments),
  'documents', (select count(*) from documents),
  'invoice_total_cents', (select coalesce(sum(round(total * 100)), 0)::bigint from invoices),
  'invoice_line_total_cents', (select coalesce(sum(round(amount * 100)), 0)::bigint from invoice_lines),
  'receivable_balance_cents', (select coalesce(sum(round(balance * 100)), 0)::bigint from receivables),
  'payment_total_cents', (select coalesce(sum(round(amount * 100)), 0)::bigint from receivable_payments where record_status = 'active'),
  'documents_cross_dealer', (select count(*) from documents d join sale_orders o on o.id = d.sale_order_id where d.dealer_id <> o.dealer_id),
  'documents_orphans', (select count(*) from documents d left join sale_orders o on o.id = d.sale_order_id where o.id is null),
  'invoice_balance_mismatch', (select count(*) from receivables r join invoices i on i.id = r.invoice_id where round(r.original_amount * 100) <> round(i.total * 100)),
  'invoice_number_seq', (select last_value from invoice_number_seq)
)::text`;

const files = {
  "11111111-1111-4111-8111-111111111111/SYN-ORDER-A/contract.pdf": "%PDF-1.4 sintético contrato\nVIN SYNTEST0000000001\n",
  "11111111-1111-4111-8111-111111111111/SYN-ORDER-A/receipt.pdf": "%PDF-1.4 sintético recepción\nVIN SYNTEST0000000001\n",
  "22222222-2222-4222-8222-222222222222/SYN-ORDER-B/other.pdf": "%PDF-1.4 sintético otro dealer\n"
};

const sha256 = (value) => createHash("sha256").update(value).digest("hex");

function materializeStorage(root) {
  for (const [relativePath, content] of Object.entries(files)) {
    const path = join(root, "storage", "documents", relativePath);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, content);
  }
}

function verifyDocumentHashes(container, storageRoot) {
  const rows = psql(container, "select file_path || '|' || sha256 || '|' || size from documents order by file_path")
    .split("\n")
    .filter(Boolean)
    .map((row) => row.split("|"));
  assertCheck("documentos con hash en la base restaurada", rows.length === Object.keys(files).length, `${rows.length}/${Object.keys(files).length}`);
  for (const [relativePath, expectedHash, expectedSize] of rows) {
    const content = readFileSync(join(storageRoot, "storage", "documents", relativePath));
    assertCheck(`archivo restaurado ${relativePath}`, sha256(content) === expectedHash, expectedHash.slice(0, 12));
    assertCheck(`tamaño restaurado ${relativePath}`, String(content.length) === expectedSize, `${content.length} bytes`);
  }
}

mkdirSync(work, { recursive: true });
mkdirSync(evidenceDir, { recursive: true });

try {
  logLine(`Ensayo aislado ${runId}; origen=${sourceContainer}; destino=${targetContainer}`);
  assertCheck("Docker disponible", docker("version", "--format", "{{.Server.Version}}").length > 0);

  startPostgres(sourceContainer);
  docker("cp", "scripts/fixtures/restore-synthetic.sql", `${sourceContainer}:/tmp/fixture.sql`);
  docker("exec", sourceContainer, "psql", "-U", "postgres", "-d", "autiva", "-v", "ON_ERROR_STOP=1", "-f", "/tmp/fixture.sql");
  materializeStorage(work);

  const sourceReport = JSON.parse(psql(sourceContainer, canonicalQuery));
  logLine(`Origen: ${JSON.stringify(sourceReport)}`);
  assertCheck("líneas igualan total de factura", sourceReport.invoice_line_total_cents === sourceReport.invoice_total_cents);
  assertCheck("saldo iguala factura menos pagos", sourceReport.receivable_balance_cents === sourceReport.invoice_total_cents - sourceReport.payment_total_cents);
  assertCheck("sin documentos de otro dealer", sourceReport.documents_cross_dealer === 0);
  assertCheck("sin documentos huérfanos", sourceReport.documents_orphans === 0);
  assertCheck("sin descuadre factura/cartera", sourceReport.invoice_balance_mismatch === 0);
  assertCheck("secuencia antes del respaldo", sourceReport.invoice_number_seq === 101);

  docker("exec", sourceContainer, "pg_dump", "-U", "postgres", "-d", "autiva", "-Fc", "-f", "/tmp/db.dump");
  docker("cp", `${sourceContainer}:/tmp/db.dump`, join(work, "db.dump"));
  const dumpHash = sha256(readFileSync(join(work, "db.dump")));
  sh("tar", ["-czf", join(work, "backup.tar.gz"), "-C", work, "db.dump", "storage"]);
  const archiveHash = sha256(readFileSync(join(work, "backup.tar.gz")));
  logLine(`db.dump sha256=${dumpHash}`);
  logLine(`backup.tar.gz sha256=${archiveHash}`);

  const restored = join(work, "restored");
  mkdirSync(restored, { recursive: true });
  sh("tar", ["-xzf", join(work, "backup.tar.gz"), "-C", restored]);
  assertCheck("archivo contiene db.dump", readFileSync(join(restored, "db.dump")).length > 0);
  assertCheck("db.dump restaurado conserva hash", sha256(readFileSync(join(restored, "db.dump"))) === dumpHash);

  startPostgres(targetContainer);
  docker("cp", join(restored, "db.dump"), `${targetContainer}:/tmp/db.dump`);
  docker("exec", targetContainer, "pg_restore", "-U", "postgres", "-d", "autiva", "--clean", "--if-exists", "--no-owner", "--no-privileges", "/tmp/db.dump");

  const targetReport = JSON.parse(psql(targetContainer, canonicalQuery));
  logLine(`Destino: ${JSON.stringify(targetReport)}`);
  assertCheck("conteos y saldos idénticos tras restaurar", JSON.stringify(sourceReport) === JSON.stringify(targetReport));
  verifyDocumentHashes(targetContainer, restored);

  const evidence = {
    runId,
    isolated: true,
    syntheticOnly: true,
    sourceContainer,
    targetContainer,
    dumpSha256: dumpHash,
    archiveSha256: archiveHash,
    sourceReport,
    targetReport,
    checks: results
  };
  writeFileSync(join(evidenceDir, `run-${runId}.json`), `${JSON.stringify(evidence, null, 2)}\n`);
  writeFileSync(join(evidenceDir, `run-${runId}.log`), `${log.join("\n")}\n`);
  logLine(`Evidencia escrita en ${evidenceDir}/run-${runId}.json`);
  logLine("RESULTADO: PASS — restauración sintética verificada");
} finally {
  if (process.env.KEEP !== "1") {
    for (const container of [sourceContainer, targetContainer]) {
      try { docker("rm", "-f", container); } catch {}
    }
    rmSync(work, { recursive: true, force: true });
  }
}
