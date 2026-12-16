"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { fmtMoney } from "@/lib/format";
import { disbursementDraftFromFormData, emptyDisbursementDraft } from "@/lib/petty-cash-draft";
import { useToastAction } from "@/lib/use-toast-action";
import {
  configurePettyCashBoxAction,
  createPettyCashDisbursementAction,
  decidePettyCashReplenishmentAction,
  formalizePettyCashDisbursementAction,
  payPettyCashReplenishmentAction,
  requestPettyCashReplenishmentAction,
  returnPettyCashSurplusAction
} from "./actions";

interface BoxItem {
  id: string;
  cashBoxId: string;
  name: string;
  currency: string;
  balance: number;
  permanentFundAmount: number;
  maxDisbursementAmount: number | null;
  replenishmentThresholdAmount: number | null;
  custodianName: string;
  supervisorName: string | null;
  isActive: boolean;
}

interface DisbursementItem {
  id: string;
  pettyCashBoxId: string;
  date: string;
  amount: number;
  returnedAmount: number;
  netAmount: number;
  currency: string;
  beneficiary: string;
  description: string;
  status: string;
  formalizationKind: string | null;
  supplierTaxPaymentId?: string | null;
}

interface ReplenishmentItem {
  id: string;
  pettyCashBoxId: string;
  date: string;
  totalAmount: number;
  currency: string;
  status: string;
  requestedByName: string;
  canApprove: boolean;
  paymentReference: string | null;
}

const DISBURSEMENT_STATUS: Record<string, string> = {
  pending_formalization: "Pendiente formalizar",
  formalized: "Formalizado",
  replenished: "Repuesto",
  voided: "Anulado / Devuelto"
};

const REPLENISHMENT_STATUS: Record<string, string> = {
  pending_approval: "Pendiente aprobación",
  approved: "Aprobada",
  rejected: "Rechazada",
  paid: "Pagada"
};

