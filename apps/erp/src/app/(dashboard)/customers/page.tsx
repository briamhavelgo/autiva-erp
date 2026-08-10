import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { CustomersTable } from "./customers-table";

export default async function CustomersPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: customers } = await supabase
    .from("customers")
    .select("id, full_name, is_company, email, phone, cedula_hash, cedula_verified, rnc_hash, rnc_verified, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <div>
      <PageHeader title="Clientes" description="Expediente único de compradores y post-venta" />
      <CustomersTable data={(customers ?? []) as never} role={session.profile.role} />
    </div>
  );
}
