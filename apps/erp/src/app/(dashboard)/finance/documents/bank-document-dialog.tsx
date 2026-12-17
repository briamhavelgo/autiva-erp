"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectEmpty,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import { HelpLabel } from "@/components/help-label";
import type { BankDocumentKind } from "@/lib/bank-documents";
import type { SupplierOpenPayables } from "@/lib/supplier-open-payables";
import { createTransactionAction } from "../actions";
import { calculateSuggestedBankTax015 } from "@/lib/bank-charges";
import { useToastAction } from "@/lib/use-toast-action";
import {
  AccountingAccountSelect,
  TransactionConceptSelect,
  type AccountingAccountOption,
  type BankAccountOption
} from "../finance-forms";
import { NewTransactionConceptDialog } from "../new-transaction-concept-dialog";
import { SupplierPayableField } from "../supplier-payable-field";
import { compatibleTransactionConcepts, type TransactionConceptOption } from "../transaction-concepts";

export interface BankDocumentInitial {
  accountId?: string;
  amount?: number;
  beneficiary?: string | null;
  beneficiaryBank?: string | null;
  beneficiaryAccount?: string | null;
  conceptId?: string | null;
  reference?: string | null;
  note?: string | null;
}

/** Registra un cheque o una transferencia (egreso de una cuenta bancaria). También sirve para «Clonar». */
export function BankDocumentDialog({
  kind,
  trigger,
  title,
  accounts,
  nextNumbers,
  concepts: initialConcepts,
  accountingAccounts,
  today,
  initial,
  suppliers = []
}: {
  kind: BankDocumentKind;
  trigger: ReactNode;
  title: string;
  accounts: BankAccountOption[];
  /** Siguiente número de cheque propuesto por cuenta. */
  nextNumbers: Record<string, string>;
  concepts: TransactionConceptOption[];
  accountingAccounts: AccountingAccountOption[];
  today: string;
  initial?: BankDocumentInitial;
  /** Proveedores con sus cuentas por pagar abiertas: avisan antes de registrar un pago que debería hacerse desde la CxP. */
  suppliers?: SupplierOpenPayables[];
}) {
  const startAccount = initial?.accountId && accounts.some((a) => a.id === initial.accountId) ? initial.accountId : (accounts[0]?.id ?? "");
  const [accountId, setAccountId] = useState(startAccount);
  const [number, setNumber] = useState(kind === "check" ? (nextNumbers[startAccount] ?? "") : "");
  const [concepts, setConcepts] = useState(initialConcepts);
  const [conceptId, setConceptId] = useState(initial?.conceptId ?? "");
  // Al clonar, el beneficiario que coincide con un proveedor lo preselecciona (y su aviso).
  const startSupplier = initial?.beneficiary ? (suppliers.find((s) => s.name.trim().toLowerCase() === initial.beneficiary!.trim().toLowerCase())?.id ?? "") : "";
  const [supplierId, setSupplierId] = useState(startSupplier);
  const [beneficiary, setBeneficiary] = useState(initial?.beneficiary ?? "");
  const [conceptDialogOpen, setConceptDialogOpen] = useState(false);
  const [chargeProposal, setChargeProposal] = useState<{
    linkedTransactionId: string;
    accountId: string;
    currency: string;
    suggestedAmount: number;
    date: string;
    exchangeRate: string;
  } | null>(null);
  const chargeToast = useToastAction(createTransactionAction);

  useEffect(() => {
    if (chargeToast.state && "success" in chargeToast.state && chargeToast.state.success) {
      setChargeProposal(null);
    }
  }, [chargeToast.state]);

  const handleCreateDocument = async (prevState: unknown, formData: FormData) => {
    const result = await createTransactionAction(prevState as never, formData);
    if (result && "success" in result && result.success && "transactionId" in result && result.transactionId) {
      const amt = Number(formData.get("amount") ?? 0);
      const suggested = calculateSuggestedBankTax015(amt);
      if (suggested > 0) {
        setChargeProposal({
          linkedTransactionId: String(result.transactionId),
          accountId,
          currency: account?.currency ?? "DOP",
          suggestedAmount: suggested,
          date: String(formData.get("date") ?? today),
          exchangeRate: String(formData.get("exchange_rate") ?? ""),
        });
      }
    }
    return result;
  };
  const compatible = compatibleTransactionConcepts(concepts, "bank", "expense");
  const conceptValue = compatible.some((concept) => concept.id === conceptId) ? conceptId : "";
  const account = accounts.find((a) => a.id === accountId);
  const idPrefix = `bank-doc-${kind}${initial ? "-clone" : ""}`;

  const reset = (open: boolean) => {
    if (!open) return;
    setAccountId(startAccount);
    setNumber(kind === "check" ? (nextNumbers[startAccount] ?? "") : "");
    setConceptId(initial?.conceptId ?? "");
    setSupplierId(startSupplier);
    setBeneficiary(initial?.beneficiary ?? "");
  };

  return (
    <>
      <FormDialog
        title={title}
        description={kind === "check"
          ? "Registra el cheque como egreso de la cuenta. Un cheque anulado conserva su número y no se puede reutilizar."
          : "Registra la transferencia como egreso de la cuenta, con los datos de la cuenta que recibe."}
        action={handleCreateDocument}
        submitLabel={kind === "check" ? "Registrar cheque" : "Registrar transferencia"}
        onOpenChange={reset}
        contentClassName="sm:max-w-xl"
        trigger={trigger}
      >
        <div className="space-y-3">
          <input type="hidden" name="source" value={accountId ? `bank:${accountId}` : ""} />
          <input type="hidden" name="type" value="expense" />
          <input type="hidden" name="document_kind" value={kind} />
          <div className="grid gap-2">
            <HelpLabel help="Cuenta bancaria de la que sale el dinero.">Cuenta bancaria *</HelpLabel>
            <Select
              value={accountId}
              onValueChange={(value) => {
                setAccountId(value);
                if (kind === "check") setNumber(nextNumbers[value] ?? "");
              }}
              required
            >
              <SelectTrigger><SelectValue placeholder="Selecciona la cuenta" /></SelectTrigger>
              <SelectContent>
                {accounts.length
                  ? accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name} ({a.currency})</SelectItem>)
                  : <SelectEmpty>No hay cuentas bancarias activas.</SelectEmpty>}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {kind === "check" ? (
              <div className="grid gap-2">
                <HelpLabel htmlFor={`${idPrefix}-number`} help="Se propone el siguiente número de la cuenta; puedes cambiarlo. No se puede repetir en la misma cuenta.">N.º de cheque *</HelpLabel>
                <Input id={`${idPrefix}-number`} name="document_number" value={number} onChange={(event) => setNumber(event.target.value)} maxLength={100} required />
              </div>
            ) : (
              <div className="grid gap-2">
                <HelpLabel htmlFor={`${idPrefix}-number`} help="Número de confirmación o de operación de la transferencia (opcional).">N.º de operación</HelpLabel>
                <Input id={`${idPrefix}-number`} name="document_number" maxLength={100} />
              </div>
            )}
            <div className="grid gap-2">
              <HelpLabel htmlFor={`${idPrefix}-date`} help="Fecha de emisión del cheque o de la transferencia.">Fecha *</HelpLabel>
              <Input id={`${idPrefix}-date`} name="date" type="date" defaultValue={today} required />
            </div>
          </div>
          <SupplierPayableField
            id={`${idPrefix}-supplier`}
            suppliers={suppliers}
            value={supplierId}
            onChange={(supplier) => {
              setSupplierId(supplier?.id ?? "");
              if (supplier) setBeneficiary(supplier.name.slice(0, 120));
            }}
          />
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <HelpLabel htmlFor={`${idPrefix}-beneficiary`} help="A quien se paga: nombre del proveedor o persona.">Beneficiario *</HelpLabel>
              <Input id={`${idPrefix}-beneficiary`} name="counterparty" value={beneficiary} onChange={(event) => setBeneficiary(event.target.value)} maxLength={120} required />
            </div>
            <div className="grid gap-2">
              <HelpLabel htmlFor={`${idPrefix}-amount`} help={`Valor ${kind === "check" ? "del cheque" : "de la transferencia"}${account ? ` en ${account.currency}` : ""}.`}>Monto *</HelpLabel>
              <Input id={`${idPrefix}-amount`} name="amount" type="number" min={0.01} step="0.01" defaultValue={initial?.amount ?? ""} required />
            </div>
          </div>
          {account?.currency === "USD" ? (
            <div className="grid gap-2">
              <HelpLabel htmlFor={`${idPrefix}-exchange-rate`} help="Pesos dominicanos por cada dólar el día del movimiento. Sin ella no se puede generar el asiento en pesos.">Tasa DOP por USD *</HelpLabel>
              <Input id={`${idPrefix}-exchange-rate`} name="exchange_rate" type="number" min="0.000001" step="0.000001" required />
            </div>
          ) : null}
          {kind === "transfer" ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <HelpLabel htmlFor={`${idPrefix}-bank`} help="Banco donde el beneficiario recibe la transferencia.">Banco del beneficiario</HelpLabel>
                <Input id={`${idPrefix}-bank`} name="beneficiary_bank" defaultValue={initial?.beneficiaryBank ?? ""} maxLength={120} />
              </div>
              <div className="grid gap-2">
                <HelpLabel htmlFor={`${idPrefix}-beneficiary-account`} help="Número de la cuenta del beneficiario.">Cuenta del beneficiario</HelpLabel>
                <Input id={`${idPrefix}-beneficiary-account`} name="beneficiary_account" defaultValue={initial?.beneficiaryAccount ?? ""} maxLength={60} />
              </div>
            </div>
          ) : null}
          <div className="grid gap-2">
            <HelpLabel htmlFor={`${idPrefix}-note`} help="Motivo del pago.">Detalle</HelpLabel>
            <Input id={`${idPrefix}-note`} name="note" defaultValue={initial?.note ?? ""} maxLength={500} />
          </div>
          <TransactionConceptSelect
            concepts={compatible}
            accounts={accountingAccounts}
            value={conceptValue}
            onChange={setConceptId}
            onCreate={() => setConceptDialogOpen(true)}
          />
          {!conceptValue ? (
            <AccountingAccountSelect
              name="counterparty_account_id"
              label="Contrapartida contable"
              accounts={accountingAccounts}
              hint="Opcional. Si queda vacía, el movimiento se guardará como «Sin asiento»."
            />
          ) : null}
          <div className="grid gap-2">
            <Label htmlFor={`${idPrefix}-reference`}>Referencia</Label>
            <Input id={`${idPrefix}-reference`} name="reference" defaultValue={initial?.reference ?? ""} maxLength={200} />
          </div>
        </div>
      </FormDialog>
      <NewTransactionConceptDialog
        open={conceptDialogOpen}
        onOpenChange={setConceptDialogOpen}
        scope="gasto"
        direction="salida"
        accounts={accountingAccounts}
        onCreated={(concept) => {
          setConcepts((current) => [...current.filter((item) => item.id !== concept.id), concept]);
          setConceptId(concept.id);
        }}
      />
      <Dialog open={Boolean(chargeProposal)} onOpenChange={(open) => !open && setChargeProposal(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>¿Registrar cargo bancario del 0.15 %?</DialogTitle>
            <DialogDescription>
              Puedes confirmar o ajustar el importe que descontó el banco, o bien omitirlo si este movimiento está exento.
            </DialogDescription>
          </DialogHeader>
          {chargeProposal ? (
            <form action={chargeToast.submit} className="space-y-3">
              <input type="hidden" name="source" value={`bank:${chargeProposal.accountId}`} />
              <input type="hidden" name="type" value="expense" />
              <input type="hidden" name="document_kind" value="bank_charge" />
              <input type="hidden" name="bank_charge_type" value="tax_015" />
              <input type="hidden" name="linked_transaction_id" value={chargeProposal.linkedTransactionId} />
              <input type="hidden" name="date" value={chargeProposal.date} />
              <input type="hidden" name="counterparty" value={account?.name ?? "Banco"} />
              {chargeProposal.currency === "USD" && chargeProposal.exchangeRate ? (
                <input type="hidden" name="exchange_rate" value={chargeProposal.exchangeRate} />
              ) : null}
              <div className="space-y-1">
                <Label htmlFor="suggested-015-amount">Importe del cargo ({chargeProposal.currency})</Label>
                <Input
                  id="suggested-015-amount"
                  name="amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  defaultValue={chargeProposal.suggestedAmount.toFixed(2)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="suggested-015-ncf">NCF (opcional)</Label>
                <Input id="suggested-015-ncf" name="ncf" maxLength={30} placeholder="Opcional" />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setChargeProposal(null)}>
                  Omitir
                </Button>
                <Button type="submit" disabled={chargeToast.pending}>
                  {chargeToast.pending ? "Registrando..." : "Confirmar cargo 0.15 %"}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
