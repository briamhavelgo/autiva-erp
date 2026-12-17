// Registro de capacitaciones en prevención de lavado de activos. Lógica pura, sin acceso a la base de datos.
//
// Base normativa: Norma General DGII 02-2018, art. 9.
// - El sujeto obligado tiene un programa de capacitación para sus funcionarios y empleados.
// - Capacitación general por lo menos una vez al año al personal de negocios, comercial y con contacto directo con el
//   cliente (art. 9 b); capacitación especializada al oficial de cumplimiento, mínimo 12 horas al año (art. 9 c).
// - Seminarios, charlas o conferencias, dentro o fuera de la institución, sobre los temas del párrafo II.
// - Párrafo III: la información de las capacitaciones anuales queda a disposición de la DGII.
// - Párrafo IV: quien capacita es un experto acreditado: certificación, título o más de dos años de experiencia.
//
// Las horas mínimas y los roles que cuentan como personal son ajustes de cada concesionario; los valores por defecto son
// los de la Norma.

import { isValidDateOnly } from "./kyc";
import type { DailyAlert } from "./time-alerts";

export const TRAINING_KINDS = ["general", "specialized"] as const;
export type TrainingKind = (typeof TRAINING_KINDS)[number];
export const TRAINING_KIND_LABELS: Record<TrainingKind, string> = {
  general: "General para el personal",
  specialized: "Especializada del oficial de cumplimiento"
};

export const TRAINING_MODALITIES = ["seminar", "talk", "conference", "workshop", "online"] as const;
export type TrainingModality = (typeof TRAINING_MODALITIES)[number];
export const TRAINING_MODALITY_LABELS: Record<TrainingModality, string> = {
  seminar: "Seminario",
  talk: "Charla",
  conference: "Conferencia",
  workshop: "Taller",
  online: "En línea"
};

export const TRAINING_LOCATIONS = ["internal", "external"] as const;
export type TrainingLocation = (typeof TRAINING_LOCATIONS)[number];
export const TRAINING_LOCATION_LABELS: Record<TrainingLocation, string> = {
  internal: "Dentro de la empresa",
  external: "Fuera de la empresa"
};

/** Temas del párrafo II del art. 9, más «otro». */
export const TRAINING_TOPICS = [
  "risk_awareness",
  "ros",
  "kyc",
  "regulations",
  "risk_management",
  "typologies",
  "terrorism_financing",
  "other"
] as const;
export type TrainingTopic = (typeof TRAINING_TOPICS)[number];
export const TRAINING_TOPIC_LABELS: Record<TrainingTopic, string> = {
  risk_awareness: "Sensibilización sobre la gestión del riesgo de lavado y financiamiento del terrorismo",
  ros: "Importancia de los Reportes de Operaciones Sospechosas (ROS)",
  kyc: "Política de Conozca a sus Clientes y Empleados",
  regulations: "Normativas nacionales y estándares internacionales",
  risk_management: "Administración y gestión del riesgo",
  typologies: "Nuevas tipologías de lavado de activos y financiamiento del terrorismo",
  terrorism_financing: "Financiamiento del terrorismo en general",
  other: "Otro"
};

export function isTrainingKind(value: unknown): value is TrainingKind {
  return (TRAINING_KINDS as readonly unknown[]).includes(value);
}
export function isTrainingModality(value: unknown): value is TrainingModality {
  return (TRAINING_MODALITIES as readonly unknown[]).includes(value);
}
export function isTrainingLocation(value: unknown): value is TrainingLocation {
  return (TRAINING_LOCATIONS as readonly unknown[]).includes(value);
}
export function isTrainingTopic(value: unknown): value is TrainingTopic {
  return (TRAINING_TOPICS as readonly unknown[]).includes(value);
}

/** Roles que el concesionario puede marcar como personal que debe capacitarse. */
export const TRAINING_ROLE_OPTIONS = [
  { value: "owner", label: "Dueño" },
  { value: "admin", label: "Administrador" },
  { value: "manager", label: "Gerente" },
  { value: "sales", label: "Ventas" },
  { value: "finance", label: "Finanzas" },
  { value: "service", label: "Servicio" },
  { value: "mechanic", label: "Mecánico" },
  { value: "viewer", label: "Solo lectura" }
] as const;
export const DEFAULT_TRAINING_STAFF_ROLES: readonly string[] = ["owner", "admin", "manager", "sales", "finance", "service"];

