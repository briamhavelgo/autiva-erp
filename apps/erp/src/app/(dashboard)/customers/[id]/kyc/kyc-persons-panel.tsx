"use client";

import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, Input, Label } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { fmtDate } from "@/lib/format";
import { REMOVAL_REASON_MAX, RETENTION_NOTICE } from "@/lib/retention";
import { ID_DOC_TYPE_LABELS, RELATED_ROLE_LABELS } from "@/lib/kyc";
import { addRelatedPersonAction, removeRelatedPersonAction } from "../../kyc-actions";

export interface RelatedPersonView {
  id: string;
  role: "representative" | "beneficial_owner";
  fullName: string;
  idType: string;
  idMasked: string;
  nationality: string | null;
  position: string | null;
  ownershipPct: number | null;
  isPep: boolean;
}

export interface RemovedPersonView {
  id: string;
  role: "representative" | "beneficial_owner";
  fullName: string;
  removedAt: string;
  reason: string | null;
}

const selectClass = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function RemoveButton({ personId }: { personId: string }) {
  const { submit, pending } = useToastAction(removeRelatedPersonAction);
  return (
    <form action={submit} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="person_id" value={personId} />
      <Input name="reason" required minLength={5} maxLength={REMOVAL_REASON_MAX} placeholder="Motivo del retiro" aria-label="Motivo del retiro" className="h-9 w-56" autoComplete="off" />
      <Button type="submit" variant="outline" size="sm" disabled={pending}>{pending ? "Quitando…" : "Quitar"}</Button>
    </form>
  );
}

export function KycPersonsPanel({
  customerId,
  isCompany,
  persons,
  removedPersons = [],
  beneficialOwnerThresholdPct
}: {
  customerId: string;
  isCompany: boolean;
  persons: RelatedPersonView[];
  /** Personas retiradas de la ficha: se conservan 10 años y solo se consultan. */
  removedPersons?: RemovedPersonView[];
  beneficialOwnerThresholdPct: number;
}) {
  const { submit, pending } = useToastAction(addRelatedPersonAction);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Representantes y beneficiarios finales</CardTitle>
        <CardDescription>
          {isCompany
            ? `Beneficiario final: la persona física dueña o que controla la empresa (referencia: ${beneficialOwnerThresholdPct} % o más de participación). Agrega también a quien actúa en su nombre.`
            : "Agrega a quien actúa en nombre del cliente, o a la persona en cuyo beneficio se hace la compra si no es el cliente."}
          {" "}{RETENTION_NOTICE}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {persons.length ? (
          <ul className="divide-y rounded-md border">
            {persons.map((person) => (
              <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                <div className="space-y-1">
                  <p className="font-medium">{person.fullName}</p>
                  <p className="text-xs text-muted-foreground">
                    {ID_DOC_TYPE_LABELS[person.idType as keyof typeof ID_DOC_TYPE_LABELS] ?? person.idType} {person.idMasked}
                    {person.nationality ? ` · ${person.nationality}` : ""}
                    {person.position ? ` · ${person.position}` : ""}
                    {person.ownershipPct !== null ? ` · ${person.ownershipPct} % de participación` : ""}
                  </p>
                  <div className="flex gap-2">
                    <Badge variant="outline">{RELATED_ROLE_LABELS[person.role]}</Badge>
                    {person.isPep ? <Badge variant="warning">PEP</Badge> : null}
                  </div>
                </div>
                <RemoveButton personId={person.id} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Todavía no hay representantes ni beneficiarios finales registrados.</p>
        )}

        {removedPersons.length ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">Retirados de la ficha (se conservan 10 años)</p>
            <ul className="divide-y rounded-md border px-3 text-sm text-muted-foreground">
              {removedPersons.map((person) => (
                <li key={person.id} className="py-2">
                  <span className="font-medium text-foreground">{person.fullName}</span>
                  <span className="text-xs"> · {RELATED_ROLE_LABELS[person.role]} · retirado el {fmtDate(person.removedAt)}</span>
                  {person.reason ? <span className="block text-xs [overflow-wrap:anywhere]">Motivo: {person.reason}</span> : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* Al crecer la lista el formulario se reinicia; si falla, conserva lo escrito. */}
        <form key={persons.length} action={submit} className="space-y-4 rounded-md border p-4">
          <input type="hidden" name="customer_id" value={customerId} />
          <p className="text-sm font-medium">Agregar persona</p>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="person_role">Rol *</Label>
              <select id="person_role" name="role" defaultValue={isCompany ? "beneficial_owner" : "representative"} className={selectClass}>
                <option value="beneficial_owner">{RELATED_ROLE_LABELS.beneficial_owner}</option>
                <option value="representative">{RELATED_ROLE_LABELS.representative}</option>
              </select>
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label htmlFor="person_full_name">Nombre completo *</Label>
              <Input id="person_full_name" name="full_name" required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="person_id_type">Documento</Label>
              <select id="person_id_type" name="id_type" defaultValue="cedula" className={selectClass}>
                {Object.entries(ID_DOC_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="person_id_number">Número</Label>
              <Input id="person_id_number" name="id_number" autoComplete="off" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="person_nationality">Nacionalidad</Label>
              <Input id="person_nationality" name="nationality" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="person_position">Cargo</Label>
              <Input id="person_position" name="position" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="person_pct">Participación % (beneficiario final)</Label>
              <Input id="person_pct" name="ownership_pct" inputMode="decimal" placeholder="25" />
            </div>
            <div className="flex items-end gap-2 pb-2">
              <Checkbox id="person_pep" name="is_pep" />
              <Label htmlFor="person_pep">Es PEP</Label>
            </div>
          </div>
          <Button type="submit" disabled={pending}>{pending ? "Agregando…" : "Agregar"}</Button>
        </form>
      </CardContent>
    </Card>
  );
}
