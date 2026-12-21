"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { currentDealerId, logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { revalidateVehicle } from "@/lib/vehicle-revalidation";
import { getPermissions } from "@/lib/user-permissions";
import { santoDomingoDate } from "@/lib/time-alerts";
import { claimAttachmentPath, safeClaimFileName, validateClaimAttachment, validateClaimAttachmentMetadata } from "@/lib/claim-attachments";
import {
  alliedDealerSchema, cancelReservationSchema, expiryDateError, extendReservationSchema, reservationErrorMessage, reservationSchema
} from "@/lib/vehicle-reservations";
import { fetchOpenExits, openExitNotice } from "@/lib/vehicle-out";
import type { ActionResult } from "@/lib/use-toast-action";

const DEPOSIT_BUCKET = "reservation-deposits";

function formText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function optionalUuid(value: string): string | null {
  return value && value !== "none" ? value : null;
}

function revalidateReservations(vehicleId?: string) {
  revalidatePath("/sales/reservations");
  if (vehicleId) revalidateVehicle(vehicleId);
  else revalidatePath("/inventory");
}

// ---------------------------------------------------------------------------------------------
// Dealers aliados
// ---------------------------------------------------------------------------------------------
function parseAlliedDealer(formData: FormData) {
  return alliedDealerSchema.safeParse({
    name: formText(formData, "name"),
    contact_name: formText(formData, "contact_name"),
    phone: formText(formData, "phone"),
    email: formText(formData, "email"),
    customer_id: optionalUuid(formText(formData, "customer_id")),
    notes: formText(formData, "notes")
  });
}

async function customerBelongsToDealer(customerId: string | null, dealerId: string): Promise<boolean> {
  if (!customerId) return true;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("customers").select("id").eq("id", customerId).eq("dealer_id", dealerId).maybeSingle();
  return Boolean(data);
}

