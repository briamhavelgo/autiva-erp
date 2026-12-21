import { notFound } from "next/navigation";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { requirePermissionKey } from "@/lib/module-access";
import { CustomerForm } from "../../new/customer-form";
import { updateCustomerAction } from "../../actions";

export default async function EditCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requirePermissionKey("customers.edit");
  const supabase = await createSupabaseServerClient();
  const { data: customer } = await supabase.from("customers").select("*").eq("id", id).maybeSingle();
  if (!customer) notFound();

  let cedula = "";
  let rnc = "";
  try {
    if (customer.cedula_enc) cedula = decryptPii(customer.cedula_enc);
    if (customer.rnc_enc) rnc = decryptPii(customer.rnc_enc);
  } catch {
    // La edición conserva los valores cifrados si la clave no está disponible.
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Editar cliente" description="Actualiza los datos de contacto e identificación" />
      <section className="w-full rounded-lg border bg-card p-6 shadow-sm">
        <CustomerForm customer={{ ...customer, id, cedula, rnc }} editAction={updateCustomerAction} />
      </section>
    </div>
  );
}
