import { ID_DOC_TYPE_LABELS, RELATED_ROLE_LABELS, RISK_LEVEL_LABELS, isIdDocType, isRiskLevel } from "@/lib/kyc";

// Historial de versiones de la ficha «Conozca su Cliente» (Norma DGII 02-2018, art. 33: conservar 10 años los
// registros de la debida diligencia). Cada versión es una copia completa de la ficha; aquí se comparan dos copias
// seguidas para mostrar qué cambió.

export const KYC_VERSION_EVENTS = [
  "initial",
  "profile_saved",
  "person_added",
  "person_removed",
  "pep_approved",
  "risk_override",
  "reviewed"
] as const;

export type KycVersionEvent = (typeof KYC_VERSION_EVENTS)[number];

export const KYC_EVENT_LABELS: Record<KycVersionEvent, string> = {
  initial: "Estado al activar el historial",
  profile_saved: "Ficha guardada",
  person_added: "Persona agregada",
  person_removed: "Persona quitada",
  pep_approved: "Aprobación de la alta gerencia (PEP)",
  risk_override: "Ajuste del nivel de riesgo",
  reviewed: "Ficha revisada"
};

export function isKycVersionEvent(value: unknown): value is KycVersionEvent {
  return typeof value === "string" && (KYC_VERSION_EVENTS as readonly string[]).includes(value);
}

export interface KycSnapshotData {
  profile: Record<string, unknown>;
  nationality: string | null;
  persons: Array<Record<string, unknown>>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Lee la copia guardada. Devuelve null si no tiene la forma esperada. */
export function parseKycSnapshot(value: unknown): KycSnapshotData | null {
  if (!isRecord(value) || !isRecord(value.profile)) return null;
  const persons = Array.isArray(value.persons) ? value.persons.filter(isRecord) : [];
  return {
    profile: value.profile,
    nationality: typeof value.nationality === "string" ? value.nationality : null,
    persons
  };
}

type FieldKind = "text" | "date" | "bool" | "level" | "doctype" | "flags" | "number" | "sensitive" | "approval";

interface FieldSpec {
  key: string;
  label: string;
  kind: FieldKind;
}

const PROFILE_FIELDS: readonly FieldSpec[] = [
  { key: "id_doc_type", label: "Tipo de documento de identidad", kind: "doctype" },
  { key: "id_doc_enc", label: "Número del documento de identidad", kind: "sensitive" },
  { key: "residence_country", label: "País de residencia", kind: "text" },
  { key: "occupation", label: "Profesión u ocupación", kind: "text" },
  { key: "main_activity", label: "Actividad principal", kind: "text" },
  { key: "company_type", label: "Tipo de persona jurídica", kind: "text" },
  { key: "registry_number", label: "Registro Mercantil", kind: "text" },
  { key: "registry_jurisdiction", label: "Jurisdicción de inscripción", kind: "text" },
  { key: "purpose", label: "Propósito de la relación", kind: "text" },
  { key: "origin_of_funds", label: "Origen de los fondos", kind: "text" },
  { key: "bank_reference", label: "Información bancaria", kind: "text" },
  { key: "commercial_references", label: "Referencias comerciales", kind: "text" },
  { key: "verification_notes", label: "Evidencia de verificación", kind: "text" },
  { key: "sanctions_checked_on", label: "Verificación en listas de sanciones", kind: "date" },
  { key: "is_pep", label: "Persona expuesta políticamente (PEP)", kind: "bool" },
  { key: "pep_position", label: "Cargo del PEP", kind: "text" },
  { key: "pep_approved_at", label: "Aprobación de la alta gerencia", kind: "approval" },
  { key: "risk_flags", label: "Factores de riesgo marcados", kind: "flags" },
  { key: "risk_score", label: "Puntaje de riesgo", kind: "number" },
  { key: "risk_level", label: "Nivel de riesgo calculado", kind: "level" },
  { key: "risk_override_level", label: "Ajuste manual del nivel de riesgo", kind: "level" },
  { key: "risk_override_reason", label: "Motivo del ajuste de riesgo", kind: "text" },
  { key: "last_reviewed_on", label: "Última revisión", kind: "date" },
  { key: "next_review_on", label: "Próxima revisión", kind: "date" }
];

const PERSON_FIELDS: readonly FieldSpec[] = [
  { key: "full_name", label: "Nombre", kind: "text" },
  { key: "id_type", label: "Tipo de documento", kind: "doctype" },
  { key: "id_enc", label: "Número del documento", kind: "sensitive" },
  { key: "nationality", label: "Nacionalidad", kind: "text" },
  { key: "position", label: "Cargo", kind: "text" },
  { key: "ownership_pct", label: "Participación (%)", kind: "number" },
  { key: "is_pep", label: "PEP", kind: "bool" },
  { key: "notes", label: "Notas", kind: "text" }
];

export const EMPTY_LABEL = "vacío";

export type KycChange =
  | { kind: "changed"; label: string; from: string; to: string }
  /** El dato es sensible (documento de identidad): se avisa que cambió sin mostrar el valor. */
  | { kind: "updated"; label: string }
  | { kind: "added"; label: string; detail: string }
  | { kind: "removed"; label: string; detail: string };

export interface DiffContext {
  /** Nombre de cada factor de riesgo, por su clave. */
  factorLabels: Readonly<Record<string, string>>;
}

function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
}

