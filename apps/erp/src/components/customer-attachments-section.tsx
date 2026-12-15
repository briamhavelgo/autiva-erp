import { createSupabaseServerClient } from "@autiva/database";
import { canEditModule } from "@/lib/permissions";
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
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("customer_attachments")
    .select("id, kind, file_name, description, size_bytes, created_at")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false });
  if (error) throw new Error("No se pudieron cargar los documentos del cliente.");

  return (
    <CustomerAttachmentsPanel
      customerId={customerId}
      attachments={data ?? []}
      canUpload={!readOnly && canEditModule(role, "customers")}
      canRemove={!readOnly && canRemoveCustomerAttachments(role)}
      manageHref={readOnly ? `/customers/${customerId}` : undefined}
    />
  );
}
