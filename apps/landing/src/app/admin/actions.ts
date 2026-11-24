"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient, sendInvitationEmail } from "@autiva/database";

export interface ProvisionState {
  error?: string;
  success?: string;
  inviteUrl?: string;
  email?: string;
  emailSent?: boolean;
  emailError?: string;
}

const schema = z.object({
  email: z.string().email("Email inválido"),
  name: z.string().min(3, "Nombre del concesionario requerido"),
  slug: z.string().min(3, "Slug requerido").regex(/^[a-z0-9-]+$/, "Solo minúsculas, números y guiones"),
  plan: z.enum(["starter", "pro"]).default("starter")
});

const LANDING_URL = process.env.NEXT_PUBLIC_LANDING_URL ?? "http://localhost:3000";

export async function provisionAction(_prev: ProvisionState, formData: FormData): Promise<ProvisionState> {
  const parsed = schema.safeParse({
    email: formData.get("email"),
    name: formData.get("name"),
    slug: formData.get("slug"),
    plan: formData.get("plan")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("admin_provision_dealer", {
    p_email: parsed.data.email,
    p_name: parsed.data.name,
    p_slug: parsed.data.slug,
    p_plan: parsed.data.plan
  });
  if (error) return { error: error.message };

  const invite = data as { token?: string; email?: string; dealer_name?: string } | null;
  if (!invite?.token || !invite.email) return { error: "No se pudo crear la invitación del owner" };

  const inviteUrl = `${LANDING_URL}/auth/callback?next=${encodeURIComponent(`/accept-invite?token=${invite.token}`)}`;
  const mail = await sendInvitationEmail({ email: invite.email, inviteUrl });

  revalidatePath("/admin");
  revalidatePath("/admin/dealers");

  return {
    success: mail.sent
      ? `Concesionario ${invite.dealer_name ?? ""} creado. Invitación enviada a ${invite.email}.`
      : `Concesionario ${invite.dealer_name ?? ""} creado, pero no se pudo enviar el correo (${mail.error ?? "error desconocido"}). Copia el enlace y envíalo manualmente.`,
    inviteUrl,
    email: invite.email,
    emailSent: mail.sent,
    emailError: mail.error
  };
}