export function PettyCashClient({
  canEdit,
  boxes,
  cashBoxOptions,
  profileOptions,
  disbursements,
  replenishments,
  conceptOptions,
  accountOptions,
  payable606Options,
  bankOptions,
  initialDisbursementSubmissionId
}: {
  canEdit: boolean;
  boxes: BoxItem[];
  cashBoxOptions: Array<{ id: string; name: string; currency: string }>;
  profileOptions: Array<{ id: string; name: string }>;
  disbursements: DisbursementItem[];
  replenishments: ReplenishmentItem[];
  conceptOptions: Array<{ id: string; name: string }>;
  accountOptions: Array<{ id: string; label: string }>;
  payable606Options: Array<{ id: string; label: string }>;
  bankOptions: Array<{ id: string; name: string; currency: string }>;
  initialDisbursementSubmissionId: string;
}) {
  const configureAction = useToastAction(configurePettyCashBoxAction);
  const [submissionId, setSubmissionId] = useState(initialDisbursementSubmissionId);
  const [disbursementDraft, setDisbursementDraft] = useState(() => emptyDisbursementDraft(new Date().toISOString().slice(0, 10)));
  const [draftNonce, setDraftNonce] = useState(0);
  const [draftWasPending, setDraftWasPending] = useState(false);

  const disburseAction = useToastAction(async (previous, formData) => {
    try {
      const result = await createPettyCashDisbursementAction(previous, formData);
      if (result.success) {
        setSubmissionId(window.crypto.randomUUID());
        setDisbursementDraft(emptyDisbursementDraft(new Date().toISOString().slice(0, 10)));
      } else {
        // El formulario se resetea al completar la acción: conserva lo enviado para reintentar.
        setDisbursementDraft(disbursementDraftFromFormData(formData));
      }
      return result;
    } catch {
      return { error: "No se pudo confirmar el vale por un problema de conexión. Revisa los vales antes de reenviar para evitar duplicados." };
    }
  });

  // El reset nativo del formulario (React 19, al completar la acción) pisa los campos con su
  // valor por defecto después de nuestro setState; al terminar la acción se remonta el formulario
  // para que el borrador restaurado se vea (si no, la caja vuelve a «Selecciona una caja»).
  useEffect(() => {
    if (draftWasPending && !disburseAction.pending) setDraftNonce((n) => n + 1);
    setDraftWasPending(disburseAction.pending);
  }, [disburseAction.pending, draftWasPending]);
  const returnAction = useToastAction(returnPettyCashSurplusAction);
  const formalizeAction = useToastAction(formalizePettyCashDisbursementAction);
  const requestReplAction = useToastAction(requestPettyCashReplenishmentAction);
  const decideReplAction = useToastAction(decidePettyCashReplenishmentAction);
  const payReplAction = useToastAction(payPettyCashReplenishmentAction);

  return (
    <div className="space-y-6">
      {canEdit ? (
        <Card>
          <CardHeader><CardTitle>Configurar caja chica</CardTitle></CardHeader>
          <CardContent>
            <form action={configureAction.submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="pc-cash-box">Caja con cuenta contable *</Label>
                <select id="pc-cash-box" name="cash_box_id" className="h-9 w-full rounded-md border bg-background px-2 text-sm" required>
                  {cashBoxOptions.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.currency})</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="pc-custodian">Custodio *</Label>
                <select id="pc-custodian" name="custodian_profile_id" className="h-9 w-full rounded-md border bg-background px-2 text-sm" required>
                  {profileOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="pc-supervisor">Supervisor (opcional)</Label>
                <select id="pc-supervisor" name="supervisor_profile_id" className="h-9 w-full rounded-md border bg-background px-2 text-sm" defaultValue="__none">
                  <option value="__none">Sin supervisor fijo</option>
                  {profileOptions.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="pc-fund">Fondo fijo *</Label>
                <Input id="pc-fund" name="permanent_fund_amount" type="number" min="0.01" step="0.01" required />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pc-max">Tope por vale (opcional)</Label>
                <Input id="pc-max" name="max_disbursement_amount" type="number" min="0.01" step="0.01" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="pc-threshold">Umbral reposición (opcional)</Label>
                <Input id="pc-threshold" name="replenishment_threshold_amount" type="number" min="0" step="0.01" />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <Button type="submit" size="sm" disabled={configureAction.pending || cashBoxOptions.length === 0}>
                  Guardar configuración
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader><CardTitle>Cajas chicas configuradas</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          {boxes.length === 0 ? <p className="text-muted-foreground">No hay cajas chicas configuradas todavía.</p> : null}
          {boxes.map((box) => (
            <div key={box.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
              <div>
                <p className="font-medium">{box.name} · Fondo fijo {fmtMoney(box.permanentFundAmount, box.currency)}</p>
                <p className="text-xs text-muted-foreground">
                  Saldo actual: {fmtMoney(box.balance, box.currency)} · Custodio: {box.custodianName}
                  {box.supervisorName ? ` · Supervisor: ${box.supervisorName}` : ""}
                  {box.maxDisbursementAmount ? ` · Tope: ${fmtMoney(box.maxDisbursementAmount, box.currency)}` : ""}
                </p>
              </div>
              {canEdit ? (
                <form action={requestReplAction.submit}>
                  <input type="hidden" name="petty_cash_box_id" value={box.id} />
                  <Button type="submit" size="sm" variant="outline" disabled={requestReplAction.pending}>
                    Solicitar reposición
                  </Button>
                </form>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>

      {canEdit && boxes.length > 0 ? (
        <Card>
          <CardHeader><CardTitle>Nuevo vale de caja chica</CardTitle></CardHeader>
          <CardContent>
            <form action={disburseAction.submit} key={draftNonce} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <input
                type="hidden"
                name="submission_id"
                value={submissionId}
              />
              {/* Mientras la acción está pendiente no se edita: el borrador restaurado tras un rechazo
                  reemplaza lo enviado y pisaría cualquier cambio hecho a mitad de vuelo. */}
              <fieldset disabled={disburseAction.pending} className="contents">
                <select
                  name="petty_cash_box_id"
                  className="h-9 rounded-md border bg-background px-2 text-sm"
                  value={disbursementDraft.petty_cash_box_id}
                  onChange={(event) => setDisbursementDraft({ ...disbursementDraft, petty_cash_box_id: event.target.value })}
                  required
                >
                  <option value="">Selecciona una caja</option>
                  {boxes.filter((b) => b.isActive).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <Input name="amount" type="number" min="0.01" step="0.01" placeholder="Monto" value={disbursementDraft.amount} onChange={(event) => setDisbursementDraft({ ...disbursementDraft, amount: event.target.value })} required />
                <Input name="disbursement_date" type="date" value={disbursementDraft.disbursement_date} onChange={(event) => setDisbursementDraft({ ...disbursementDraft, disbursement_date: event.target.value })} required />
                <Input name="beneficiary" placeholder="Beneficiario" value={disbursementDraft.beneficiary} onChange={(event) => setDisbursementDraft({ ...disbursementDraft, beneficiary: event.target.value })} required />
                <Input name="description" placeholder="Concepto / detalle" value={disbursementDraft.description} onChange={(event) => setDisbursementDraft({ ...disbursementDraft, description: event.target.value })} required />
                <div className="sm:col-span-2 lg:col-span-5">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={disburseAction.pending}
                  >
                    Registrar vale
                  </Button>
                </div>
              </fieldset>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader><CardTitle>Vales y formalización</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          {disbursements.length === 0 ? <p className="text-muted-foreground">No hay vales registrados.</p> : null}
          {disbursements.map((d) => (
            <div key={d.id} className="space-y-2 rounded-lg border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{d.date} · {d.beneficiary} · {d.description}</p>
                  <p className="text-xs text-muted-foreground">
                    Vale: {fmtMoney(d.amount, d.currency)} · Devuelto: {fmtMoney(d.returnedAmount, d.currency)} · Neto: {fmtMoney(d.netAmount, d.currency)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{DISBURSEMENT_STATUS[d.status] ?? d.status}</Badge>
                  {/* El asiento de un vale con 606 es el pago a proveedor (origen supplier_tax_payment): se consulta en Asientos. */}
                  {(d.status === "formalized" || d.status === "replenished") && d.formalizationKind !== "supplier_606" ? (
                    <Button asChild size="sm" variant="ghost">
                      <Link href={`/accounting/petty-cash?source_type=petty_cash_disbursement&source_id=${d.id}`}>Ver asiento</Link>
                    </Button>
                  ) : null}
                  {(d.status === "formalized" || d.status === "replenished") && d.formalizationKind === "supplier_606" && d.supplierTaxPaymentId ? (
                    <Button asChild size="sm" variant="ghost">
                      <Link href={`/accounting/petty-cash?source_type=supplier_tax_payment&source_id=${d.supplierTaxPaymentId}`}>Ver asiento</Link>
                    </Button>
                  ) : null}
                </div>
              </div>
              {canEdit && d.status === "pending_formalization" ? (
                <div className="flex flex-wrap gap-2">
                  <form action={returnAction.submit} className="flex items-center gap-2">
                    <input type="hidden" name="disbursement_id" value={d.id} />
                    <Input name="return_amount" type="number" min="0.01" step="0.01" placeholder="Sobrante" className="h-8 w-28" required />
                    <Button type="submit" size="sm" variant="outline" disabled={returnAction.pending}>Devolver sobrante</Button>
                  </form>
                  <form action={formalizeAction.submit} className="flex flex-wrap items-center gap-2">
                    <input type="hidden" name="disbursement_id" value={d.id} />
                    <input type="hidden" name="kind" value="minor_expense" />
                    <select name="concept_id" className="h-8 rounded-md border bg-background px-2 text-xs" defaultValue="__none">
                      <option value="__none">Concepto (opcional)</option>
                      {conceptOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                    <select name="expense_account_id" className="h-8 rounded-md border bg-background px-2 text-xs" defaultValue="__none">
                      <option value="__none">Cuenta gasto (si no usa concepto)</option>
                      {accountOptions.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                    </select>
                    <Button type="submit" size="sm" disabled={formalizeAction.pending}>Formalizar gasto</Button>
                  </form>
                  {payable606Options.length > 0 ? (
                    <form action={formalizeAction.submit} className="flex items-center gap-2">
                      <input type="hidden" name="disbursement_id" value={d.id} />
                      <input type="hidden" name="kind" value="supplier_606" />
                      <select name="payable_id" className="h-8 rounded-md border bg-background px-2 text-xs" required>
                        {payable606Options.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                      </select>
                      <Button type="submit" size="sm" variant="secondary" disabled={formalizeAction.pending}>Formalizar con 606</Button>
                    </form>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Reposiciones de caja chica</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          {replenishments.length === 0 ? <p className="text-muted-foreground">No hay reposiciones registradas.</p> : null}
          {replenishments.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3">
              <div>
                <p className="font-medium">{r.date} · {fmtMoney(r.totalAmount, r.currency)} · Solicitada por {r.requestedByName}</p>
                {r.paymentReference ? <p className="text-xs text-muted-foreground">Referencia: {r.paymentReference}</p> : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{REPLENISHMENT_STATUS[r.status] ?? r.status}</Badge>
                {r.status === "paid" ? (
                  <Button asChild size="sm" variant="ghost">
                    <Link href={`/accounting/petty-cash?source_type=petty_cash_replenishment&source_id=${r.id}`}>Ver asiento</Link>
                  </Button>
                ) : null}
                {canEdit && r.status === "pending_approval" && r.canApprove ? (
                  <div className="flex items-center gap-2">
                    <form action={decideReplAction.submit}>
                      <input type="hidden" name="replenishment_id" value={r.id} />
                      <input type="hidden" name="decision" value="approved" />
                      <Button type="submit" size="sm" disabled={decideReplAction.pending}>Aprobar</Button>
                    </form>
                    <form action={decideReplAction.submit}>
                      <input type="hidden" name="replenishment_id" value={r.id} />
                      <input type="hidden" name="decision" value="rejected" />
                      <Button type="submit" size="sm" variant="outline" disabled={decideReplAction.pending}>Rechazar</Button>
                    </form>
                  </div>
                ) : null}
                {canEdit && r.status === "approved" && !bankOptions.some((b) => b.currency === r.currency) ? (
                  <p className="text-xs text-muted-foreground">No hay una cuenta bancaria en {r.currency} con cuenta contable para pagar esta reposición.</p>
                ) : null}
                {canEdit && r.status === "approved" && bankOptions.some((b) => b.currency === r.currency) ? (
                  <form action={payReplAction.submit} className="flex items-center gap-2">
                    <input type="hidden" name="replenishment_id" value={r.id} />
                    <select name="bank_account_id" className="h-8 rounded-md border bg-background px-2 text-xs" required>
                      {bankOptions.filter((b) => b.currency === r.currency).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                    </select>
                    <Input name="payment_reference" placeholder="Ref. transferencia" className="h-8 w-36" />
                    <Button type="submit" size="sm" disabled={payReplAction.pending}>Pagar desde banco</Button>
                  </form>
                ) : null}
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
