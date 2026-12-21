import { createSupabaseServerClient } from "@autiva/database";
import { getPermissions } from "@/lib/user-permissions";
import { canRemoveCustomerAttachments, canViewCustomerAttachments } from "@/lib/customer-attachments";
import { CustomerAttachmentsPanel } from "./customer-attachments-panel";

/**
 * Documentos del cliente para la ficha del cliente (administra) y para la venta (consulta). Los documentos de
 * identidad son datos personales: sin el rol adecuado no se muestra nada, ni siquiera el panel vacío.
 */
export async function CustomerAttachmentsSection({
  customerId,
  role,
  readOnly = false
}: {
  customerId: string;
  role: string | null | undefined;
  readOnly?: boolean;
}) {
  if (!canViewCustomerAttachments(role)) return null;
  const permissions = await getPermissions();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("customer_attachments")
    .select("id, kind, file_name, description, size_bytes, created_at, removed_at, removal_reason")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false });
  if (error) throw new Error("No se pudieron cargar los documentos del cliente.");
  const rows = data ?? [];
  const canRemove = !readOnly && canRemoveCustomerAttachments(role);

  return (
    <CustomerAttachmentsPanel
      customerId={customerId}
      attachments={rows.filter((row) => row.removed_at === null)}
      // Los retirados se conservan 10 años: solo los ve quien puede retirar documentos.
      removed={canRemoveCustomerAttachments(role) ? rows.filter((row) => row.removed_at !== null).map((row) => ({ ...row, removed_at: row.removed_at as string })) : []}
      canUpload={!readOnly && permissions.has("customers.edit")}
      canRemove={canRemove}
      manageHref={readOnly ? `/customers/${customerId}` : undefined}
    />
  );
}
