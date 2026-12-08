import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SUGGESTED_TRANSACTION_CONCEPTS } from "@/app/(dashboard)/accounting/concepts/suggested-concepts";

const migrationPath = path.resolve(__dirname, "../../../supabase/migrations/20261208180000_seed_default_transaction_concepts.sql");

describe("conceptos iniciales de cada dealer", () => {
  it("la migración que siembra los conceptos coincide con «Cargar sugeridos»", () => {
    const sql = fs.readFileSync(migrationPath, "utf8");
    const values = sql.slice(sql.indexOf("values"), sql.indexOf(") as s(name, scope, direction)"));
    const seeded = [...values.matchAll(/\('([^']+)',\s*'(banco|caja|gasto)',\s*'(entrada|salida)'\)/g)]
      .map(([, name, scope, direction]) => ({ name, scope, direction }));

    expect(seeded.length).toBeGreaterThan(0);
    expect(seeded).toEqual(SUGGESTED_TRANSACTION_CONCEPTS.map(({ name, scope, direction }) => ({ name, scope, direction })));
  });

  it("los conceptos nacen sin cuenta contable: la siembra no inserta account_id", () => {
    const sql = fs.readFileSync(migrationPath, "utf8");
    expect(sql).toContain("insert into public.transaction_concepts (dealer_id, name, scope, direction)");
    expect(sql).not.toMatch(/insert into public\.transaction_concepts \([^)]*account_id/);
  });
});