function formatDateOnly(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

/** Valor comparable de un campo: lo que cambia de verdad, sin diferencias de forma. */
function comparable(spec: FieldSpec, value: unknown): string {
  if (spec.kind === "flags") return [...stringList(value)].sort().join("|");
  if (spec.kind === "approval") return isEmpty(value) ? "" : "approved";
  if (isEmpty(value)) return "";
  if (spec.kind === "bool") return value === true ? "true" : "false";
  return String(value);
}

function display(spec: FieldSpec, value: unknown, context: DiffContext): string {
  if (spec.kind === "flags") {
    const labels = stringList(value).map((key) => context.factorLabels[key] ?? key);
    return labels.length ? labels.join("; ") : "ninguno";
  }
  if (spec.kind === "approval") return isEmpty(value) ? "sin aprobar" : "aprobada";
  if (isEmpty(value)) return EMPTY_LABEL;
  if (spec.kind === "bool") return value === true ? "Sí" : "No";
  if (spec.kind === "date") return formatDateOnly(String(value));
  if (spec.kind === "level") return isRiskLevel(value) ? RISK_LEVEL_LABELS[value] : String(value);
  if (spec.kind === "doctype") return isIdDocType(value) ? ID_DOC_TYPE_LABELS[value] : String(value);
  return String(value);
}

function diffFields(
  specs: readonly FieldSpec[],
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
  context: DiffContext,
  labelPrefix = ""
): KycChange[] {
  const changes: KycChange[] = [];
  for (const spec of specs) {
    if (comparable(spec, prev[spec.key]) === comparable(spec, next[spec.key])) continue;
    const label = `${labelPrefix}${spec.label}`;
    if (spec.kind === "sensitive") {
      changes.push({ kind: "updated", label });
      continue;
    }
    changes.push({ kind: "changed", label, from: display(spec, prev[spec.key], context), to: display(spec, next[spec.key], context) });
  }
  return changes;
}

function personRoleLabel(person: Record<string, unknown>): string {
  return person.role === "representative" ? RELATED_ROLE_LABELS.representative : RELATED_ROLE_LABELS.beneficial_owner;
}

function personName(person: Record<string, unknown>): string {
  return typeof person.full_name === "string" && person.full_name ? person.full_name : "sin nombre";
}

function personDetail(person: Record<string, unknown>, withReason = false): string {
  const pct = isEmpty(person.ownership_pct) ? "" : ` · ${String(person.ownership_pct)} %`;
  const reason = withReason && !isEmpty(person.removal_reason) ? ` · motivo: ${String(person.removal_reason)}` : "";
  return `${personName(person)}${pct}${reason}`;
}

/** Las personas se retiran con fecha y motivo en vez de borrarse: siguen en la copia, marcadas como retiradas. */
function isRemoved(person: Record<string, unknown>): boolean {
  return !isEmpty(person.removed_at);
}

/**
 * Qué cambió entre dos copias seguidas de la ficha. Con `prev` nulo se compara contra una ficha vacía, salvo en la
 * copia inicial (la que se toma al activar el historial), que no es un cambio sino el punto de partida.
 */
export function diffKycSnapshots(prev: KycSnapshotData | null, next: KycSnapshotData, context: DiffContext, event?: string): KycChange[] {
  if (prev === null && event === "initial") return [];
  const before: KycSnapshotData = prev ?? { profile: {}, nationality: null, persons: [] };

  const changes: KycChange[] = [];
  if ((before.nationality ?? "") !== (next.nationality ?? "")) {
    changes.push({ kind: "changed", label: "Nacionalidad", from: before.nationality ?? EMPTY_LABEL, to: next.nationality ?? EMPTY_LABEL });
  }
  changes.push(...diffFields(PROFILE_FIELDS, before.profile, next.profile, context));

  const beforeById = new Map(before.persons.map((person) => [String(person.id), person]));
  const nextById = new Map(next.persons.map((person) => [String(person.id), person]));
  for (const person of next.persons) {
    const old = beforeById.get(String(person.id));
    if (!old) {
      if (!isRemoved(person)) changes.push({ kind: "added", label: `${personRoleLabel(person)} agregado`, detail: personDetail(person) });
    } else if (isRemoved(old)) {
      continue;
    } else if (isRemoved(person)) {
      changes.push({ kind: "removed", label: `${personRoleLabel(person)} quitado`, detail: personDetail(person, true) });
    } else {
      const prefix = `${personRoleLabel(person)} ${personName(person)}: `;
      changes.push(...diffFields(PERSON_FIELDS, old, person, context, prefix));
    }
  }
  for (const person of before.persons) {
    if (!nextById.has(String(person.id)) && !isRemoved(person)) {
      changes.push({ kind: "removed", label: `${personRoleLabel(person)} quitado`, detail: personDetail(person) });
    }
  }
  return changes;
}

export interface KycHistoryEntry {
  version: number;
  event: string;
  eventLabel: string;
  changedAt: string;
  changedByName: string | null;
  changes: KycChange[];
}

export interface KycVersionRow {
  version: number;
  event: string;
  changed_at: string;
  changed_by_name: string | null;
  snapshot: unknown;
}

/** Arma las entradas del historial. `rows` llega de la versión más nueva a la más vieja. */
export function buildKycHistory(rows: readonly KycVersionRow[], context: DiffContext, limit: number): KycHistoryEntry[] {
  return rows.slice(0, limit).map((row, index) => {
    const snapshot = parseKycSnapshot(row.snapshot);
    const older = rows[index + 1];
    const previous = older ? parseKycSnapshot(older.snapshot) : null;
    return {
      version: row.version,
      event: row.event,
      eventLabel: isKycVersionEvent(row.event) ? KYC_EVENT_LABELS[row.event] : "Cambio en la ficha",
      changedAt: row.changed_at,
      changedByName: row.changed_by_name,
      changes: snapshot ? diffKycSnapshots(previous, snapshot, context, row.event) : []
    };
  });
}
