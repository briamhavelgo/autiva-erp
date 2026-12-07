"use client";

import { useEffect, useMemo, useState } from "react";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { NewAccountingAccountDialog, type QuickAccountingAccount } from "@/components/new-accounting-account-dialog";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { canEditModule } from "@/lib/permissions";
import {
  activateSuggestedConceptsAction,
  createTransactionConceptAction,
  decideTransactionConceptAccountAction,
  designateConceptApproverAction,
  proposeTransactionConceptAccountAction,
  revokeConceptApproverAction,
  updateTransactionConceptAction
} from "./actions";

interface TransactionConcept {
  id: string;
  name: string;
  scope: string;
  direction: string;
  account_id: string | null;
  is_active: boolean;
}

interface AccountOption {
  id: string;
  code: string;
  name: string;
}

export function getProposalAccountCandidates(
  accounts: AccountOption[],
  assignedAccountId: string | null,
  createdAccount: AccountOption | null = null
) {
  const candidates = accounts.filter((account) => account.id !== assignedAccountId);
  return createdAccount
    && createdAccount.id !== assignedAccountId
    && !accounts.some((account) => account.id === createdAccount.id)
    ? [...candidates, createdAccount]
    : candidates;
}

export interface ConceptProposalRow {
  id: string;
  concept_id: string;
  proposed_account_id: string;
  proposed_by: string;
  proposed_at: string;
}

export interface ConceptApproverRow {
  profile_id: string;
  is_active: boolean;
  designated_at: string;
}

export interface DealerProfileOption {
  id: string;
  full_name: string | null;
  role: string;
  is_active: boolean;
}

const SCOPE_LABELS: Record<string, string> = { banco: "Banco", caja: "Caja", gasto: "Gasto" };
const DIRECTION_LABELS: Record<string, string> = { entrada: "Entrada", salida: "Salida" };
const DESIGNABLE_ROLES = new Set(["owner", "admin", "manager", "finance", "viewer"]);

