import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(__dirname, "../../..");

const FORBIDDEN_PII_PATTERNS = [
  /RADHAMES/i,
  /MANZANILLO DECENA/i,
  /SORAINI/i,
  /WANDA OVALLE/i,
  /JACQUELIN TEJADA/i,
  /ELIZABETH ABREU/i,
  /MANUEL DE JESUS HERRERA/i,
  /EL TANQUE MOTORS/i,
  /ALFA GLOBAL/i,
  /KM8K12AA0LU438454/i,
  /3N1CP5BVO/i,
  /5NMS33AD9LH236279/i,
  /KNDPM36AC2M7916334/i,
  /024-0016944-3/,
  /402-2704611-3/,
  /031-0575555-1/,
  /028-0088542-4/,
  /094-0015603-1/,
  /026-0143633-6/,
  /402-2455764-1/,
  /402-2512068-8/,
  /028-0036163-2/,
  /028-0046294-3/,
  /028-0075069-3/,
  /028-0093540-1/,
  /028-0098158-7/,
  /402-2751155-3/,
  /103-0007084-3/,
  /YENDRY/i,
  /GREGORY ANDRES/i,
  /JOSE DAVID BONILLA/i,
  /FELIX BAUDILIO/i,
  /BAUTISTA MONI/i,
  /GUERRERO MEJIA/i,
  /ROLFFOT/i,
  /FRANCO AQUINO/i,
  /RAMOS CEDENO/i,
  /HA25V745716/i,
  /M700A-0116148/i,
  /DE3FS18510/i,
  /KNMAT2MT1LP507383/i,
  /1-30-71999-3/,
  /1-19-01759-2/,
  /768587156/,
  /11421000000656/,
  /21422020002562/
];

interface FichaModel {
  code: string;
  status: string;
  source_path: string | null;
  variables: string[];
}

describe("clean document templates (#38-#47)", () => {
  it("keeps all approved clean templates free of real PII and synchronized with fichas-modelos.json", () => {
    const jsonPath = path.join(repoRoot, "docs/evidencias/backlog-29-32/fichas-modelos.json");
    const parsed = JSON.parse(fs.readFileSync(jsonPath, "utf8")) as { models: FichaModel[] };

    const approvedModels = parsed.models.filter((m) => m.status === "approved" && m.source_path);
    expect(approvedModels.length).toBe(22);
    expect(parsed.models.filter((m) => m.status === "draft").length).toBe(0);

    for (const model of approvedModels) {
      const fullPath = path.join(repoRoot, model.source_path!);
      expect(fs.existsSync(fullPath), `${model.source_path} must exist`).toBe(true);

      const content = fs.readFileSync(fullPath, "utf8");
      for (const pattern of FORBIDDEN_PII_PATTERNS) {
        expect(content, `${model.code} leaked PII matching ${pattern}`).not.toMatch(pattern);
      }

      const placeholders = Array.from(new Set(Array.from(content.matchAll(/\{\{([a-z0-9_]+)\}\}/g), (m) => m[1]))).sort();
      expect([...model.variables].sort()).toEqual(placeholders);
    }
  });
});
