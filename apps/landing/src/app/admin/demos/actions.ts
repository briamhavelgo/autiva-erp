"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";

export interface AdminActionResult {
  error?: string;
  success?: string;
}

const statusSchema = z.object({
  demo_id: z.string().uuid("Solicitud inválida"),
  status: z.enum(["new", "contacted", "converted", "rejected"])
});

export async function setDemoStatusAction(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const parsed = statusSchema.safeParse({
    demo_id: formData.get("demo_id"),
    status: formData.get("status")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_update_demo", {
    p_id: parsed.data.demo_id,
    p_status: parsed.data.status
  });
  if (error) return { error: error.message };

  revalidatePath("/admin/demos");
  revalidatePath("/admin");
  return { success: "Solicitud actualizada" };
}

export async function deleteDemoAction(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const parsed = z.object({ demo_id: z.string().uuid("Solicitud inválida") }).safeParse({
    demo_id: formData.get("demo_id")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_delete_demo", { p_id: parsed.data.demo_id });
  if (error) return { error: error.message };

  revalidatePath("/admin/demos");
  revalidatePath("/admin");
  return { success: "Solicitud eliminada" };
}
