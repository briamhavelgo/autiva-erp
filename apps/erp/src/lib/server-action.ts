import { createSupabaseServerClient } from "@autiva/database";
import { currentDealerId } from "@autiva/auth";
import { canEditModule, type Module } from "./permissions";
import { type ActionResult } from "./use-toast-action";

export function withPermission(
  module: Module,
  action: (formData: FormData, dealerId: string, userId: string) => Promise<ActionResult>
) {
  return async (_prev: ActionResult, formData: FormData): Promise<ActionResult> => {
    const dealerId = await currentDealerId();
    if (!dealerId) return { error: "Sin concesionario" };

    const supabase = await createSupabaseServerClient();
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) return { error: "Sin sesión" };

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.user.id)
      .maybeSingle();

    if (!canEditModule(profile?.role, module)) {
      return { error: "Acceso denegado. No tienes permisos para este módulo." };
    }

    return action(formData, dealerId, user.user.id);
  };
}
