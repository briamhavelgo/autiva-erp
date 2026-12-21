"use client";

import { Badge, Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import { Pencil, Plus } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { useToastAction } from "@/lib/use-toast-action";
import { useCan } from "@/components/permissions-context";
import { WORKSHOP_KINDS, WORKSHOP_KIND_LABELS, WORKSHOP_TEXT_LIMITS, workshopKindLabel, type WorkshopKind } from "@/lib/workshops";
import { createWorkshopAction, setWorkshopActiveAction, updateWorkshopAction } from "./actions";

export interface WorkshopRow {
  id: string;
  name: string;
  kind: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  specialty: string | null;
  notes: string | null;
  branch_id: string | null;
  branch_name: string | null;
  is_active: boolean;
  /** Vehículos con un conduce abierto hacia este taller. */
  vehicles_inside: number;
}

export interface BranchOption {
  id: string;
  name: string;
}

const NO_BRANCH = "none";

/** Campos del taller: se reutilizan en el alta y en la edición (con los valores actuales). */
function WorkshopFields({ idPrefix, workshop, branches }: { idPrefix: string; workshop?: WorkshopRow; branches: BranchOption[] }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="grid gap-2 md:col-span-2">
        <Label htmlFor={`${idPrefix}-name`}>Nombre *</Label>
        <Input id={`${idPrefix}-name`} name="name" required maxLength={WORKSHOP_TEXT_LIMITS.name} defaultValue={workshop?.name ?? ""} placeholder="Ej. Taller El Rápido" />
      </div>
      <div className="grid gap-2">
        <Label>Tipo</Label>
        <Select name="kind" defaultValue={workshop?.kind ?? "external"}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {WORKSHOP_KINDS.map((kind) => (
              <SelectItem key={kind} value={kind}>{WORKSHOP_KIND_LABELS[kind as WorkshopKind]}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Propio: del concesionario. Externo: de un tercero.</p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-specialty`}>Especialidad</Label>
        <Input id={`${idPrefix}-specialty`} name="specialty" maxLength={WORKSHOP_TEXT_LIMITS.specialty} defaultValue={workshop?.specialty ?? ""} placeholder="Mecánica, pintura, electricidad…" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-contact`}>Contacto</Label>
        <Input id={`${idPrefix}-contact`} name="contact_name" maxLength={WORKSHOP_TEXT_LIMITS.contact} defaultValue={workshop?.contact_name ?? ""} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-phone`}>Teléfono</Label>
        <Input id={`${idPrefix}-phone`} name="phone" maxLength={WORKSHOP_TEXT_LIMITS.phone} defaultValue={workshop?.phone ?? ""} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-email`}>Correo</Label>
        <Input id={`${idPrefix}-email`} name="email" type="email" maxLength={WORKSHOP_TEXT_LIMITS.email} defaultValue={workshop?.email ?? ""} />
      </div>
      <div className="grid gap-2">
        <Label>Sucursal</Label>
        <Select name="branch_id" defaultValue={workshop?.branch_id ?? NO_BRANCH}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_BRANCH}>Sin sucursal</SelectItem>
            {branches.map((branch) => (
              <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2 md:col-span-2">
        <Label htmlFor={`${idPrefix}-address`}>Dirección</Label>
        <Input id={`${idPrefix}-address`} name="address" maxLength={WORKSHOP_TEXT_LIMITS.address} defaultValue={workshop?.address ?? ""} />
      </div>
      <div className="grid gap-2 md:col-span-2">
        <Label htmlFor={`${idPrefix}-notes`}>Notas</Label>
        <Textarea id={`${idPrefix}-notes`} name="notes" rows={2} maxLength={WORKSHOP_TEXT_LIMITS.notes} defaultValue={workshop?.notes ?? ""} />
      </div>
    </div>
  );
}

function WorkshopActiveForm({ workshop }: { workshop: WorkshopRow }) {
  const { submit, pending } = useToastAction(setWorkshopActiveAction);
  return (
    <form action={submit}>
      <input type="hidden" name="workshop_id" value={workshop.id} />
      <input type="hidden" name="active" value={workshop.is_active ? "false" : "true"} />
      <Button type="submit" size="sm" variant="ghost" disabled={pending}>
        {workshop.is_active ? "Desactivar" : "Activar"}
      </Button>
    </form>
  );
}

export function WorkshopsTab({ workshops, branches }: { workshops: WorkshopRow[]; branches: BranchOption[] }) {
  const canManage = useCan("workshop.manage_workshops");
  const columns: Column<WorkshopRow>[] = [
    {
      key: "name",
      header: "Taller",
      sortValue: (w) => w.name,
      cell: (w) => (
        <div>
          <span className="font-medium">{w.name}</span>
          {w.specialty ? <span className="block text-xs text-muted-foreground">{w.specialty}</span> : null}
        </div>
      )
    },
    {
      key: "kind",
      header: "Tipo",
      sortValue: (w) => w.kind,
      hideOnMobile: true,
      cell: (w) => <Badge variant={w.kind === "own" ? "info" : "outline"}>{workshopKindLabel(w.kind)}</Badge>
    },
    {
      key: "contact",
      header: "Contacto",
      hideOnMobile: true,
      cell: (w) => (
        <div className="text-sm">
          <span>{w.contact_name ?? "-"}</span>
          {w.phone ? <span className="block text-xs text-muted-foreground">{w.phone}</span> : null}
        </div>
      )
    },
    { key: "branch", header: "Sucursal", hideOnMobile: true, sortValue: (w) => w.branch_name ?? "", cell: (w) => <span className="text-muted-foreground">{w.branch_name ?? "-"}</span> },
    {
      key: "inside",
      header: "Vehículos adentro",
      className: "text-right",
      sortValue: (w) => w.vehicles_inside,
      cell: (w) => <span className={w.vehicles_inside > 0 ? "font-medium" : "text-muted-foreground"}>{w.vehicles_inside}</span>
    },
    {
      key: "state",
      header: "Estado",
      sortValue: (w) => (w.is_active ? 0 : 1),
      cell: (w) => <Badge variant={w.is_active ? "success" : "outline"}>{w.is_active ? "Activo" : "Inactivo"}</Badge>
    },
    {
      key: "actions",
      header: "Acciones",
      mobileFullWidth: true,
      cell: (w) => canManage ? (
          <div className="flex flex-wrap items-center gap-1">
            <FormDialog
              title={`Editar ${w.name}`}
              description="Cambia los datos del taller. Los conduces ya registrados conservan su historial."
              action={updateWorkshopAction}
              submitLabel="Guardar cambios"
              hiddenInputs={[{ name: "workshop_id", value: w.id }]}
              contentClassName="sm:max-w-2xl"
              trigger={<Button type="button" size="sm" variant="outline"><Pencil className="mr-1 h-3.5 w-3.5" aria-hidden="true" />Editar</Button>}
            >
              <WorkshopFields idPrefix={`ws-${w.id}`} workshop={w} branches={branches} />
            </FormDialog>
            <WorkshopActiveForm workshop={w} />
          </div>
      ) : <span className="text-xs text-muted-foreground">—</span>
    }
  ];

  return (
    <DataTable
      data={workshops}
      columns={columns}
      searchKeys={["name", "specialty", "contact_name", "phone", "branch_name"]}
      searchPlaceholder="Buscar por nombre, especialidad, contacto o teléfono…"
      emptyTitle="Sin talleres"
      emptyDescription="Crea el primer taller para poder elegirlo al sacar un vehículo a taller o pintura."
      pageSize={10}
      toolbar={
        canManage ? (
          <FormDialog
            title="Nuevo taller"
            description="Registra un taller propio o externo al que se envían vehículos."
            action={createWorkshopAction}
            submitLabel="Crear taller"
            contentClassName="sm:max-w-2xl"
            trigger={<Button><Plus /> Nuevo taller</Button>}
          >
            <WorkshopFields idPrefix="ws-new" branches={branches} />
          </FormDialog>
        ) : undefined
      }
    />
  );
}