export function trainingRoleLabel(role: string): string {
  return TRAINING_ROLE_OPTIONS.find((option) => option.value === role)?.label ?? role;
}

// ------------------------------- ajustes -------------------------------

export const MIN_TRAINING_OFFICER_HOURS = 12;
export const MIN_TRAINING_GENERAL_SESSIONS = 1;

export interface TrainingSettings {
  officerMinHours: number;
  generalMinPerYear: number;
  staffRoles: string[];
}

export function defaultTrainingSettings(): TrainingSettings {
  return { officerMinHours: MIN_TRAINING_OFFICER_HOURS, generalMinPerYear: MIN_TRAINING_GENERAL_SESSIONS, staffRoles: [...DEFAULT_TRAINING_STAFF_ROLES] };
}

/** Los ajustes guardados antes de la validación no pueden reducir el mínimo efectivo. */
export function effectiveTrainingSettings(settings: TrainingSettings): TrainingSettings {
  return {
    ...settings,
    officerMinHours: Math.max(MIN_TRAINING_OFFICER_HOURS, settings.officerMinHours),
    generalMinPerYear: Math.max(MIN_TRAINING_GENERAL_SESSIONS, settings.generalMinPerYear)
  };
}

/** Valida el formulario de ajustes de capacitación. */
export function parseTrainingSettings(fields: { officerMinHours: string | null; generalMinPerYear: string | null; staffRoles: readonly string[] }): { value: TrainingSettings } | { error: string } {
  const hoursText = (fields.officerMinHours ?? "").trim().replace(",", ".");
  const hours = hoursText ? Number(hoursText) : Number.NaN;
  if (!Number.isFinite(hours) || hours < MIN_TRAINING_OFFICER_HOURS || hours > 200) return { error: "Las horas anuales del oficial deben estar entre 12 y 200" };
  if (Math.round(hours * 10) / 10 !== hours) return { error: "Las horas anuales del oficial admiten un solo decimal" };
  const generalText = (fields.generalMinPerYear ?? "").trim();
  const general = generalText ? Number(generalText) : Number.NaN;
  if (!Number.isInteger(general) || general < MIN_TRAINING_GENERAL_SESSIONS || general > 12) return { error: "Las capacitaciones generales al año deben ser un entero de 1 a 12" };
  const validRoles = new Set<string>(TRAINING_ROLE_OPTIONS.map((option) => option.value));
  const roles = [...new Set(fields.staffRoles)].filter((role) => validRoles.has(role));
  return { value: { officerMinHours: hours, generalMinPerYear: general, staffRoles: roles } };
}

// ------------------------------- registro -------------------------------

export interface TrainingFields {
  heldOn: string | null;
  topic: string | null;
  kind: string | null;
  modality: string | null;
  location: string | null;
  hours: string | null;
  trainerName: string | null;
  trainerCredential: string | null;
  topics: readonly string[];
  notes: string | null;
  attendeeProfileIds: readonly string[];
  /** Un nombre por línea: personas que asistieron y no son usuarias del sistema. */
  attendeeNames: string | null;
}

export interface TrainingInput {
  heldOn: string;
  topic: string;
  kind: TrainingKind;
  modality: TrainingModality;
  location: TrainingLocation;
  hours: number;
  trainerName: string;
  trainerCredential: string;
  topics: TrainingTopic[];
  notes: string | null;
  attendeeProfileIds: string[];
  attendeeNames: string[];
}

