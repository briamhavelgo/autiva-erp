"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAudit } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { withPermission } from "@/lib/server-action";

const CAPITALIZATION_VALUES = ["capitalize", "expense", "exclude"] as const;

const createSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio").max(80, "Máximo 80 caracteres"),
  defaultCapitalization: z.enum(CAPITALIZATION_VALUES).default("capitalize"),
});

const updateSchema = z.object({
  id: z.string().uuid("Tipo inválido"),
  name: z.string().trim().min(1, "El nombre es obligatorio").max(80, "Máximo 80 caracteres"),
  defaultCapitalization: z.enum(CAPITALIZATION_VALUES),
});

const toggleSchema = z.object({
  id: z.string().uuid("Tipo inválido"),
  isActive: z.enum(["true", "false"]).transform((v) => v === "true"),
});

export function normalizeCostTypeCode(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 50);
  return base || "custom_cost";
}

export const createVehicleCostTypeAction = withPermission(
  "finance",
  async (formData: FormData, dealerId: string) => {
    const parsed = createSchema.safeParse({
      name: formData.get("name"),
      defaultCapitalization: formData.get("defaultCapitalization") || "capitalize",
    });
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
    }

    const supabase = await createSupabaseServerClient();
    const baseCode = normalizeCostTypeCode(parsed.data.name);

    const { data: existingCodes } = await supabase
      .from("vehicle_cost_types")
      .select("code")
      .eq("dealer_id", dealerId)
      .ilike("code", `${baseCode}%`);

    const used = new Set((existingCodes ?? []).map((r) => r.code));
    let code = baseCode;
    let suffix = 2;
    while (used.has(code)) {
      code = `${baseCode.slice(0, 54)}_${suffix}`;
      suffix += 1;
    }

    const { data, error } = await supabase
      .from("vehicle_cost_types")
      .insert({
        dealer_id: dealerId,
        code,
        name: parsed.data.name,
        default_capitalization: parsed.data.defaultCapitalization,
        is_active: true,
        is_system: false,
      })
      .select("id, code, name, default_capitalization")
      .single();

    if (error) {
      if (error.code === "23505") {
        return { error: "Ya existe un tipo de costo con ese nombre." };
      }
      return { error: error.message };
    }

    await logAudit({
      action: "create",
      entity: "vehicle_cost_type",
      entityId: data.id,
      dealerId,
      meta: { code: data.code, name: data.name, default_capitalization: data.default_capitalization },
    });

    revalidatePath("/accounting/vehicle-cost-types");
    revalidatePath("/inventory");
    return { success: "Tipo de costo creado." };
  }
);

export const updateVehicleCostTypeAction = withPermission(
  "finance",
  async (formData: FormData, dealerId: string) => {
    const parsed = updateSchema.safeParse({
      id: formData.get("id"),
      name: formData.get("name"),
      defaultCapitalization: formData.get("defaultCapitalization"),
    });
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
    }

    const supabase = await createSupabaseServerClient();
    const { data: existing, error: fetchError } = await supabase
      .from("vehicle_cost_types")
      .select("id, code, name, is_system, default_capitalization")
      .eq("id", parsed.data.id)
      .eq("dealer_id", dealerId)
      .maybeSingle();

    if (fetchError) return { error: fetchError.message };
    if (!existing) return { error: "Tipo de costo no encontrado." };

    if ((existing.is_system || existing.code === "purchase") && parsed.data.name !== existing.name) {
      return { error: 'El tipo de costo "Compra" (purchase) no se puede renombrar.' };
    }

    const { error } = await supabase
      .from("vehicle_cost_types")
      .update({
        name: parsed.data.name,
        default_capitalization: parsed.data.defaultCapitalization,
      })
      .eq("id", parsed.data.id)
      .eq("dealer_id", dealerId);

    if (error) {
      if (error.code === "23505") {
        return { error: "Ya existe un tipo de costo con ese nombre." };
      }
      return { error: error.message };
    }

    await logAudit({
      action: "update",
      entity: "vehicle_cost_type",
      entityId: parsed.data.id,
      dealerId,
      meta: {
        code: existing.code,
        previous_name: existing.name,
        name: parsed.data.name,
        default_capitalization: parsed.data.defaultCapitalization,
      },
    });

    revalidatePath("/accounting/vehicle-cost-types");
    revalidatePath("/inventory");
    return { success: "Tipo de costo actualizado." };
  }
);

export const toggleVehicleCostTypeAction = withPermission(
  "finance",
  async (formData: FormData, dealerId: string) => {
    const parsed = toggleSchema.safeParse({
      id: formData.get("id"),
      isActive: formData.get("isActive"),
    });
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
    }

    const supabase = await createSupabaseServerClient();
    const { data: existing, error: fetchError } = await supabase
      .from("vehicle_cost_types")
      .select("id, code, name, is_system")
      .eq("id", parsed.data.id)
      .eq("dealer_id", dealerId)
      .maybeSingle();

    if (fetchError) return { error: fetchError.message };
    if (!existing) return { error: "Tipo de costo no encontrado." };

    if ((existing.is_system || existing.code === "purchase") && !parsed.data.isActive) {
      return { error: 'El tipo de costo "Compra" (purchase) no se puede desactivar.' };
    }

    const { error } = await supabase
      .from("vehicle_cost_types")
      .update({ is_active: parsed.data.isActive })
      .eq("id", parsed.data.id)
      .eq("dealer_id", dealerId);

    if (error) return { error: error.message };

    await logAudit({
      action: "update",
      entity: "vehicle_cost_type",
      entityId: parsed.data.id,
      dealerId,
      meta: { code: existing.code, name: existing.name, is_active: parsed.data.isActive },
    });

    revalidatePath("/accounting/vehicle-cost-types");
    revalidatePath("/inventory");
    return {
      success: parsed.data.isActive ? "Tipo de costo activado." : "Tipo de costo desactivado.",
    };
  }
);
