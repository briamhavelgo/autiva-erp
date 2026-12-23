"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { passwordSchema } from "@/lib/password-rules";

export interface AdminActionResult {
  error?: string;
  success?: string;
}

const userIdSchema = z.object({
  user_id: z.string().uuid("Usuario inválido"),
  active: z.enum(["on", "off"])
});

export async function setUserActiveAction(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const parsed = userIdSchema.safeParse({
    user_id: formData.get("user_id"),
    active: formData.get("active")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_set_user_active", {
    p_uid: parsed.data.user_id,
    p_active: parsed.data.active === "on"
  });
  if (error) return { error: error.message };

  revalidatePath("/admin/users");
  revalidatePath("/admin");
  return { success: "Usuario actualizado" };
}

const deleteUserSchema = z.object({
  user_id: z.string().uuid("Usuario inválido")
});

export async function deleteUserAction(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const parsed = deleteUserSchema.safeParse({ user_id: formData.get("user_id") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_delete_user", { p_uid: parsed.data.user_id });
  if (error) return { error: error.message };

  revalidatePath("/admin/users");
  revalidatePath("/admin");
  return { success: "Usuario eliminado" };
}

export async function toggleSuperadminAction(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const parsed = userIdSchema.safeParse({
    user_id: formData.get("user_id"),
    active: formData.get("active")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_toggle_superadmin", {
    p_uid: parsed.data.user_id,
    p_active: parsed.data.active === "on"
  });
  if (error) return { error: error.message };

  revalidatePath("/admin/users");
  revalidatePath("/admin");
  return { success: parsed.data.active === "on" ? "Superadmin concedido" : "Superadmin revocado" };
}

const resetSchema = z.object({
  user_id: z.string().uuid("Usuario inválido"),
  password: passwordSchema
});

export async function resetPasswordAction(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const parsed = resetSchema.safeParse({
    user_id: formData.get("user_id"),
    password: formData.get("password")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_reset_password", {
    p_uid: parsed.data.user_id,
    p_password: parsed.data.password
  });
  if (error) return { error: error.message };

  revalidatePath("/admin/users");
  return { success: "Contraseña restablecida" };
}

import { USER_ROLES } from "@/lib/format";

const dealerIdSchema = z.string().regex(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i, "Dealer inválido");

const createUserSchema = z
  .object({
    email: z.string().email("Email inválido"),
    password: passwordSchema,
    full_name: z.string().trim().min(1, "Nombre requerido"),
    role: z.enum(USER_ROLES, { message: "Rol inválido" }),
    dealer_id: dealerIdSchema.or(z.literal("")),
    is_superadmin: z.enum(["on"]).optional()
  })
  .superRefine((data, ctx) => {
    const isSuperadmin = data.is_superadmin === "on";
    if (!isSuperadmin && !data.dealer_id) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "El dealer es requerido salvo para superadmins", path: ["dealer_id"] });
    }
    if (data.role === "owner" && !data.dealer_id) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "El rol owner requiere un dealer", path: ["dealer_id"] });
    }
  });

export async function createUserAction(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const parsed = createUserSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    full_name: formData.get("full_name"),
    role: formData.get("role"),
    dealer_id: formData.get("dealer_id") || "",
    is_superadmin: formData.get("is_superadmin") ?? undefined
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_create_user", {
    p_email: parsed.data.email,
    p_password: parsed.data.password,
    p_full_name: parsed.data.full_name,
    p_role: parsed.data.role,
    p_dealer_id: parsed.data.dealer_id || null,
    p_is_superadmin: parsed.data.is_superadmin === "on"
  });
  if (error) return { error: error.message };

  revalidatePath("/admin/users");
  revalidatePath("/admin");
  return { success: "Usuario creado" };
}

const assignSchema = z.object({
  user_id: z.string().uuid("Usuario inválido"),
  role: z.enum(USER_ROLES, { message: "Rol inválido" }),
  dealer_id: dealerIdSchema.or(z.literal(""))
});

export async function assignUserAction(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const parsed = assignSchema.safeParse({
    user_id: formData.get("user_id"),
    role: formData.get("role"),
    dealer_id: formData.get("dealer_id") === "__none" ? "" : formData.get("dealer_id") || ""
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { data: authData } = await supabase.auth.getUser();
  if (authData.user?.id === parsed.data.user_id) return { error: "No puedes reasignar tu propia cuenta" };
  const { error } = await supabase.rpc("admin_assign_user", {
    p_uid: parsed.data.user_id,
    p_role: parsed.data.role,
    p_dealer_id: parsed.data.dealer_id || null
  });
  if (error) return { error: error.message };

  revalidatePath("/admin/users");
  return { success: "Rol y dealer actualizados" };
}
