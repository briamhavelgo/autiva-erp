"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { fmtDate, fmtMoneyDecimal } from "@/lib/format";
import { ISR_RETENTION_TYPES } from "@/lib/supplier-payment";
import { useToastAction } from "@/lib/use-toast-action";
import {
  batchApprovePaymentRequestsAction,
  cancelPaymentRequestAction,
  createPaymentRequestAction,
  decidePaymentRequestAction,
  executePaymentRequestAction,
  updatePaymentApprovalPolicyAction,
  validatePaymentRequestAction
} from "./actions";

export interface PaymentRequestRow {
  id: string;
  requestNo: number;
  requestType: "payable" | "cash_expense" | "advance";
  status: "requested" | "validated" | "approved" | "rejected" | "paid" | "cancelled";
  bankAccountId: string;
  bankAccountName: string;
  currency: string;
  amount: number;
  exchangeRate: number | null;
  requestedPaymentDate: string;
  preferredMethod: "transfer" | "check";
  beneficiaryName: string;
  payableId: string | null;
  description: string;
  requestedBy: string;
  requestedByName: string;
  requestedAt: string;
  validatedByName: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  rejectionReason: string | null;
  cancelReason: string | null;
  paidByName: string | null;
  paymentDate: string | null;
  paymentMethod: "transfer" | "check" | null;
  paymentReference: string | null;
  transactionId: string | null;
}

const STATUS_LABELS: Record<PaymentRequestRow["status"], string> = {
  requested: "Solicitada",
  validated: "Validada",
  approved: "Aprobada",
  rejected: "Rechazada",
  paid: "Pagada",
  cancelled: "Cancelada"
};

const TYPE_LABELS: Record<PaymentRequestRow["requestType"], string> = {
  payable: "Por pagar",
  cash_expense: "Egreso manual",
  advance: "Anticipo"
};

