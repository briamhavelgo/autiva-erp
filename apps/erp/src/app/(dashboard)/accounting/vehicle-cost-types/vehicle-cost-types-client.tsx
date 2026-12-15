"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import {
  createVehicleCostTypeAction,
  toggleVehicleCostTypeAction,
  updateVehicleCostTypeAction,
} from "./actions";

export type VehicleCostTypeRow = {
  id: string;
  code: string;
  name: string;
  default_capitalization: "capitalize" | "expense" | "exclude" | string;
  is_active: boolean;
  is_system: boolean;
  sort_order: number;
};

const CAPITALIZATION_LABELS: Record<string, string> = {
  capitalize: "Capitalizar al inventario",
  expense: "Gasto del período",
  exclude: "Excluir",
};

export function VehicleCostTypesClient({
  types,
  canEdit,
}: {
  types: VehicleCostTypeRow[];
  canEdit: boolean;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<VehicleCostTypeRow | null>(null);

  const create = useToastAction(createVehicleCostTypeAction);
  const update = useToastAction(updateVehicleCostTypeAction);
  const toggle = useToastAction(toggleVehicleCostTypeAction);

  useEffect(() => {
    if (create.state && "success" in create.state && create.state.success) {
      setCreateOpen(false);
    }
  }, [create.state]);

  useEffect(() => {
    if (update.state && "success" in update.state && update.state.success) {
      setEditing(null);
    }
  }, [update.state]);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <CardTitle className="text-base">Tipos de costo por vehículo ({types.length})</CardTitle>
          {canEdit ? (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Nuevo tipo de costo
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Nombre</th>
                  <th className="py-2 pr-4 font-medium">Código</th>
                  <th className="py-2 pr-4 font-medium">Tratamiento propuesto</th>
                  <th className="py-2 pr-4 font-medium">Estado</th>
                  {canEdit ? <th className="py-2 text-right font-medium">Acciones</th> : null}
                </tr>
              </thead>
              <tbody className="divide-y">
                {types.map((t) => {
                  const isProtected = t.is_system || t.code === "purchase";
                  return (
                    <tr key={t.id}>
                      <td className="py-2.5 pr-4 font-medium">
                        <div className="flex items-center gap-2">
                          <span>{t.name}</span>
                          {isProtected ? (
                            <Badge variant="outline" className="text-xs">
                              Sistema
                            </Badge>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 font-mono text-xs text-muted-foreground">
                        {t.code}
                      </td>
                      <td className="py-2.5 pr-4">
                        {CAPITALIZATION_LABELS[t.default_capitalization] ?? t.default_capitalization}
                      </td>
                      <td className="py-2.5 pr-4">
                        <Badge variant={t.is_active ? "default" : "secondary"}>
                          {t.is_active ? "Activo" : "Inactivo"}
                        </Badge>
                      </td>
                      {canEdit ? (
                        <td className="py-2.5 text-right">
                          <div className="inline-flex items-center gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => setEditing(t)}
                              title={
                                isProtected
                                  ? "Editar tratamiento propuesto (el nombre Compra está protegido)"
                                  : "Editar tipo de costo"
                              }
                            >
                              <Pencil className="mr-1 h-3.5 w-3.5" />
                              Editar
                            </Button>
                            {!isProtected ? (
                              <form action={toggle.submit}>
                                <input type="hidden" name="id" value={t.id} />
                                <input
                                  type="hidden"
                                  name="isActive"
                                  value={t.is_active ? "false" : "true"}
                                />
                                <Button
                                  type="submit"
                                  variant="ghost"
                                  size="sm"
                                  disabled={toggle.pending}
                                >
                                  {t.is_active ? "Desactivar" : "Activar"}
                                </Button>
                              </form>
                            ) : null}
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nuevo tipo de costo por vehículo</DialogTitle>
          </DialogHeader>
          <form action={create.submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="new-cost-type-name">Nombre</Label>
              <Input
                id="new-cost-type-name"
                name="name"
                required
                maxLength={80}
                placeholder="Ej: Gestoría / Placa"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-cost-type-cap">Tratamiento contable propuesto</Label>
              <Select name="defaultCapitalization" defaultValue="capitalize">
                <SelectTrigger id="new-cost-type-cap">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="capitalize">Capitalizar al inventario</SelectItem>
                  <SelectItem value="expense">Gasto del período</SelectItem>
                  <SelectItem value="exclude">Excluir</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={create.pending}>
                {create.pending ? "Guardando..." : "Crear tipo"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editing)} onOpenChange={(open: boolean) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar tipo de costo</DialogTitle>
          </DialogHeader>
          {editing ? (
            <form action={update.submit} className="space-y-4">
              <input type="hidden" name="id" value={editing.id} />
              <div className="space-y-1.5">
                <Label htmlFor="edit-cost-type-name">Nombre</Label>
                <Input
                  id="edit-cost-type-name"
                  name="name"
                  required
                  maxLength={80}
                  defaultValue={editing.name}
                  readOnly={editing.is_system || editing.code === "purchase"}
                />
                {editing.is_system || editing.code === "purchase" ? (
                  <p className="text-xs text-muted-foreground">
                    El nombre &quot;Compra&quot; está protegido por el sistema.
                  </p>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-cost-type-cap">Tratamiento contable propuesto</Label>
                <Select
                  name="defaultCapitalization"
                  defaultValue={editing.default_capitalization}
                >
                  <SelectTrigger id="edit-cost-type-cap">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="capitalize">Capitalizar al inventario</SelectItem>
                    <SelectItem value="expense">Gasto del período</SelectItem>
                    <SelectItem value="exclude">Excluir</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={update.pending}>
                  {update.pending ? "Guardando..." : "Guardar cambios"}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