function ConceptFields({ concept }: { concept?: TransactionConcept }) {
  return (
    <div className="grid gap-3">
      <div className="grid gap-2">
        <Label htmlFor={`concept-name-${concept?.id ?? "new"}`}>Nombre</Label>
        <Input id={`concept-name-${concept?.id ?? "new"}`} name="name" defaultValue={concept?.name} maxLength={80} required />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`concept-scope-${concept?.id ?? "new"}`}>Ámbito</Label>
        <select id={`concept-scope-${concept?.id ?? "new"}`} name="scope" defaultValue={concept?.scope ?? "banco"} className="h-9 rounded-md border bg-background px-3 text-sm">
          {Object.entries(SCOPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`concept-direction-${concept?.id ?? "new"}`}>Sentido</Label>
        <select id={`concept-direction-${concept?.id ?? "new"}`} name="direction" defaultValue={concept?.direction ?? "entrada"} className="h-9 rounded-md border bg-background px-3 text-sm">
          {Object.entries(DIRECTION_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {concept ? (
        <div className="grid gap-2">
          <Label htmlFor={`concept-active-${concept.id}`}>Estado</Label>
          <select id={`concept-active-${concept.id}`} name="is_active" defaultValue={String(concept.is_active)} className="h-9 rounded-md border bg-background px-3 text-sm">
            <option value="true">Activo</option>
            <option value="false">Inactivo</option>
          </select>
        </div>
      ) : null}
    </div>
  );
}

function DecideProposalDialog({
  proposal,
  conceptName,
  accountLabel,
  proposerName
}: {
  proposal: ConceptProposalRow;
  conceptName: string;
  accountLabel: string;
  proposerName: string;
}) {
  return (
    <FormDialog
      title="Revisar propuesta de cuenta"
      description={`Concepto “${conceptName}” · Cuenta propuesta: ${accountLabel}`}
      action={decideTransactionConceptAccountAction}
      submitLabel="Registrar decisión"
      hiddenInputs={[{ name: "proposal_id", value: proposal.id }]}
      trigger={<Button type="button" size="sm" variant="default">Revisar</Button>}
    >
      <p className="text-xs text-muted-foreground">Propuesto por {proposerName}.</p>
      <div className="grid gap-2">
        <Label htmlFor={`decision-${proposal.id}`}>Decisión</Label>
        <select id={`decision-${proposal.id}`} name="decision" defaultValue="approved" className="h-9 rounded-md border bg-background px-3 text-sm">
          <option value="approved">Aprobar y aplicar cuenta</option>
          <option value="rejected">Rechazar propuesta</option>
        </select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`reason-${proposal.id}`}>Motivo (opcional)</Label>
        <Input id={`reason-${proposal.id}`} name="reason" maxLength={500} placeholder="Observación para auditoría" />
      </div>
    </FormDialog>
  );
}

function ProposeAccountDialog({
  concept,
  accounts
}: {
  concept: TransactionConcept;
  accounts: AccountOption[];
}) {
  const [createdAccount, setCreatedAccount] = useState<QuickAccountingAccount | null>(null);
  const candidateAccounts = useMemo(
    () => getProposalAccountCandidates(accounts, concept.account_id, createdAccount),
    [accounts, concept.account_id, createdAccount]
  );
  const [selectedAccountId, setSelectedAccountId] = useState(
    accounts.find((account) => account.id !== concept.account_id)?.id ?? ""
  );
  const [createAccountOpen, setCreateAccountOpen] = useState(false);
  const selectedAccountIsValid = candidateAccounts.some((account) => account.id === selectedAccountId);

  useEffect(() => {
    if (createdAccount && accounts.some((account) => account.id === createdAccount.id)) setCreatedAccount(null);
    if (selectedAccountId && !selectedAccountIsValid) setSelectedAccountId("");
  }, [accounts, createdAccount, selectedAccountId, selectedAccountIsValid]);

  return (
    <>
      <FormDialog
        title="Proponer cuenta"
        description={`La cuenta propuesta para “${concept.name}” quedará activa cuando el contador designado la apruebe.`}
        action={proposeTransactionConceptAccountAction}
        submitLabel="Enviar propuesta"
        hiddenInputs={[{ name: "concept_id", value: concept.id }]}
        trigger={<Button type="button" size="sm" variant="outline">Proponer cuenta</Button>}
      >
        <div className="grid gap-2">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`propose-account-${concept.id}`}>Cuenta contable</Label>
            <Button type="button" size="sm" variant="outline" onClick={() => setCreateAccountOpen(true)}>Nueva</Button>
          </div>
          <select
            id={`propose-account-${concept.id}`}
            name="account_id"
            required
            value={selectedAccountIsValid ? selectedAccountId : ""}
            onChange={(event) => setSelectedAccountId(event.target.value)}
            className="h-9 rounded-md border bg-background px-3 text-sm"
          >
            <option value="" disabled>Selecciona una cuenta</option>
            {candidateAccounts.map((account) => (
              <option key={account.id} value={account.id}>{account.code} · {account.name}</option>
            ))}
          </select>
          {!candidateAccounts.length ? <p className="text-xs text-muted-foreground">No hay cuentas candidatas. Crea una para proponerla.</p> : null}
        </div>
      </FormDialog>
      <NewAccountingAccountDialog
        open={createAccountOpen}
        onOpenChange={setCreateAccountOpen}
        onCreated={(account: QuickAccountingAccount) => {
          setCreatedAccount(account);
          setSelectedAccountId(account.id);
        }}
      />
    </>
  );
}

