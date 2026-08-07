"use client";

import { Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Button } from "@eltanque/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { createBankAccountAction, createCashBoxAction, createPayableAction, createTransactionAction, registerReceiptAction, settlePayableAction } from "./actions";

export function BankAccountForm() {
  const { submit, pending } = useToastAction(createBankAccountAction);
  return (
    <form action={submit} className="grid gap-3 md:grid-cols-2">
      <div className="grid gap-1"><Label htmlFor="ba-bank">Banco *</Label><Input id="ba-bank" name="bank_name" required /></div>
      <div className="grid gap-1"><Label htmlFor="ba-name">Titular</Label><Input id="ba-name" name="account_name" /></div>
      <div className="grid gap-1"><Label htmlFor="ba-number">Número de cuenta</Label><Input id="ba-number" name="account_number" /></div>
      <div className="grid gap-1">
        <Label>Moneda</Label>
        <Select name="currency" defaultValue="DOP">
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
        </Select>
      </div>
      <div className="md:col-span-2"><Button type="submit" size="sm" disabled={pending}>Crear cuenta</Button></div>
    </form>
  );
}

export function TransactionForm({ accounts, costCenters }: { accounts: { id: string; label: string }[]; costCenters: { id: string; name: string }[] }) {
  const { submit, pending } = useToastAction(createTransactionAction);
  return (
    <form action={submit} className="grid gap-3 md:grid-cols-2">
      <div className="grid gap-1">
        <Label>Cuenta *</Label>
        <Select name="account_id" required>
          <SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger>
          <SelectContent>
            {accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1">
        <Label>Tipo</Label>
        <Select name="kind" defaultValue="deposit">
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="deposit">Depósito (entrada)</SelectItem><SelectItem value="withdrawal">Retiro (salida)</SelectItem></SelectContent>
        </Select>
      </div>
      <div className="grid gap-1"><Label htmlFor="tx-amount">Monto *</Label><Input id="tx-amount" name="amount" type="number" min={1} step="0.01" required /></div>
      <div className="grid gap-1">
        <Label>Moneda</Label>
        <Select name="currency" defaultValue="DOP">
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
        </Select>
      </div>
      <div className="grid gap-1"><Label htmlFor="tx-concept">Concepto</Label><Input id="tx-concept" name="concept" /></div>
      <div className="grid gap-1">
        <Label>Centro de costo</Label>
        <Select name="cost_center_id">
          <SelectTrigger><SelectValue placeholder="Ninguno" /></SelectTrigger>
          <SelectContent>
            {costCenters.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="md:col-span-2"><Button type="submit" size="sm" disabled={pending}>Registrar movimiento</Button></div>
    </form>
  );
}

export function CashBoxForm() {
  const { submit, pending } = useToastAction(createCashBoxAction);
  return (
    <form action={submit} className="grid gap-3 md:grid-cols-2">
      <div className="grid gap-1"><Label htmlFor="cb-name">Nombre</Label><Input id="cb-name" name="name" defaultValue="Caja principal" /></div>
      <div className="grid gap-1"><Label htmlFor="cb-balance">Saldo inicial</Label><Input id="cb-balance" name="balance" type="number" min={0} step="0.01" defaultValue={0} /></div>
      <div className="grid gap-1">
        <Label>Moneda</Label>
        <Select name="currency" defaultValue="DOP">
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
        </Select>
      </div>
      <div className="md:col-span-2"><Button type="submit" size="sm" disabled={pending}>Crear caja</Button></div>
    </form>
  );
}

export function PayableForm({ suppliers }: { suppliers: { id: string; name: string }[] }) {
  const { submit, pending } = useToastAction(createPayableAction);
  return (
    <form action={submit} className="grid gap-3 md:grid-cols-2">
      <div className="grid gap-1"><Label htmlFor="pa-desc">Descripción *</Label><Input id="pa-desc" name="description" required /></div>
      <div className="grid gap-1"><Label htmlFor="pa-amount">Monto *</Label><Input id="pa-amount" name="amount" type="number" min={1} step="0.01" required /></div>
      <div className="grid gap-1">
        <Label>Moneda</Label>
        <Select name="currency" defaultValue="DOP">
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
        </Select>
      </div>
      <div className="grid gap-1"><Label htmlFor="pa-due">Vence</Label><Input id="pa-due" name="due_date" type="date" /></div>
      <div className="grid gap-1 md:col-span-2">
        <Label>Proveedor</Label>
        <Select name="supplier_id">
          <SelectTrigger><SelectValue placeholder="Ninguno" /></SelectTrigger>
          <SelectContent>
            {suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="md:col-span-2"><Button type="submit" size="sm" disabled={pending}>Registrar cuenta</Button></div>
    </form>
  );
}

export function SettlePayable({ payableId }: { payableId: string }) {
  return (
    <form action={settlePayableAction}>
      <input type="hidden" name="payable_id" value={payableId} />
      <Button type="submit" size="sm" variant="outline">Pagar</Button>
    </form>
  );
}

export function ReceiptForm({ receivableId, remaining }: { receivableId: string; remaining: number }) {
  return (
    <form action={registerReceiptAction} className="flex items-center gap-2">
      <input type="hidden" name="receivable_id" value={receivableId} />
      <Input name="amount" type="number" min={1} max={remaining} step="0.01" className="h-8 w-28" />
      <Button type="submit" size="sm" variant="outline">Cobrar</Button>
    </form>
  );
}
