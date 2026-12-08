import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { canViewModule } from "@/lib/permissions";
import { TransactionConceptsClient } from "./concepts-client";

export default async function TransactionConceptsPage() {
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "finance")) notFound();

  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const [
    { data: concepts, error },
    { data: accounts, error: accountsError },
    { data: proposals, error: proposalsError },
    { data: approvers, error: approversError },
    { data: profiles, error: profilesError }
  ] = await Promise.all([
    supabase
      .from("transaction_concepts")
      .select("id, name, scope, direction, account_id, is_active")
      .eq("dealer_id", dealerId)
      .order("name"),
    supabase
      .from("accounting_accounts")
      .select("id, code, name")
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .eq("is_postable", true)
      .order("code"),
    supabase
      .from("transaction_concept_proposals")
      .select("id, concept_id, proposed_account_id, proposed_by, proposed_at")
      .eq("dealer_id", dealerId)
      .eq("status", "pending")
      .order("proposed_at", { ascending: false }),
    supabase
      .from("transaction_concept_approvers")
      .select("profile_id, is_active, designated_at")
      .eq("dealer_id", dealerId)
      .order("designated_at", { ascending: false }),
    supabase
      .from("profiles")
      .select("id, full_name, role, is_active")
      .eq("dealer_id", dealerId)
      .order("full_name")
  ]);
  const loadError = error || accountsError || proposalsError || approversError || profilesError;

  const approverList = approvers ?? [];
  const isApprover = approverList.some(
    (approver) => approver.profile_id === session.profile.id && approver.is_active
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Conceptos contables"
        description="Clasifica entradas y salidas de bancos, cajas y gastos; la cuenta contable se propone desde Finanzas y la aprueba el contador designado."
      />
      {loadError ? (
        <p role="alert" className="text-sm text-destructive">No se pudieron cargar los datos de aprobación de conceptos contables.</p>
      ) : (
        <TransactionConceptsClient
          role={session.profile.role}
          currentProfileId={session.profile.id}
          concepts={concepts ?? []}
          accounts={accounts ?? []}
          proposals={proposals ?? []}
          approvers={approverList}
          profiles={profiles ?? []}
          isApprover={isApprover}
        />
      )}
    </div>
  );
}
