import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { ImpuestosClient } from "./impuestos-client";

export default async function ImpuestosPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: sequences } = await supabase
    .from("ncf_sequences")
    .select("ncf_type, prefix, current, enabled, branch_id")
    .order("ncf_type");

  return (
    <div>
      <PageHeader
        title="Impuestos"
        description="Formatos DGII (606, 607, 608, 609, IT-1 e IR-17) y la serie fiscal: secuencias NCF B01, B02, B14 y B15"
      />
      <ImpuestosClient
        sequences={(sequences ?? []).map((s) => ({
          ncf_type: s.ncf_type,
          prefix: s.prefix,
          next: `${s.prefix}${String(s.current + 1).padStart(8, "0")}`,
          enabled: s.enabled
        }))}
      />
    </div>
  );
}