export const createAlliedDealerAction = withPermission("sales.allied_dealers", async (formData, dealerId): Promise<ActionResult> => {
  const parsed = parseAlliedDealer(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  if (!(await customerBelongsToDealer(parsed.data.customer_id, dealerId))) return { error: "El cliente no existe en este concesionario" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("allied_dealers")
    .insert({ dealer_id: dealerId, ...parsed.data })
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: reservationErrorMessage(error, "No se pudo registrar el dealer aliado") };

  await logAudit({ action: "create", entity: "allied_dealer", entityId: data.id, meta: { name: parsed.data.name, customer_id: parsed.data.customer_id }, dealerId });
  revalidateReservations();
  revalidatePath("/sales/referrals");
  return { success: "Dealer aliado registrado" };
});

export const updateAlliedDealerAction = withPermission("sales.allied_dealers", async (formData, dealerId): Promise<ActionResult> => {
  const alliedDealerId = formText(formData, "allied_dealer_id");
  if (!z.uuid().safeParse(alliedDealerId).success) return { error: "Dealer aliado inválido" };
  const parsed = parseAlliedDealer(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  if (!(await customerBelongsToDealer(parsed.data.customer_id, dealerId))) return { error: "El cliente no existe en este concesionario" };
  const isActive = formText(formData, "is_active") !== "false";

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("allied_dealers")
    .update({ ...parsed.data, is_active: isActive })
    .eq("id", alliedDealerId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error) return { error: reservationErrorMessage(error, "No se pudo actualizar el dealer aliado") };
  if (!data) return { error: "No se encontró el dealer aliado" };

  await logAudit({
    action: "update", entity: "allied_dealer", entityId: alliedDealerId,
    meta: { name: parsed.data.name, customer_id: parsed.data.customer_id, is_active: isActive }, dealerId
  });
  revalidateReservations();
  revalidatePath("/sales/referrals");
  return { success: "Dealer aliado actualizado" };
});

// ---------------------------------------------------------------------------------------------
// Reservas: la base valida disponibilidad, doble reserva y permisos dentro de cada RPC.
// ---------------------------------------------------------------------------------------------
export const createReservationAction = withPermission("sales.reservations", async (formData, dealerId): Promise<ActionResult> => {
  const parsed = reservationSchema.safeParse({
    vehicle_id: formText(formData, "vehicle_id"),
    allied_dealer_id: formText(formData, "allied_dealer_id"),
    responsible_id: formText(formData, "responsible_id"),
    expires_on: formText(formData, "expires_on"),
    notes: formText(formData, "notes")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const dateError = expiryDateError(parsed.data.expires_on, santoDomingoDate());
  if (dateError) return { error: dateError };

  const supabase = await createSupabaseServerClient();
  const { data: reservationId, error } = await supabase.rpc("create_vehicle_reservation", {
    p_vehicle_id: parsed.data.vehicle_id,
    p_allied_dealer_id: parsed.data.allied_dealer_id,
    p_responsible_id: parsed.data.responsible_id,
    p_expires_on: parsed.data.expires_on,
    p_notes: parsed.data.notes ?? undefined
  });
  if (error || !reservationId) return { error: reservationErrorMessage(error, "No se pudo registrar la reserva") };

  await logAudit({
    action: "create", entity: "vehicle_reservation", entityId: reservationId,
    meta: {
      vehicle_id: parsed.data.vehicle_id, allied_dealer_id: parsed.data.allied_dealer_id,
      responsible_id: parsed.data.responsible_id, expires_on: parsed.data.expires_on
    },
    dealerId
  });
  revalidateReservations(parsed.data.vehicle_id);
  // Aviso, no bloqueo: un vehículo con conduce abierto (taller, prueba de manejo...) se puede reservar.
  const { byVehicle } = await fetchOpenExits(supabase, dealerId, [parsed.data.vehicle_id]);
  const openExit = byVehicle.get(parsed.data.vehicle_id);
  return openExit ? { success: "Reserva registrada", warning: openExitNotice(openExit) } : { success: "Reserva registrada" };
});

export const extendReservationAction = withPermission("sales.reservations", async (formData, dealerId): Promise<ActionResult> => {
  const parsed = extendReservationSchema.safeParse({
    reservation_id: formText(formData, "reservation_id"),
    expires_on: formText(formData, "expires_on")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const dateError = expiryDateError(parsed.data.expires_on, santoDomingoDate());
  if (dateError) return { error: dateError };

  const supabase = await createSupabaseServerClient();
  const { data: reservation } = await supabase
    .from("vehicle_reservations")
    .select("vehicle_id")
    .eq("id", parsed.data.reservation_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  const { error } = await supabase.rpc("extend_vehicle_reservation", {
    p_reservation_id: parsed.data.reservation_id,
    p_expires_on: parsed.data.expires_on
  });
  if (error) return { error: reservationErrorMessage(error, "No se pudo cambiar el vencimiento") };

  await logAudit({
    action: "update", entity: "vehicle_reservation", entityId: parsed.data.reservation_id,
    meta: { event: "extended", expires_on: parsed.data.expires_on }, dealerId
  });
  revalidateReservations(reservation?.vehicle_id);
  return { success: "Vencimiento actualizado" };
});

export const cancelReservationAction = withPermission("sales.reservations", async (formData, dealerId): Promise<ActionResult> => {
  const parsed = cancelReservationSchema.safeParse({
    reservation_id: formText(formData, "reservation_id"),
    reason: formText(formData, "reason")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data: reservation } = await supabase
    .from("vehicle_reservations")
    .select("vehicle_id")
    .eq("id", parsed.data.reservation_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  const { error } = await supabase.rpc("cancel_vehicle_reservation", {
    p_reservation_id: parsed.data.reservation_id,
    p_reason: parsed.data.reason
  });
  if (error) return { error: reservationErrorMessage(error, "No se pudo cancelar la reserva") };

  await logAudit({
    action: "status_change", entity: "vehicle_reservation", entityId: parsed.data.reservation_id,
    meta: { status: "cancelled", reason: parsed.data.reason }, dealerId
  });
  revalidateReservations(reservation?.vehicle_id);
  return { success: "Reserva cancelada; la unidad quedó liberada" };
});

// ---------------------------------------------------------------------------------------------
// Comprobante del depósito que el cliente hizo al dealer aliado. Es un adjunto opcional: no registra un cobro propio
// ni cambia el estado de la reserva. La carga va directo al almacenamiento con una URL firmada, igual que los
// adjuntos de las reclamaciones.
// ---------------------------------------------------------------------------------------------
export interface DepositProofInput {
  fileName: string;
  contentType: string;
  size: number;
  description: string;
}
export interface DepositProofResult extends ActionResult {
  path?: string;
  token?: string;
}

function parseProofInput(value: unknown): DepositProofInput | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (
    typeof input.fileName !== "string" || typeof input.contentType !== "string" ||
    typeof input.size !== "number" || !Number.isSafeInteger(input.size) || typeof input.description !== "string"
  ) return null;
  return { fileName: input.fileName, contentType: input.contentType, size: input.size, description: input.description };
}

async function reservationWriterContext(): Promise<{ error: string } | { dealerId: string }> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };
  const supabase = await createSupabaseServerClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return { error: "Sin sesión" };
  const [{ data: profile }, { data: dealer }] = await Promise.all([
    supabase.from("profiles").select("role, is_active").eq("id", user.user.id).maybeSingle(),
    supabase.from("dealers").select("status, setup_completed_at").eq("id", dealerId).maybeSingle()
  ]);
  if (!dealer) return { error: "No se encontró el concesionario." };
  if (!profile?.is_active || dealer.status === "suspended") {
    return { error: "Tu usuario o el concesionario está inactivo. Contacta al administrador." };
  }
  if (dealer.setup_completed_at === null) {
    return {
      error: profile.role === "owner"
        ? "Completa la configuración inicial del concesionario antes de continuar."
        : "El concesionario está en configuración; el owner debe completarla."
    };
  }
  if (!(await getPermissions()).has("sales.reservations")) return { error: "Acceso denegado. No tienes permisos para este módulo." };
  return { dealerId };
}

async function removeUploadedProof(path: string): Promise<void> {
  try {
    await createSupabaseAdminClient().storage.from(DEPOSIT_BUCKET).remove([path]);
  } catch {
    // La limpieza no debe ocultar el error que impidió adjuntar el archivo.
  }
}

export async function prepareDepositProofUploadAction(reservationId: string, inputValue: unknown): Promise<DepositProofResult> {
  const context = await reservationWriterContext();
  if ("error" in context) return { error: context.error };
  if (!z.uuid().safeParse(reservationId).success) return { error: "Reserva inválida" };
  const input = parseProofInput(inputValue);
  if (!input) return { error: "Datos del archivo inválidos" };
  const invalid = validateClaimAttachmentMetadata({ name: input.fileName, type: input.contentType, size: input.size });
  if (invalid) return { error: invalid };
  if (input.description.trim().length > 300) return { error: "La descripción no puede superar 300 caracteres" };

  const supabase = await createSupabaseServerClient();
  const { data: reservation } = await supabase
    .from("vehicle_reservations").select("id").eq("id", reservationId).eq("dealer_id", context.dealerId).maybeSingle();
  if (!reservation) return { error: "Reserva no encontrada" };

  const path = claimAttachmentPath(context.dealerId, reservationId, crypto.randomUUID(), input.fileName);
  const { data, error } = await supabase.storage.from(DEPOSIT_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { error: "No se pudo preparar la carga del archivo" };
  return { path: data.path, token: data.token };
}

export async function completeDepositProofUploadAction(reservationId: string, inputValue: unknown): Promise<ActionResult> {
  const context = await reservationWriterContext();
  if ("error" in context) return { error: context.error };
  if (!z.uuid().safeParse(reservationId).success) return { error: "Reserva inválida" };
  const input = parseProofInput(inputValue);
  const path = inputValue && typeof inputValue === "object" ? (inputValue as Record<string, unknown>).path : null;
  if (!input || typeof path !== "string") return { error: "Datos del archivo inválidos" };
  const invalid = validateClaimAttachmentMetadata({ name: input.fileName, type: input.contentType, size: input.size });
  if (invalid) return { error: invalid };
  const description = input.description.trim();
  if (description.length > 300) return { error: "La descripción no puede superar 300 caracteres" };

  const prefix = `${context.dealerId}/${reservationId}/`;
  const objectName = path.startsWith(prefix) ? path.slice(prefix.length) : "";
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}-.+$/i.test(objectName) ||
    !objectName.endsWith(`-${safeClaimFileName(input.fileName)}`)
  ) {
    return { error: "La ruta de carga no corresponde a esta reserva" };
  }

  const supabase = await createSupabaseServerClient();
  const { data: already } = await supabase
    .from("vehicle_reservation_attachments").select("id").eq("dealer_id", context.dealerId).eq("file_path", path).maybeSingle();
  if (already) return { error: "El archivo ya fue adjuntado" };

  const { data: fileData, error: downloadError } = await supabase.storage.from(DEPOSIT_BUCKET).download(path);
  if (downloadError || !fileData) {
    await removeUploadedProof(path);
    return { error: "No se pudo leer el archivo cargado" };
  }
  if (fileData.size !== input.size || fileData.type !== input.contentType) {
    await removeUploadedProof(path);
    return { error: "El archivo cargado no coincide con sus datos" };
  }
  const fileError = validateClaimAttachment({
    name: input.fileName, type: fileData.type, size: fileData.size, bytes: new Uint8Array(await fileData.arrayBuffer())
  });
  if (fileError) {
    await removeUploadedProof(path);
    return { error: fileError };
  }

  const { data: attachment, error } = await supabase
    .from("vehicle_reservation_attachments")
    .insert({
      dealer_id: context.dealerId,
      reservation_id: reservationId,
      file_path: path,
      file_name: input.fileName.slice(0, 255),
      content_type: fileData.type,
      size_bytes: fileData.size,
      description: description || null
    })
    .select("id")
    .single();
  if (error) {
    const { data: attached } = await supabase
      .from("vehicle_reservation_attachments").select("id").eq("dealer_id", context.dealerId).eq("file_path", path).maybeSingle();
    if (!attached) await removeUploadedProof(path);
    return { error: reservationErrorMessage(error, "No se pudo adjuntar el comprobante") };
  }

  await logAudit({
    action: "create", entity: "vehicle_reservation_attachment", entityId: attachment.id, dealerId: context.dealerId,
    meta: { reservation_id: reservationId, file_name: input.fileName }
  });
  revalidatePath("/sales/reservations");
  return { success: "Comprobante adjuntado" };
}