/** Primer año en que rige la Norma General 02-2018: no se registran capacitaciones anteriores. */
export const TRAINING_FIRST_YEAR = 2018;
export const MAX_NAMED_ATTENDEES = 60;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function clean(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

export function parseTrainingInput(fields: TrainingFields, today: string): { value: TrainingInput } | { error: string } {
  const heldOn = clean(fields.heldOn);
  if (!isValidDateOnly(heldOn)) return { error: "La fecha de la capacitación no es válida" };
  if (heldOn > today) return { error: "La fecha de la capacitación no puede ser futura: regístrala cuando se dé" };
  if (Number(heldOn.slice(0, 4)) < TRAINING_FIRST_YEAR) return { error: `No se registran capacitaciones anteriores a ${TRAINING_FIRST_YEAR}` };

  const topic = clean(fields.topic);
  if (topic.length < 3 || topic.length > 200) return { error: "El tema debe tener entre 3 y 200 caracteres" };
  if (!isTrainingKind(fields.kind)) return { error: "Elige si es una capacitación general o especializada del oficial" };
  if (!isTrainingModality(fields.modality)) return { error: "Elige la modalidad de la capacitación" };
  if (!isTrainingLocation(fields.location)) return { error: "Indica si se dio dentro o fuera de la empresa" };

  const hours = Number(clean(fields.hours).replace(",", "."));
  if (!Number.isFinite(hours) || hours <= 0 || hours > 99) return { error: "Las horas deben ser mayores que 0 y no pasar de 99" };
  if (Math.round(hours * 10) / 10 !== hours) return { error: "Las horas admiten un solo decimal" };

  const trainerName = clean(fields.trainerName);
  if (trainerName.length < 2 || trainerName.length > 160) return { error: "El nombre del capacitador debe tener entre 2 y 160 caracteres" };
  const trainerCredential = clean(fields.trainerCredential);
  if (trainerCredential.length < 3 || trainerCredential.length > 300) {
    return { error: "Indica la certificación, el título o la experiencia que acredita al capacitador (3 a 300 caracteres)" };
  }

  const topics = [...new Set(fields.topics)].filter(isTrainingTopic);
  const notes = clean(fields.notes);
  if (notes && (notes.length < 2 || notes.length > 500)) return { error: "Las notas deben tener entre 2 y 500 caracteres" };

  const profileIds: string[] = [];
  for (const id of fields.attendeeProfileIds) {
    if (!UUID.test(id)) return { error: "Uno de los asistentes no es válido" };
    const lower = id.toLowerCase();
    if (!profileIds.includes(lower)) profileIds.push(lower);
  }
  const names: string[] = [];
  for (const line of (fields.attendeeNames ?? "").split(/\r?\n/)) {
    const name = clean(line);
    if (!name) continue;
    if (name.length < 2 || name.length > 160) return { error: "Cada nombre de asistente debe tener entre 2 y 160 caracteres" };
    if (!names.some((existing) => existing.toLowerCase() === name.toLowerCase())) names.push(name);
  }
  if (names.length > MAX_NAMED_ATTENDEES) return { error: `Se admiten hasta ${MAX_NAMED_ATTENDEES} asistentes sin usuario por capacitación` };
  if (profileIds.length + names.length === 0) return { error: "Indica quiénes asistieron" };

  return {
    value: {
      heldOn,
      topic,
      kind: fields.kind,
      modality: fields.modality,
      location: fields.location,
      hours,
      trainerName,
      trainerCredential,
      topics,
      notes: notes || null,
      attendeeProfileIds: profileIds,
      attendeeNames: names
    }
  };
}

export function parseTrainingRemovalReason(value: string | null | undefined): { value: string } | { error: string } {
  const reason = clean(value);
  if (reason.length < 5 || reason.length > 300) return { error: "El motivo debe tener entre 5 y 300 caracteres" };
  return { value: reason };
}

// ------------------------------- estado anual -------------------------------

export interface TrainingSession {
  id: string;
  heldOn: string;
  kind: TrainingKind;
  hours: number;
  /** Usuarios que asistieron. Las personas sin usuario no entran al cálculo del personal. */
  attendeeProfileIds: readonly string[];
}

export interface TrainingPerson {
  id: string;
  fullName: string;
  role: string;
}

export interface TrainingStatusInput {
  year: number;
  /** Capacitaciones vigentes (las quitadas ya vienen descartadas). */
  sessions: readonly TrainingSession[];
  /** Personal activo del concesionario. */
  personnel: readonly TrainingPerson[];
  officerProfileId: string | null;
  settings: TrainingSettings;
}

export interface StaffTrainingRow {
  id: string;
  fullName: string;
  role: string;
  /** Capacitaciones generales del año a las que asistió. */
  generalCount: number;
  required: number;
  ok: boolean;
}

export interface TrainingStatus {
  year: number;
  officer: {
    designated: boolean;
    profileId: string | null;
    fullName: string | null;
    /** Horas de capacitación especializada del año. */
    hours: number;
    minHours: number;
    ok: boolean;
  };
  staff: StaffTrainingRow[];
  staffCovered: number;
  staffTotal: number;
  /** El oficial y todo el personal cumplieron el año. */
  complete: boolean;
}

function inYear(date: string, year: number): boolean {
  return date.startsWith(`${year}-`);
}

function roundHours(value: number): number {
  return Math.round(value * 10) / 10;
}

export function computeTrainingStatus(input: TrainingStatusInput): TrainingStatus {
  const sessions = input.sessions.filter((session) => inYear(session.heldOn, input.year));
  const officer = input.officerProfileId ? input.personnel.find((person) => person.id === input.officerProfileId) ?? null : null;
  const officerHours = officer
    ? roundHours(sessions.filter((session) => session.kind === "specialized" && session.attendeeProfileIds.includes(officer.id)).reduce((sum, session) => sum + session.hours, 0))
    : 0;

  const settings = effectiveTrainingSettings(input.settings);
  const roles = new Set(settings.staffRoles);
  const required = settings.generalMinPerYear;
  const staff = input.personnel
    .filter((person) => roles.has(person.role))
    .map((person): StaffTrainingRow => {
      const generalCount = sessions.filter((session) => session.kind === "general" && session.attendeeProfileIds.includes(person.id)).length;
      return { id: person.id, fullName: person.fullName, role: person.role, generalCount, required, ok: generalCount >= required };
    })
    .sort((a, b) => Number(a.ok) - Number(b.ok) || a.fullName.localeCompare(b.fullName, "es"));
  const staffCovered = staff.filter((row) => row.ok).length;

  const officerOk = officer !== null && officerHours >= settings.officerMinHours;
  return {
    year: input.year,
    officer: {
      designated: Boolean(officer),
      profileId: officer?.id ?? null,
      fullName: officer?.fullName ?? null,
      hours: officerHours,
      minHours: settings.officerMinHours,
      ok: officerOk
    },
    staff,
    staffCovered,
    staffTotal: staff.length,
    complete: officerOk && staffCovered === staff.length
  };
}

// ------------------------------- avisos -------------------------------

/** Desde este mes (octubre) el sistema recuerda lo que falte para cerrar el año. */
export const TRAINING_REMINDER_FROM_MONTH = 10;

export function formatHours(value: number): string {
  return `${new Intl.NumberFormat("es-DO", { maximumFractionDigits: 1 }).format(value)} h`;
}

/**
 * Un aviso al mes (octubre, noviembre y diciembre) mientras al oficial o al personal les falte la capacitación del año.
 * El aviso no nombra a nadie: resume cuántas personas faltan y cuántas horas le faltan al oficial.
 */
export function buildTrainingAlerts(status: TrainingStatus, today: string): DailyAlert[] {
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(today);
  if (!match) return [];
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (status.year !== year || month < TRAINING_REMINDER_FROM_MONTH) return [];

  const parts: string[] = [];
  const missingStaff = status.staffTotal - status.staffCovered;
  if (missingStaff > 0) parts.push(`${missingStaff === 1 ? "1 persona del personal" : `${missingStaff} personas del personal`} sin la capacitación general`);
  if (!status.officer.designated) {
    parts.push("no se pueden verificar las horas de capacitación especializada sin un oficial vinculado a un usuario activo");
  } else if (!status.officer.ok) {
    parts.push(`al oficial de cumplimiento le faltan ${formatHours(Math.max(0, roundHours(status.officer.minHours - status.officer.hours)))} de capacitación especializada`);
  }
  if (parts.length === 0) return [];

  return [
    {
      type: "training_year_pending",
      title: `Capacitación anual pendiente (${year})`,
      body: `Para cerrar ${year}: ${parts.join("; ")}. Revisa el estado en Cumplimiento (Norma 02-2018, art. 9).`,
      link: "/compliance/training",
      app: "erp",
      dedupe_key: `training-year:${year}:${String(month).padStart(2, "0")}`
    }
  ];
}