export function TransactionConceptsClient({
  role,
  currentProfileId = "",
  concepts,
  accounts,
  proposals = [],
  approvers = [],
  profiles = [],
  isApprover = false
}: {
  role: string;
  currentProfileId?: string;
  concepts: TransactionConcept[];
  accounts: AccountOption[];
  proposals?: ConceptProposalRow[];
  approvers?: ConceptApproverRow[];
  profiles?: DealerProfileOption[];
  isApprover?: boolean;
}) {
  const canEdit = canEditModule(role, "finance");
  const canDesignate = role === "owner" || role === "admin";
  const accountLabelById = new Map(accounts.map((account) => [account.id, `${account.code} · ${account.name}`]));
  const conceptById = new Map(concepts.map((concept) => [concept.id, concept]));
  const profileNameById = new Map(profiles.map((profile) => [profile.id, profile.full_name || "Usuario"]));
  const proposalByConceptId = new Map(proposals.map((proposal) => [proposal.concept_id, proposal]));
  const activeApproverIds = new Set(approvers.filter((approver) => approver.is_active).map((approver) => approver.profile_id));
  const designableProfiles = profiles.filter(
    (profile) =>
      profile.is_active
      && DESIGNABLE_ROLES.has(profile.role)
      && profile.id !== currentProfileId
      && !activeApproverIds.has(profile.id)
  );

  const columns: Column<TransactionConcept>[] = [
    { key: "name", header: "Concepto", cell: (concept) => <span className="font-medium">{concept.name}</span>, sortValue: (concept) => concept.name },
    { key: "scope", header: "Ámbito", cell: (concept) => SCOPE_LABELS[concept.scope] ?? concept.scope, sortValue: (concept) => concept.scope },
    { key: "direction", header: "Sentido", cell: (concept) => DIRECTION_LABELS[concept.direction] ?? concept.direction, sortValue: (concept) => concept.direction },
    {
      key: "account",
      header: "Cuenta",
      cell: (concept) => {
        const accountLabel = concept.account_id ? accountLabelById.get(concept.account_id) : null;
        const pendingProposal = proposalByConceptId.get(concept.id);
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            <span>{accountLabel ?? "—"}</span>
            {pendingProposal ? <Badge variant="secondary">Propuesta pendiente</Badge> : null}
          </div>
        );
      }
    },
    { key: "status", header: "Estado", cell: (concept) => <Badge variant={concept.is_active ? "default" : "secondary"}>{concept.is_active ? "Activo" : "Inactivo"}</Badge> },
    ...(canEdit || isApprover ? [{
      key: "actions",
      header: "Acciones",
      cell: (concept: TransactionConcept) => {
        const pendingProposal = proposalByConceptId.get(concept.id);
        return (
          <div className="flex flex-wrap gap-2">
            {canEdit ? (
              <FormDialog
                title="Editar concepto"
                description="Actualiza su nombre, ámbito o sentido."
                action={updateTransactionConceptAction}
                hiddenInputs={[{ name: "concept_id", value: concept.id }]}
                trigger={<Button type="button" size="sm" variant="outline">Editar</Button>}
              >
                <ConceptFields concept={concept} />
              </FormDialog>
            ) : null}
            {canEdit && concept.is_active && !pendingProposal ? (
              <ProposeAccountDialog key={concept.id} concept={concept} accounts={accounts} />
            ) : null}
            {isApprover && pendingProposal ? (
              <DecideProposalDialog
                proposal={pendingProposal}
                conceptName={concept.name}
                accountLabel={accountLabelById.get(pendingProposal.proposed_account_id) ?? pendingProposal.proposed_account_id}
                proposerName={profileNameById.get(pendingProposal.proposed_by) ?? "Finanzas"}
              />
            ) : null}
            {canEdit && concept.is_active ? (
              <FormDialog
                title="Desactivar concepto"
                description={`“${concept.name}” dejará de estar disponible para nuevos movimientos. Los movimientos existentes no se eliminan.`}
                action={updateTransactionConceptAction}
                submitLabel="Desactivar"
                hiddenInputs={[
                  { name: "concept_id", value: concept.id },
                  { name: "name", value: concept.name },
                  { name: "scope", value: concept.scope },
                  { name: "direction", value: concept.direction },
                  { name: "is_active", value: "false" }
                ]}
                trigger={<Button type="button" size="sm" variant="outline">Desactivar</Button>}
              >
                <p className="text-sm text-muted-foreground">El concepto se conserva para el historial y puede reactivarse editándolo.</p>
              </FormDialog>
            ) : null}
          </div>
        );
      }
    } as Column<TransactionConcept>] : [])
  ];

  return (
    <div className="space-y-6">
      {proposals.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Propuestas pendientes ({proposals.length})</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {proposals.map((proposal) => {
              const conceptName = conceptById.get(proposal.concept_id)?.name ?? proposal.concept_id;
              const accountLabel = accountLabelById.get(proposal.proposed_account_id) ?? proposal.proposed_account_id;
              const proposerName = profileNameById.get(proposal.proposed_by) ?? "Finanzas";
              return (
                <div key={proposal.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
                  <div>
                    <p className="font-medium">{conceptName} &rarr; {accountLabel}</p>
                    <p className="text-xs text-muted-foreground">Propuesto por {proposerName}</p>
                  </div>
                  {isApprover ? (
                    <DecideProposalDialog
                      proposal={proposal}
                      conceptName={conceptName}
                      accountLabel={accountLabel}
                      proposerName={proposerName}
                    />
                  ) : (
                    <Badge variant="secondary">Pendiente de contador designado</Badge>
                  )}
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      <DataTable
        data={concepts}
        columns={columns}
        searchKeys={["name", "scope", "direction"]}
        searchPlaceholder="Buscar concepto…"
        emptyTitle="Aún no hay conceptos"
        emptyDescription="Crea conceptos o carga los sugeridos para clasificar los movimientos de banco, caja y gastos."
        toolbar={canEdit ? (
          <div className="flex flex-wrap gap-2">
            <FormDialog
              title="Cargar conceptos sugeridos"
              description="Agrega los conceptos iniciales de banco y gastos sin cuenta contable asignada. Luego propón y aprueba la cuenta de cada uno."
              action={activateSuggestedConceptsAction}
              submitLabel="Cargar sugeridos"
              trigger={<Button type="button" variant="outline">Cargar conceptos sugeridos</Button>}
            >
              <p className="text-sm text-muted-foreground">Los conceptos que ya existan en tu catálogo no se duplicarán.</p>
            </FormDialog>
            <FormDialog
              title="Nuevo concepto"
              description="El concepto nace sin cuenta contable; propón su cuenta luego para que el contador designado la apruebe."
              action={createTransactionConceptAction}
              submitLabel="Guardar concepto"
              trigger={<Button type="button">Nuevo concepto</Button>}
            >
              <ConceptFields />
            </FormDialog>
          </div>
        ) : undefined}
      />

      {canDesignate ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base">Contador designado</CardTitle>
            {designableProfiles.length > 0 ? (
              <FormDialog
                title="Designar contador"
                description="El contador designado podrá aprobar o rechazar propuestas de cuenta sobre conceptos."
                action={designateConceptApproverAction}
                submitLabel="Designar"
                trigger={<Button type="button" size="sm" variant="outline">Designar contador</Button>}
              >
                <div className="grid gap-2">
                  <Label htmlFor="concept-approver-profile">Usuario</Label>
                  <select id="concept-approver-profile" name="profile_id" required className="h-9 rounded-md border bg-background px-3 text-sm">
                    {designableProfiles.map((profile) => (
                      <option key={profile.id} value={profile.id}>
                        {profile.full_name || "Usuario"} ({profile.role})
                      </option>
                    ))}
                  </select>
                </div>
              </FormDialog>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-2">
            {approvers.filter((approver) => approver.is_active).length === 0 ? (
              <p className="text-sm text-muted-foreground">Aún no hay un contador designado activo para aprobar cuentas.</p>
            ) : (
              approvers
                .filter((approver) => approver.is_active)
                .map((approver) => (
                  <div key={approver.profile_id} className="flex items-center justify-between rounded-md border p-3 text-sm">
                    <span>{profileNameById.get(approver.profile_id) ?? approver.profile_id}</span>
                    <FormDialog
                      title="Revocar designación"
                      description="Este usuario ya no podrá aprobar propuestas de cuenta."
                      action={revokeConceptApproverAction}
                      submitLabel="Revocar"
                      hiddenInputs={[{ name: "profile_id", value: approver.profile_id }]}
                      trigger={<Button type="button" size="sm" variant="outline">Revocar</Button>}
                    >
                      <p className="text-sm text-muted-foreground">Las aprobaciones anteriores se conservan en auditoría.</p>
                    </FormDialog>
                  </div>
                ))
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
