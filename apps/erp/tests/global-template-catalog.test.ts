import { describe, expect, it } from "vitest";
import { GLOBAL_DOCUMENT_CATALOG } from "@/lib/document-process-rules";
import { CATALOG_CHANGE_NOTE, loadGlobalTemplateCatalog } from "@/lib/global-template-catalog";

type Row = Record<string, unknown>;

/** Base en memoria con la parte de PostgREST/Storage que usa el cargador. */
function createFakeAdmin(options: { failUploadFor?: string } = {}) {
  const tables: Record<string, Row[]> = { document_templates: [], document_template_versions: [] };
  const uploads = new Map<string, number>();
  const approvals: { versionId: string; actorId: string; effectiveFrom: string }[] = [];
  let nextId = 1;

  function query(table: string) {
    const filters: ((row: Row) => boolean)[] = [];
    let op: "select" | "insert" | "delete" | "update" = "select";
    let payload: Row | null = null;
    let order: { column: string; ascending: boolean } | null = null;
    let max = Infinity;

    const run = () => {
      if (op === "insert") {
        const row = { id: `id-${nextId++}`, ...payload } as Row;
        tables[table]!.push(row);
        return [row];
      }
      let rows = tables[table]!.filter((row) => filters.every((f) => f(row)));
      if (op === "update") {
        for (const row of rows) Object.assign(row, payload);
        return rows;
      }
      if (op === "delete") {
        tables[table] = tables[table]!.filter((row) => !rows.includes(row));
        return rows;
      }
      if (order) {
        const { column, ascending } = order;
        rows = [...rows].sort((a, b) => (Number(a[column]) - Number(b[column])) * (ascending ? 1 : -1));
      }
      return rows.slice(0, max);
    };

    const builder = {
      select: () => builder,
      insert: (row: Row) => {
        op = "insert";
        payload = row;
        return builder;
      },
      update: (values: Row) => {
        op = "update";
        payload = values;
        return builder;
      },
      delete: () => {
        op = "delete";
        return builder;
      },
      eq: (column: string, value: unknown) => {
        filters.push((row) => row[column] === value);
        return builder;
      },
      is: (column: string, value: unknown) => {
        filters.push((row) => (row[column] ?? null) === value);
        return builder;
      },
      order: (column: string, opts: { ascending: boolean }) => {
        order = { column, ascending: opts.ascending };
        return builder;
      },
      limit: (n: number) => {
        max = n;
        return builder;
      },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      single: async () => {
        const row = run()[0];
        return row ? { data: row, error: null } : { data: null, error: { message: "sin filas" } };
      },
      then: (resolve: (value: { data: Row[]; error: null }) => unknown) => resolve({ data: run(), error: null })
    };
    return builder;
  }

  const admin = {
    from: (table: string) => query(table),
    rpc: async (name: string, args: { p_version_id: string; p_actor_id: string; p_effective_from: string }) => {
      if (name !== "admin_approve_global_template_version") return { data: null, error: { message: `rpc inesperado ${name}` } };
      const version = tables.document_template_versions!.find((row) => row.id === args.p_version_id);
      if (!version) return { data: null, error: { message: "Versión global no encontrada." } };
      version.status = "approved";
      version.effective_from = args.p_effective_from;
      const template = tables.document_templates!.find((row) => row.id === version.template_id);
      if (template) template.status = "active";
      approvals.push({ versionId: args.p_version_id, actorId: args.p_actor_id, effectiveFrom: args.p_effective_from });
      return { data: args.p_version_id, error: null };
    },
    storage: {
      from: () => ({
        upload: async (storagePath: string, buffer: Buffer) => {
          if (options.failUploadFor && storagePath.includes(`/${options.failUploadFor}/`)) {
            return { error: { message: "Storage caído" } };
          }
          uploads.set(storagePath, buffer.length);
          return { error: null };
        },
        remove: async (paths: string[]) => {
          for (const p of paths) uploads.delete(p);
          return { error: null };
        }
      })
    }
  };

  return { admin: admin as never, tables, uploads, approvals };
}

const ACTOR = "00000000-0000-0000-0000-0000000000aa";
const EFFECTIVE = "2026-12-14";
const generableWithSource = GLOBAL_DOCUMENT_CATALOG.filter((def) => def.fulfillmentMode === "generable" && def.fileName);
const withoutSource = GLOBAL_DOCUMENT_CATALOG.length - generableWithSource.length;

