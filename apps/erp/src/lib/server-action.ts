import { createSupabaseServerClient } from "@autiva/database";
import { currentDealerId } from "@autiva/auth";
import { canEditModule, type Module } from "./permissions";
import { isPermissionKey, type PermissionKey } from "./permission-catalog";
import { isMissingFunctionError, resolvePermissions } from "./effective-permissions";
import { logEvent } from "./logger";
import { type ActionResult } from "./use-toast-action";

/**
 * Envuelve una Server Action con la comprobación de permisos.
 * - `permission` como clave (`"inventory.create"`): se evalúa con `has_permission` en la base de datos, que aplica el
 *   rol del usuario y sus ajustes. Es la forma preferida.
 * - `permission` como módulo (`"inventory"`): forma anterior, solo mira el rol (`canEditModule`).
 * - `options.roles` fuerza una lista de roles y gana sobre lo anterior; `allowSuperadmin` admite además al superadmin.
 */
export function withPermission(
  permission: Module | PermissionKey,
  action: (formData: FormData, dealerId: string, userId: string) => Promise<ActionResult>,
  options?: { roles?: string[]; allowSuperadmin?: boolean }
) {
  return async (_prev: ActionResult, formData: FormData): Promise<ActionResult> => {
    const dealerId = await currentDealerId();
    if (!dealerId) {
      logEvent("warn", "action_denied", { module: permission, reason: "no_dealer" });
      return { error: "Sin concesionario" };
    }

    const supabase = await createSupabaseServerClient();
    const { data: user } = await supabase.auth.getUser();
    if (!user.user) {
      logEvent("warn", "action_denied", { module: permission, dealerId, reason: "no_session" });
      return { error: "Sin sesión" };
    }

    const [{ data: profile }, { data: dealer }] = await Promise.all([
      supabase
        .from("profiles")
        .select("role, is_active")
        .eq("id", user.user.id)
        .maybeSingle(),
      supabase
        .from("dealers")
        .select("status, setup_completed_at")
        .eq("id", dealerId)
        .maybeSingle()
    ]);

    if (!dealer) {
      logEvent("warn", "action_denied", { module: permission, dealerId, userId: user.user.id, role: profile?.role ?? null, reason: "dealer_missing" });
      return { error: "No se encontró el concesionario." };
    }

    if (!profile?.is_active || dealer.status === "suspended") {
      logEvent("warn", "action_denied", { module: permission, dealerId, userId: user.user.id, role: profile?.role ?? null, reason: "inactive" });
      return { error: "Tu usuario o el concesionario está inactivo. Contacta al administrador." };
    }

    if (dealer.setup_completed_at === null) {
      logEvent("warn", "action_denied", { module: permission, dealerId, userId: user.user.id, role: profile.role, reason: "setup_pending" });
      return {
        error: profile.role === "owner"
          ? "Completa la configuración inicial del concesionario antes de continuar."
          : "El concesionario está en configuración; el owner debe completarla."
      };
    }

    let permitted: boolean;
    if (options?.roles) {
      permitted = options.roles.includes(profile.role);
    } else if (isPermissionKey(permission)) {
      const { data: granted, error: permissionError } = await supabase.rpc("has_permission", { p_permission: permission });
      // Si la función aún no existe (app desplegada antes que la migración), rige el valor por defecto del rol.
      permitted = isMissingFunctionError(permissionError)
        ? resolvePermissions(profile.role).has(permission)
        : granted === true;
    } else {
      permitted = canEditModule(profile.role, permission);
    }
    if (!permitted && options?.allowSuperadmin) {
      const { data: isSuperadmin } = await supabase.rpc("is_superadmin");
      permitted = Boolean(isSuperadmin);
    }
    if (!permitted) {
      logEvent("warn", "action_denied", { module: permission, dealerId, userId: user.user.id, role: profile.role, reason: "missing_permission" });
      return { error: "Acceso denegado. No tienes permisos para este módulo." };
    }

    return action(formData, dealerId, user.user.id);
  };
}
