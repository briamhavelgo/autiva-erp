import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { CustomersTable } from "./customers-table";

export default async function CustomersPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: customers } = await supabase
    .from("customers")
    .select("id, full_name, is_company, email, phone, address, notes, cedula_enc, cedula_verified, rnc_enc, rnc_hash, rnc_verified, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  const rows = (customers ?? []).map(({ cedula_enc, rnc_enc, ...customer }) => ({
    ...customer,
    cedula: cedula_enc ? decryptPii(cedula_enc) : null,
    rnc: rnc_enc ? decryptPii(rnc_enc) : null
  }));

  return (
    <div>
      <PageHeader title="Clientes" description="Expediente único de compradores y post-venta" />
      <CustomersTable data={rows as never} role={session.profile.role} />
    </div>
  );
}