describe("loadGlobalTemplateCatalog", () => {
  it("en una base vacía registra todo el catálogo y aprueba las versiones generables", async () => {
    const fake = createFakeAdmin();
    const result = await loadGlobalTemplateCatalog({ admin: fake.admin, actorId: ACTOR, effectiveFrom: EFFECTIVE });

    expect(result.errors).toEqual([]);
    expect(result.templatesCreated).toBe(GLOBAL_DOCUMENT_CATALOG.length);
    expect(result.versionsApproved).toBe(generableWithSource.length);
    expect(result.alreadyApproved).toBe(0);
    expect(result.withoutSource).toBe(withoutSource);

    expect(fake.tables.document_templates).toHaveLength(GLOBAL_DOCUMENT_CATALOG.length);
    expect(fake.tables.document_templates!.every((row) => row.scope === "global" && row.dealer_id === null)).toBe(true);
    expect(fake.tables.document_template_versions).toHaveLength(generableWithSource.length);
    expect(fake.tables.document_template_versions!.every((row) => row.status === "approved" && row.dealer_id === null)).toBe(true);
    expect(fake.tables.document_template_versions!.every((row) => /^[0-9a-f]{64}$/.test(String(row.sha256)))).toBe(true);
    expect(fake.uploads.size).toBe(generableWithSource.length);
    expect(fake.approvals.every((a) => a.actorId === ACTOR && a.effectiveFrom === EFFECTIVE)).toBe(true);
  });

  it("es idempotente: repetirla no duplica plantillas ni versiones", async () => {
    const fake = createFakeAdmin();
    await loadGlobalTemplateCatalog({ admin: fake.admin, actorId: ACTOR, effectiveFrom: EFFECTIVE });
    const second = await loadGlobalTemplateCatalog({ admin: fake.admin, actorId: ACTOR, effectiveFrom: EFFECTIVE });

    expect(second.errors).toEqual([]);
    expect(second.templatesCreated).toBe(0);
    expect(second.versionsApproved).toBe(0);
    expect(second.alreadyApproved).toBe(generableWithSource.length);
    expect(fake.tables.document_templates).toHaveLength(GLOBAL_DOCUMENT_CATALOG.length);
    expect(fake.tables.document_template_versions).toHaveLength(generableWithSource.length);
  });

  it("no toca una plantilla que ya tiene una versión aprobada", async () => {
    const fake = createFakeAdmin();
    const target = generableWithSource[0]!;
    fake.tables.document_templates!.push({ id: "tpl-existente", scope: "global", dealer_id: null, code: target.code, status: "active" });
    fake.tables.document_template_versions!.push({
      id: "ver-existente",
      dealer_id: null,
      template_id: "tpl-existente",
      version_no: 3,
      status: "approved",
      retired_at: null,
      file_path: "global/templates/manual/v3.md"
    });

    const result = await loadGlobalTemplateCatalog({ admin: fake.admin, actorId: ACTOR, effectiveFrom: EFFECTIVE });

    expect(result.alreadyApproved).toBe(1);
    expect(result.templatesCreated).toBe(GLOBAL_DOCUMENT_CATALOG.length - 1);
    const versionsOfTarget = fake.tables.document_template_versions!.filter((row) => row.template_id === "tpl-existente");
    expect(versionsOfTarget).toHaveLength(1);
    expect(versionsOfTarget[0]!.file_path).toBe("global/templates/manual/v3.md");
  });

  it("actualiza el modo de una plantilla ya registrada cuando el catálogo lo cambió", async () => {
    const fake = createFakeAdmin();
    const target = generableWithSource[0]!;
    fake.tables.document_templates!.push({
      id: "tpl-pendiente",
      scope: "global",
      dealer_id: null,
      code: target.code,
      status: "draft",
      fulfillment_mode: "pending_content"
    });

    const result = await loadGlobalTemplateCatalog({ admin: fake.admin, actorId: ACTOR, effectiveFrom: EFFECTIVE });

    expect(result.errors).toEqual([]);
    expect(result.templatesUpdated).toBe(1);
    expect(fake.tables.document_templates!.find((row) => row.id === "tpl-pendiente")!.fulfillment_mode).toBe("generable");
    const created = fake.tables.document_template_versions!.find((row) => row.template_id === "tpl-pendiente" && row.status === "approved");
    expect(created).toBeDefined();
  });

  it("si una versión anterior quedó retirada, la nueva toma el siguiente número", async () => {
    const fake = createFakeAdmin();
    const target = generableWithSource[0]!;
    fake.tables.document_templates!.push({ id: "tpl-retirada", scope: "global", dealer_id: null, code: target.code, status: "draft" });
    fake.tables.document_template_versions!.push({
      id: "ver-retirada",
      dealer_id: null,
      template_id: "tpl-retirada",
      version_no: 1,
      status: "retired",
      retired_at: "2026-12-01T00:00:00Z"
    });

    const result = await loadGlobalTemplateCatalog({ admin: fake.admin, actorId: ACTOR, effectiveFrom: EFFECTIVE });

    expect(result.errors).toEqual([]);
    const created = fake.tables.document_template_versions!.find((row) => row.template_id === "tpl-retirada" && row.status === "approved");
    expect(created?.version_no).toBe(2);
    expect(created?.file_path).toBe(`global/templates/${target.code}/v2.md`);
  });

  it("no borra un borrador subido a mano: salta esa plantilla, la informa y sigue con las demás", async () => {
    const fake = createFakeAdmin();
    const target = generableWithSource[0]!;
    fake.tables.document_templates!.push({ id: "tpl-manual", scope: "global", dealer_id: null, code: target.code, status: "draft" });
    fake.tables.document_template_versions!.push({
      id: "ver-manual",
      dealer_id: null,
      template_id: "tpl-manual",
      version_no: 1,
      status: "draft",
      retired_at: null,
      file_path: "global/templates/tpl-manual/v1-contrato.docx",
      change_note: "Ajuste legal pendiente de aprobar"
    });
    fake.uploads.set("global/templates/tpl-manual/v1-contrato.docx", 10);

    const result = await loadGlobalTemplateCatalog({ admin: fake.admin, actorId: ACTOR, effectiveFrom: EFFECTIVE });

    expect(result.errors).toEqual([]);
    expect(result.skippedManualDrafts).toEqual([target.code]);
    expect(result.versionsApproved).toBe(generableWithSource.length - 1);
    const versionsOfTarget = fake.tables.document_template_versions!.filter((row) => row.template_id === "tpl-manual");
    expect(versionsOfTarget).toHaveLength(1);
    expect(versionsOfTarget[0]!.id).toBe("ver-manual");
    expect(versionsOfTarget[0]!.status).toBe("draft");
    expect(fake.uploads.has("global/templates/tpl-manual/v1-contrato.docx")).toBe(true);
  });

  it("reemplaza el borrador de una carga interrumpida y borra su archivo huérfano", async () => {
    const fake = createFakeAdmin();
    const target = generableWithSource[0]!;
    fake.tables.document_templates!.push({ id: "tpl-interrumpida", scope: "global", dealer_id: null, code: target.code, status: "draft" });
    fake.tables.document_template_versions!.push({
      id: "ver-interrumpida",
      dealer_id: null,
      template_id: "tpl-interrumpida",
      version_no: 1,
      status: "draft",
      retired_at: null,
      file_path: "global/templates/huerfano/v1-previo.md",
      change_note: CATALOG_CHANGE_NOTE
    });
    fake.uploads.set("global/templates/huerfano/v1-previo.md", 10);

    const result = await loadGlobalTemplateCatalog({ admin: fake.admin, actorId: ACTOR, effectiveFrom: EFFECTIVE });

    expect(result.errors).toEqual([]);
    expect(result.skippedManualDrafts).toEqual([]);
    expect(result.versionsApproved).toBe(generableWithSource.length);
    expect(fake.tables.document_template_versions!.some((row) => row.id === "ver-interrumpida")).toBe(false);
    expect(fake.uploads.has("global/templates/huerfano/v1-previo.md")).toBe(false);
    const created = fake.tables.document_template_versions!.find((row) => row.template_id === "tpl-interrumpida");
    expect(created?.status).toBe("approved");
    expect(created?.version_no).toBe(1);
  });

  it("una falla en una plantilla no detiene las demás y se informa por código", async () => {
    const broken = generableWithSource[1]!;
    const fake = createFakeAdmin({ failUploadFor: broken.code });
    const result = await loadGlobalTemplateCatalog({ admin: fake.admin, actorId: ACTOR, effectiveFrom: EFFECTIVE });

    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]!.code).toBe(broken.code);
    expect(result.errors[0]!.message).toContain("Storage caído");
    expect(result.versionsApproved).toBe(generableWithSource.length - 1);
    expect(fake.tables.document_template_versions!.some((row) => row.template_id && fake.tables.document_templates!.find((t) => t.id === row.template_id)?.code === broken.code)).toBe(false);
  });
});
