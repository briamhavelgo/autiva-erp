import type { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { chunks } from "@/lib/chunks";
import {
  computeTrainingStatus,
  defaultTrainingSettings,
  effectiveTrainingSettings,
  isTrainingKind,
  isTrainingLocation,
  isTrainingModality,
  isTrainingTopic,
  type TrainingKind,
  type TrainingLocation,
  type TrainingModality,
  type TrainingPerson,
  type TrainingSettings,
  type TrainingStatus,
  type TrainingTopic
} from "@/lib/compliance-training";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export interface TrainingAttendee {
  /** Usuario del sistema, o `null` si es una persona sin usuario. */
  profileId: string | null;
  name: string;
}

export interface TrainingRecord {
  id: string;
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
  attendees: TrainingAttendee[];
  removedAt: string | null;
  removalReason: string | null;
}

export async function loadTrainingSettings(admin: AdminClient, dealerId: string): Promise<TrainingSettings> {
  const { data, error } = await admin
    .from("dealer_compliance_settings")
    .select("training_officer_min_hours, training_general_min_per_year, training_staff_roles")
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return defaultTrainingSettings();
  return effectiveTrainingSettings({
    officerMinHours: Number(data.training_officer_min_hours),
    generalMinPerYear: data.training_general_min_per_year,
    staffRoles: data.training_staff_roles
  });
}

/** Personal activo del concesionario. */
export async function loadTrainingPersonnel(admin: AdminClient, dealerId: string): Promise<TrainingPerson[]> {
  const { data, error } = await admin.from("profiles").select("id, full_name, role").eq("dealer_id", dealerId).eq("is_active", true).order("full_name");
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({ id: row.id, fullName: row.full_name, role: row.role }));
}

/** Capacitaciones de un año (vigentes y quitadas), de la más reciente a la más antigua, con sus asistentes. */
export async function loadTrainingRecords(admin: AdminClient, dealerId: string, year: number): Promise<TrainingRecord[]> {
  const { data, error } = await admin
    .from("compliance_trainings")
    .select("id, held_on, topic, kind, modality, location, hours, trainer_name, trainer_credential, topics, notes, removed_at, removal_reason")
    .eq("dealer_id", dealerId)
    .gte("held_on", `${year}-01-01`)
    .lte("held_on", `${year}-12-31`)
    .order("held_on", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  const rows = data ?? [];

  const attendees = new Map<string, TrainingAttendee[]>();
  for (const part of chunks(rows.map((row) => row.id))) {
    const { data: attendeeRows, error: attendeeError } = await admin
      .from("compliance_training_attendees")
      .select("training_id, profile_id, attendee_name")
      .eq("dealer_id", dealerId)
      .in("training_id", part)
      .order("attendee_name");
    if (attendeeError) throw new Error(attendeeError.message);
    for (const row of attendeeRows ?? []) {
      const list = attendees.get(row.training_id) ?? [];
      list.push({ profileId: row.profile_id, name: row.attendee_name });
      attendees.set(row.training_id, list);
    }
  }

  const records: TrainingRecord[] = [];
  for (const row of rows) {
    if (!isTrainingKind(row.kind) || !isTrainingModality(row.modality) || !isTrainingLocation(row.location)) continue;
    records.push({
      id: row.id,
      heldOn: row.held_on,
      topic: row.topic,
      kind: row.kind,
      modality: row.modality,
      location: row.location,
      hours: Number(row.hours),
      trainerName: row.trainer_name,
      trainerCredential: row.trainer_credential,
      topics: row.topics.filter(isTrainingTopic),
      notes: row.notes,
      attendees: attendees.get(row.id) ?? [],
      removedAt: row.removed_at,
      removalReason: row.removal_reason
    });
  }
  return records;
}

export interface TrainingOverview {
  settings: TrainingSettings;
  records: TrainingRecord[];
  personnel: TrainingPerson[];
  status: TrainingStatus;
}

/** Todo lo que necesita la pantalla de capacitaciones de un año. */
export async function loadTrainingOverview(admin: AdminClient, dealerId: string, year: number): Promise<TrainingOverview> {
  const [settings, records, personnel, officerResult] = await Promise.all([
    loadTrainingSettings(admin, dealerId),
    loadTrainingRecords(admin, dealerId, year),
    loadTrainingPersonnel(admin, dealerId),
    admin.from("dealer_compliance_settings").select("officer_profile_id").eq("dealer_id", dealerId).maybeSingle()
  ]);
  if (officerResult.error) throw new Error(officerResult.error.message);
  return { settings, records, personnel, status: statusFromRecords(year, records, personnel, officerResult.data?.officer_profile_id ?? null, settings) };
}

export function statusFromRecords(year: number, records: readonly TrainingRecord[], personnel: readonly TrainingPerson[], officerProfileId: string | null, settings: TrainingSettings): TrainingStatus {
  return computeTrainingStatus({
    year,
    sessions: records
      .filter((record) => record.removedAt === null)
      .map((record) => ({
        id: record.id,
        heldOn: record.heldOn,
        kind: record.kind,
        hours: record.hours,
        attendeeProfileIds: record.attendees.map((attendee) => attendee.profileId).filter((id): id is string => id !== null)
      })),
    personnel,
    officerProfileId,
    settings
  });
}

/** Estado del año para los avisos diarios. */
export async function loadTrainingStatus(admin: AdminClient, dealerId: string, year: number): Promise<TrainingStatus> {
  return (await loadTrainingOverview(admin, dealerId, year)).status;
}
