"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient, sendInvitationEmail } from "@autiva/database";

export interface AdminActionResult {
  error?: string;
  success?: string;
  inviteUrl?: string;
}

const LANDING_URL = process.env.NEXT_PUBLIC_LANDING_URL ?? "http://localhost:3000";

const dealerIdSchema = z.string().regex(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i, "Dealer inválido");

const updateSchema = z.object({
  dealer_id: dealerIdSchema,
  plan: z.enum(["starter", "pro"]).optional(),
  status: z.enum(["trial", "active", "suspended"]).optional(),
  name: z.string().min(3, "Nombre del concesionario requerido").optional(),
  license_exempt: z.enum(["true", "false"]).optional()
});

export async function updateDealerAction(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const parsed = updateSchema.safeParse({
    dealer_id: formData.get("dealer_id"),
    plan: formData.get("plan") || undefined,
    status: formData.get("status") || undefined,
    name: formData.get("name") || undefined,
    license_exempt: formData.get("license_exempt") || undefined
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_update_dealer", {
    p_dealer_id: parsed.data.dealer_id,
    p_plan: parsed.data.plan,
    p_status: parsed.data.status,
    p_name: parsed.data.name,
    p_license_exempt: parsed.data.license_exempt === undefined
      ? undefined
      : parsed.data.license_exempt === "true"
  });
  if (error) return { error: error.message };

  revalidatePath("/admin");
  revalidatePath("/admin/dealers");
  revalidatePath(`/admin/dealers/${parsed.data.dealer_id}`);
  return { success: "Concesionario actualizado" };
}

export async function resendDealerInviteAction(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const invitationId = String(formData.get("invitation_id") ?? "");
  if (!invitationId) return { error: "Invitación inválida" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("dealer_resend_invitation", {
    p_invitation_id: invitationId
  });
  if (error) return { error: error.message };

  const invite = data as { token?: string; email?: string } | null;
  if (!invite?.token || !invite.email) return { error: "No se pudo renovar la invitación" };

  const inviteUrl = `${LANDING_URL}/auth/callback?next=${encodeURIComponent(`/accept-invite?token=${invite.token}`)}`;
  const mail = await sendInvitationEmail({ email: invite.email, inviteUrl });

  revalidatePath("/admin/dealers");
  return {
    success: mail.sent
      ? `Invitación reenviada a ${invite.email}`
      : `Invitación renovada, pero el correo falló (${mail.error ?? "error desconocido"}). Copia el enlace.`,
    inviteUrl
  };
}

