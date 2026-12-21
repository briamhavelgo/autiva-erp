"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { revalidateVehicle } from "@/lib/vehicle-revalidation";
import {
  EXIT_EVIDENCE_BUCKET, EXIT_EVIDENCE_PHASE_LABELS, exitEvidencePath, isExitEvidencePhase, validateExitEvidenceBatch,
  type ExitEvidenceFile
} from "@/lib/vehicle-exit-evidences";

async function removeObjects(paths: string[]) {
  if (paths.length === 0) return;
  try {
    await createSupabaseAdminClient().storage.from(EXIT_EVIDENCE_BUCKET).remove(paths);
  } catch {
    // La limpieza no debe ocultar el resultado de la acción principal.
  }
}

/**
 * Agrega fotos de la salida o del regreso de un conduce. Cada foto se valida (tipo, tamaño y firma real), se sube al
 * bucket privado y se registra en `vehicle_exit_evidences`; si algo falla se borran los archivos ya subidos.
 * Las fotos de regreso solo se aceptan cuando el vehículo ya regresó, y un conduce anulado no admite fotos.
 */
export const uploadExitEvidencesAction = withPermission("inventory.exits", async (formData: FormData, dealerId: string) => {
  const exitId = String(formData.get("exit_id") ?? "");
  if (!z.uuid().safeParse(exitId).success) return { error: "Conduce inválido" };
  const phase = String(formData.get("phase") ?? "");
  if (!isExitEvidencePhase(phase)) return { error: "Indica si las fotos son de la salida o del regreso" };
  const noteRaw = String(formData.get("note") ?? "").trim();
  if (noteRaw.length > 300) return { error: "La nota no puede superar 300 caracteres" };

  const picked = formData.getAll("files").filter((value): value is File => value instanceof File && value.size > 0);
  const files: ExitEvidenceFile[] = [];
  for (const file of picked) {
    files.push({ name: file.name, type: file.type, size: file.size, bytes: new Uint8Array(await file.arrayBuffer()) });
  }

  const supabase = await createSupabaseServerClient();
  const { data: exit } = await supabase
    .from("vehicle_exits")
    .select("id, vehicle_id, conduce_no, returned_at, voided_at")
    .eq("id", exitId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!exit) return { error: "Conduce no encontrado" };
  if (exit.voided_at) return { error: "El conduce está anulado y no admite fotos." };
  if (phase === "return" && !exit.returned_at) return { error: "Las fotos de regreso se agregan cuando el vehículo ya regresó." };

  const { count, error: countError } = await supabase
    .from("vehicle_exit_evidences")
    .select("id", { count: "exact", head: true })
    .eq("dealer_id", dealerId)
    .eq("exit_id", exitId)
    .eq("phase", phase);
  if (countError) return { error: "No se pudieron contar las fotos del conduce." };

  const invalid = validateExitEvidenceBatch(files, count ?? 0);
  if (invalid) return { error: invalid };

  const uploaded: { path: string; file: ExitEvidenceFile }[] = [];
  for (const file of files) {
    const path = exitEvidencePath(dealerId, exitId, randomUUID(), file.name);
    const { error: uploadError } = await supabase.storage.from(EXIT_EVIDENCE_BUCKET).upload(path, file.bytes, { contentType: file.type, upsert: false });
    if (uploadError) {
      await removeObjects(uploaded.map((item) => item.path));
      return { error: "No se pudo guardar una de las fotos. Intenta de nuevo." };
    }
    uploaded.push({ path, file });
  }

  const note = noteRaw || null;
  const { error } = await supabase.from("vehicle_exit_evidences").insert(
    uploaded.map(({ path, file }) => ({
      dealer_id: dealerId,
      exit_id: exitId,
      phase,
      file_path: path,
      file_name: file.name.slice(0, 255),
      content_type: file.type,
      size_bytes: file.size,
      note
    }))
  );
  if (error) {
    await removeObjects(uploaded.map((item) => item.path));
    return { error: error.message };
  }

  await logAudit({
    action: "update",
    entity: "vehicle_exit",
    entityId: exitId,
    meta: { evidences_added: uploaded.length, phase, vehicle_id: exit.vehicle_id },
    dealerId
  });
  revalidatePath(`/conduces/${exitId}`);
  revalidateVehicle(exit.vehicle_id);
  return { success: `${uploaded.length === 1 ? "Foto agregada" : `${uploaded.length} fotos agregadas`} (${EXIT_EVIDENCE_PHASE_LABELS[phase].toLowerCase()})` };
});