export function PaymentRequestsClient({
  canEdit,
  canApprove,
  canConfigurePolicy,
  currentUserId,
  initialPayableId,
  policy,
  requests,
  bankAccounts,
  payables,
  suppliers,
  taxDocuments,
  concepts,
  accountingAccounts
}: {
  canEdit: boolean;
  canApprove: boolean;
  canConfigurePolicy: boolean;
  currentUserId: string;
  initialPayableId: string;
  policy: { requireForManualBankExpenses: boolean; minAmountThreshold: number };
  requests: PaymentRequestRow[];
  bankAccounts: Array<{ id: string; name: string; currency: string }>;
  payables: Array<{ id: string; description: string; currency: string; remaining: number; supplierId: string | null; taxDocumentId: string | null }>;
  suppliers: Array<{ id: string; name: string }>;
  taxDocuments: Array<{ id: string; supplierId: string; ncf: string; currency: string; exchangeRate: number }>;
  concepts: Array<{ id: string; name: string; hasAccount: boolean }>;
  accountingAccounts: Array<{ id: string; label: string }>;
}) {
  const [requestType, setRequestType] = useState<"payable" | "cash_expense" | "advance">(
    initialPayableId ? "payable" : "cash_expense"
  );
  const [selectedBankId, setSelectedBankId] = useState(bankAccounts[0]?.id ?? "");
  const [selectedPayableId, setSelectedPayableId] = useState(initialPayableId || payables[0]?.id || "");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const policyAction = useToastAction(updatePaymentApprovalPolicyAction);
  const createAction = useToastAction(createPaymentRequestAction);
  const validateAction = useToastAction(validatePaymentRequestAction);
  const decideAction = useToastAction(decidePaymentRequestAction);
  const batchApproveAction = useToastAction(batchApprovePaymentRequestsAction);
  const cancelAction = useToastAction(cancelPaymentRequestAction);
  const executeAction = useToastAction(executePaymentRequestAction);

  const selectedBank = bankAccounts.find((b) => b.id === selectedBankId);
  const filteredRequests = statusFilter === "all"
    ? requests
    : requests.filter((r) => r.status === statusFilter);

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]);
  };

  return (
    <div className="space-y-6">
      {canConfigurePolicy ? (
        <Card>
          <CardHeader><CardTitle>Política de aprobación en egresos bancarios</CardTitle></CardHeader>
          <CardContent>
            <form action={policyAction.submit} className="flex flex-wrap items-end gap-4">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="require_for_manual_bank_expenses"
                  defaultChecked={policy.requireForManualBankExpenses}
                />
                Exigir solicitud aprobada para egresos bancarios manuales
              </label>
              <div className="space-y-1">
                <Label htmlFor="policy-threshold">Monto mínimo</Label>
                <Input
                  id="policy-threshold"
                  name="min_amount_threshold"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={policy.minAmountThreshold}
                  className="h-9 w-36"
                />
              </div>
              <Button type="submit" size="sm" variant="outline" disabled={policyAction.pending}>
                Guardar política
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {canEdit ? (
        <Card>
          <CardHeader><CardTitle>Nueva solicitud de pago</CardTitle></CardHeader>
          <CardContent>
            <form action={createAction.submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <Label htmlFor="pr-type">Tipo *</Label>
                <select
                  id="pr-type"
                  name="request_type"
                  value={requestType}
                  onChange={(e) => setRequestType(e.target.value as "payable" | "cash_expense" | "advance")}
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                >
                  <option value="cash_expense">Egreso bancario manual (Contado)</option>
                  <option value="payable">Cuenta por pagar (Por pagar)</option>
                  <option value="advance">Anticipo a proveedor</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="pr-bank">Cuenta bancaria *</Label>
                <select
                  id="pr-bank"
                  name="bank_account_id"
                  value={selectedBankId}
                  onChange={(e) => setSelectedBankId(e.target.value)}
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                  required
                >
                  {bankAccounts.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({b.currency})</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="pr-amount">Monto ({selectedBank?.currency ?? "DOP"}) *</Label>
                <Input id="pr-amount" name="amount" type="number" min="0.01" step="0.01" required />
              </div>

              <div className="space-y-1">
                <Label htmlFor="pr-method">Método preferido</Label>
                <select
                  id="pr-method"
                  name="preferred_method"
                  defaultValue="transfer"
                  className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                >
                  <option value="transfer">Transferencia (TRF)</option>
                  <option value="check">Cheque (Ch)</option>
                </select>
              </div>

              {requestType === "payable" ? (
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="pr-payable">Cuenta por pagar *</Label>
                  <select
                    id="pr-payable"
                    name="payable_id"
                    value={selectedPayableId}
                    onChange={(e) => setSelectedPayableId(e.target.value)}
                    className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                    required
                  >
                    {payables.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.description} · Disp. {fmtMoneyDecimal(p.remaining, p.currency)}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              {requestType === "advance" ? (
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="pr-supplier">Proveedor *</Label>
                  <select
                    id="pr-supplier"
                    name="supplier_id"
                    className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                    required
                  >
                    {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
              ) : null}

              {requestType === "cash_expense" ? (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="pr-concept">Concepto contable</Label>
                    <select id="pr-concept" name="concept_id" className="h-9 w-full rounded-md border bg-background px-2 text-sm" defaultValue="__none">
                      <option value="__none">Sin concepto (usar cuenta)</option>
                      {concepts.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}{c.hasAccount ? "" : " (sin cuenta)"}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="pr-account">Cuenta de gasto (opcional)</Label>
                    <select id="pr-account" name="counterparty_account_id" className="h-9 w-full rounded-md border bg-background px-2 text-sm" defaultValue="__none">
                      <option value="__none">Ninguna</option>
                      {accountingAccounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                    </select>
                  </div>
                </>
              ) : null}

              <div className="space-y-1">
                <Label htmlFor="pr-beneficiary">Beneficiario *</Label>
                <Input id="pr-beneficiary" name="beneficiary_name" placeholder="Nombre del beneficiario" required={requestType !== "payable"} />
              </div>

              <div className="space-y-1">
                <Label htmlFor="pr-date">Fecha solicitada</Label>
                <Input id="pr-date" name="requested_payment_date" type="date" defaultValue={new Date().toISOString().slice(0, 10)} />
              </div>

              {selectedBank?.currency === "USD" ? (
                <div className="space-y-1">
                  <Label htmlFor="pr-rate">Tasa USD *</Label>
                  <Input id="pr-rate" name="exchange_rate" type="number" min="0.0001" step="0.0001" required />
                </div>
              ) : null}

              {requestType === "payable" && taxDocuments.length > 0 ? (
                <>
                  <div className="space-y-1">
                    <Label htmlFor="pr-doc">NCF 606 (opcional)</Label>
                    <select id="pr-doc" name="supplier_tax_document_id" className="h-9 w-full rounded-md border bg-background px-2 text-sm" defaultValue="__none">
                      <option value="__none">Sin NCF</option>
                      {taxDocuments.map((d) => <option key={d.id} value={d.id}>{d.ncf} ({d.currency})</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="pr-itbis">ITBIS retenido</Label>
                    <Input id="pr-itbis" name="itbis_retained" type="number" min="0" step="0.01" defaultValue="0" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="pr-isr-type">Tipo ISR</Label>
                    <select id="pr-isr-type" name="isr_retention_type" className="h-9 w-full rounded-md border bg-background px-2 text-sm" defaultValue="__none">
                      <option value="__none">Sin retención ISR</option>
                      {ISR_RETENTION_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="pr-isr">ISR retenido</Label>
                    <Input id="pr-isr" name="isr_retained" type="number" min="0" step="0.01" defaultValue="0" />
                  </div>
                </>
              ) : null}

              <div className="space-y-1 sm:col-span-2 lg:col-span-4">
                <Label htmlFor="pr-desc">Descripción / motivo del pago *</Label>
                <Input id="pr-desc" name="description" minLength={3} maxLength={300} required />
              </div>

              <div className="sm:col-span-2 lg:col-span-4">
                <Button type="submit" size="sm" disabled={createAction.pending || bankAccounts.length === 0}>
                  Crear solicitud de pago
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3 space-y-0">
          <CardTitle>Listado de solicitudes</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "requested", "validated", "approved", "paid", "rejected", "cancelled"] as const).map((status) => (
              <Button
                key={status}
                type="button"
                size="sm"
                variant={statusFilter === status ? "default" : "outline"}
                onClick={() => setStatusFilter(status)}
              >
                {status === "all" ? "Todas" : STATUS_LABELS[status]}
              </Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {canApprove && selectedIds.length > 0 ? (
            <form action={batchApproveAction.submit} className="flex items-center justify-between rounded-lg border bg-muted/40 p-3">
              <span>{selectedIds.length} solicitud(es) seleccionadas para aprobación masiva</span>
              <div className="flex items-center gap-2">
                {selectedIds.map((id) => (
                  <input key={id} type="hidden" name="request_ids" value={id} />
                ))}
                <Button type="submit" size="sm" disabled={batchApproveAction.pending}>
                  Aprobar seleccionadas
                </Button>
              </div>
            </form>
          ) : null}

          {filteredRequests.length === 0 ? (
            <p className="text-muted-foreground">No hay solicitudes en este filtro.</p>
          ) : null}

          {filteredRequests.map((req) => {
            const canDecideRow = canApprove
              && (req.status === "requested" || req.status === "validated")
              && req.requestedBy !== currentUserId;
            return (
              <div key={req.id} className="space-y-2 rounded-lg border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2">
                    {canDecideRow ? (
                      <input
                        type="checkbox"
                        aria-label={`Seleccionar solicitud #${req.requestNo}`}
                        checked={selectedIds.includes(req.id)}
                        onChange={() => toggleSelected(req.id)}
                        className="mt-1"
                      />
                    ) : null}
                    <div>
                      <p className="font-medium">
                        #{req.requestNo} · {TYPE_LABELS[req.requestType]} · {req.beneficiaryName} · {fmtMoneyDecimal(req.amount, req.currency)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Banco: {req.bankAccountName} · Fecha sol.: {fmtDate(req.requestedPaymentDate)} · Solicitó: {req.requestedByName}
                        {req.validatedByName ? ` · Validó: ${req.validatedByName}` : ""}
                        {req.decidedByName ? ` · Decidió: ${req.decidedByName}` : ""}
                        {req.paidByName ? ` · Pagó: ${req.paidByName} (${req.paymentMethod === "check" ? "Cheque" : "TRF"}${req.paymentReference ? ` ${req.paymentReference}` : ""})` : ""}
                      </p>
                      <p className="text-xs">{req.description}</p>
                      {req.rejectionReason ? (
                        <p className="text-xs text-destructive">Motivo de rechazo: {req.rejectionReason}</p>
                      ) : null}
                      {req.cancelReason ? (
                        <p className="text-xs text-muted-foreground">Motivo de cancelación: {req.cancelReason}</p>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={req.status === "rejected" ? "destructive" : req.status === "paid" || req.status === "approved" ? "default" : "outline"}>
                      {STATUS_LABELS[req.status]}
                    </Badge>
                    {req.transactionId ? (
                      <Button asChild size="sm" variant="ghost">
                        <Link href={`/finance/movements/${req.transactionId}`}>Ver movimiento / asiento</Link>
                      </Button>
                    ) : null}
                    {req.payableId ? (
                      <Button asChild size="sm" variant="ghost">
                        <Link href={`/finance/payables/${req.payableId}`}>Ver CxP</Link>
                      </Button>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canEdit && req.status === "requested" ? (
                    <form action={validateAction.submit}>
                      <input type="hidden" name="request_id" value={req.id} />
                      <Button type="submit" size="sm" variant="outline" disabled={validateAction.pending}>
                        Validar
                      </Button>
                    </form>
                  ) : null}

                  {canDecideRow ? (
                    <>
                      <form action={decideAction.submit}>
                        <input type="hidden" name="request_id" value={req.id} />
                        <input type="hidden" name="decision" value="approved" />
                        <Button type="submit" size="sm" disabled={decideAction.pending}>
                          Aprobar
                        </Button>
                      </form>
                      <form action={decideAction.submit} className="flex items-center gap-1">
                        <input type="hidden" name="request_id" value={req.id} />
                        <input type="hidden" name="decision" value="rejected" />
                        <Input name="reason" placeholder="Motivo rechazo" className="h-8 w-40" minLength={5} required />
                        <Button type="submit" size="sm" variant="destructive" disabled={decideAction.pending}>
                          Rechazar
                        </Button>
                      </form>
                    </>
                  ) : null}

                  {canEdit && req.status === "approved" ? (
                    <>
                      <form action={executeAction.submit} className="flex flex-wrap items-center gap-1">
                        <input type="hidden" name="request_id" value={req.id} />
                        <input type="hidden" name="method" value="transfer" />
                        <Input name="payment_date" type="date" defaultValue={req.requestedPaymentDate} className="h-8 w-36" required />
                        <Input name="reference" placeholder="Ref. transferencia" className="h-8 w-36" />
                        {req.currency === "USD" ? (
                          <Input name="exchange_rate" type="number" step="0.0001" defaultValue={req.exchangeRate ?? ""} placeholder="Tasa" className="h-8 w-24" required />
                        ) : null}
                        <Button type="submit" size="sm" disabled={executeAction.pending}>Pagar TRF</Button>
                      </form>
                      <form action={executeAction.submit} className="flex flex-wrap items-center gap-1">
                        <input type="hidden" name="request_id" value={req.id} />
                        <input type="hidden" name="method" value="check" />
                        <Input name="payment_date" type="date" defaultValue={req.requestedPaymentDate} className="h-8 w-36" required />
                        <Input name="reference" placeholder="Nro. cheque *" className="h-8 w-32" required />
                        {req.currency === "USD" ? (
                          <Input name="exchange_rate" type="number" step="0.0001" defaultValue={req.exchangeRate ?? ""} placeholder="Tasa" className="h-8 w-24" required />
                        ) : null}
                        <Button type="submit" size="sm" variant="secondary" disabled={executeAction.pending}>Pagar Ch</Button>
                      </form>
                    </>
                  ) : null}

                  {canEdit && (req.status === "requested" || req.status === "validated" || req.status === "approved") && (req.requestedBy === currentUserId || canApprove) ? (
                    <form action={cancelAction.submit} className="flex items-center gap-1">
                      <input type="hidden" name="request_id" value={req.id} />
                      <Input name="reason" placeholder="Motivo cancelación" className="h-8 w-36" minLength={5} required />
                      <Button type="submit" size="sm" variant="ghost" disabled={cancelAction.pending}>
                        Cancelar
                      </Button>
                    </form>
                  ) : null}
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
