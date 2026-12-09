import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { JournalEntryPanel } from "@/components/accounting/journal-entry-panel";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate, fmtMoneyDecimal } from "@/lib/format";
import { canViewModule } from "@/lib/permissions";

const KIND_LABELS: Record<string, string> = {
  bank_charge: "Cargo bancario",
  bank_credit: "Crédito bancario",
  check: "Cheque",
  transfer: "Transferencia"
};

export default async function FinanceMovementDetailPage({
  params
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "finance")) notFound();

  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const { data: movement } = await supabase
    .from("transactions")
    .select(
      "id, date, type, document_kind, amount, currency, document_number, ncf, reference, category, counterparty, beneficiary_bank, beneficiary_account, delivered_at, note, origin_type, transfer_group_id, record_status, void_reason, bank_accounts(name), cash_boxes(name), transaction_concepts(name)"
    )
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();

  if (!movement) notFound();

  const kindLabel =
    KIND_LABELS[movement.document_kind] ??
    (movement.type === "income" ? "Ingreso" : "Egreso");
  const sourceName = movement.bank_accounts?.name ?? movement.cash_boxes?.name ?? "-";
  const conceptName = movement.transaction_concepts?.name ?? movement.category ?? "-";
  const journalSources = movement.transfer_group_id
    ? [{ sourceType: "transaction_transfer", sourceId: movement.transfer_group_id }]
    : [{ sourceType: "manual_transaction", sourceId: movement.id }];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${kindLabel} · ${fmtMoneyDecimal(Number(movement.amount), movement.currency)}`}
        description={`Fecha ${fmtDate(movement.date)} · ${sourceName}`}
        backHref="/finance"
        backLabel="Volver a Finanzas"
      />

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-base">Detalle del movimiento</CardTitle>
          <div className="flex items-center gap-2">
            <StatusBadge
              value={movement.document_kind !== "standard" ? movement.document_kind : movement.type}
              variants={{
                bank_charge: "destructive",
                bank_credit: "success",
                income: "success",
                expense: "destructive",
                check: "destructive",
                transfer: "destructive"
              }}
              labels={{
                bank_charge: "Cargo bancario",
                bank_credit: "Crédito bancario",
                income: "Ingreso",
                expense: "Egreso",
                check: "Cheque",
                transfer: "Transferencia"
              }}
              fallback="outline"
            />
            <StatusBadge
              value={movement.record_status}
              variants={{ active: "success", voided: "outline" }}
              labels={{ active: "Activo", voided: "Anulado" }}
              fallback="outline"
            />
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-sm">
          <div>
            <p className="text-xs text-muted-foreground">Cuenta / Caja</p>
            <p className="font-medium">{sourceName}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Concepto</p>
            <p className="font-medium">{conceptName}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Beneficiario / Contraparte</p>
            <p className="font-medium">{movement.counterparty ?? "-"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">NCF</p>
            <p className="font-medium">{movement.ncf ?? "-"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Referencia</p>
            <p className="font-medium">{movement.reference ?? "-"}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Número de documento</p>
            <p className="font-medium">{movement.document_number ?? "-"}</p>
          </div>
          {movement.document_kind === "transfer" ? (
            <>
              <div>
                <p className="text-xs text-muted-foreground">Banco del beneficiario</p>
                <p className="font-medium">{movement.beneficiary_bank ?? "-"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Cuenta del beneficiario</p>
                <p className="font-medium">{movement.beneficiary_account ?? "-"}</p>
              </div>
            </>
          ) : null}
          {movement.document_kind === "check" && movement.delivered_at ? (
            <div>
              <p className="text-xs text-muted-foreground">Entregado</p>
              <p className="font-medium">{fmtDate(movement.delivered_at.slice(0, 10))}</p>
            </div>
          ) : null}
          {movement.note ? (
            <div className="sm:col-span-2 lg:col-span-3">
              <p className="text-xs text-muted-foreground">Nota</p>
              <p className="font-medium">{movement.note}</p>
            </div>
          ) : null}
          {movement.record_status === "voided" && movement.void_reason ? (
            <div className="sm:col-span-2 lg:col-span-3">
              <p className="text-xs text-muted-foreground">Motivo de anulación</p>
              <p className="font-medium text-destructive">{movement.void_reason}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <JournalEntryPanel
        sources={journalSources}
        journalHref="/accounting?tab=journal"
      />
    </div>
  );
}
