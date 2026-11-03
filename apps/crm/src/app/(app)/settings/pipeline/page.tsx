import { redirect } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button } from "@autiva/ui/components";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { StageSettings } from "./stage-settings";
import { canManageLeadPipeline, type LeadStageConfig } from "@/lib/lead-pipeline";

export default async function LeadPipelineSettingsPage() {
  const session = await requireActiveDealer();
  if (!canManageLeadPipeline(session.profile.role) || !session.profile.dealer_id) redirect("/leads");

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("dealer_lead_stages")
    .select("stage_key, label, category, sort_order, is_default")
    .eq("dealer_id", session.profile.dealer_id)
    .order("sort_order")
    .order("label");
  if (error) throw error;

  return (
    <main className="mx-auto w-full max-w-4xl space-y-4">
      <div className="flex items-start justify-between gap-4">
        <PageHeader title="Configurar pipeline" description="Personaliza nombres y orden sin cambiar el resultado de cada etapa." />
        <Button asChild variant="outline"><Link href="/leads">Volver al pipeline</Link></Button>
      </div>
      <StageSettings stages={(data ?? []) as LeadStageConfig[]} />
    </main>
  );
}
