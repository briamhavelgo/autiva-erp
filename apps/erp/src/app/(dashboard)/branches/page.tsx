import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { BranchesClient } from "./branches-client";

export default async function BranchesPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const [{ data: branches }, { data: sops }, { data: documents }] = await Promise.all([
    supabase.from("branches").select("*").order("name"),
    supabase.from("sops").select("*").order("created_at", { ascending: false }).limit(50),
    supabase.from("documents").select("*").order("created_at", { ascending: false }).limit(50)
  ]);

  return (
    <div>
      <PageHeader title="Oficinas, SOPs y documentos" description="Sucursales, procedimientos operativos y archivos" />
      <BranchesClient
        role={session.profile.role}
        branches={(branches ?? []).map((b) => ({ id: b.id, name: b.name, address: b.address, phone: b.phone }))}
        sops={(sops ?? []).map((s) => ({ id: s.id, title: s.title, category: s.category, body: s.body, created_at: s.created_at, updated_at: s.updated_at }))}
        documents={(documents ?? []).map((d) => ({ id: d.id, name: d.name, category: d.category, file_path: d.file_path, mime: d.mime, size: d.size, created_at: d.created_at }))}
      />
    </div>
  );
}
