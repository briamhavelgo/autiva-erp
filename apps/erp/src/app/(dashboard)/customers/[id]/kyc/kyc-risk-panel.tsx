"use client";

import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { RISK_LEVEL_LABELS, RISK_LEVELS } from "@/lib/kyc";
import { approvePepAction, markKycReviewedAction, overrideRiskAction } from "../../kyc-actions";

const selectClass = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function KycRiskPanel({
  customerId,
  canManage,
  pepNeedsApproval,
  overrideLevel,
  overrideReason
}: {
  customerId: string;
  canManage: boolean;
  pepNeedsApproval: boolean;
  overrideLevel: string | null;
  overrideReason: string | null;
}) {
  const review = useToastAction(markKycReviewedAction);
  const approve = useToastAction(approvePepAction);
  const override = useToastAction(overrideRiskAction);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Revisión y aprobaciones</CardTitle>
        <CardDescription>
          Al dar la ficha por revisada se fija la próxima revisión: cada año para un cliente habitual (2 o más operaciones en 12 meses) y cada dos años para uno ocasional.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <form action={review.submit} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="customer_id" value={customerId} />
          <Button type="submit" disabled={review.pending}>{review.pending ? "Registrando…" : "Dar la ficha por revisada hoy"}</Button>
        </form>

        {canManage ? (
          <>
            {pepNeedsApproval ? (
              <form action={approve.submit} className="space-y-2 rounded-md border border-warning/40 p-4">
                <input type="hidden" name="customer_id" value={customerId} />
                <p className="text-sm font-medium">Aprobación de la alta gerencia (PEP)</p>
                <p className="text-xs text-muted-foreground">
                  La Norma exige esta aprobación antes de establecer o continuar la relación con una persona expuesta políticamente, junto con la identificación del origen de sus fondos y un monitoreo reforzado.
                </p>
                <Button type="submit" variant="outline" disabled={approve.pending}>{approve.pending ? "Registrando…" : "Registrar mi aprobación"}</Button>
              </form>
            ) : null}

            <form action={override.submit} className="space-y-3 rounded-md border p-4">
              <input type="hidden" name="customer_id" value={customerId} />
              <p className="text-sm font-medium">Ajustar el nivel de riesgo manualmente</p>
              <p className="text-xs text-muted-foreground">Úsalo cuando el criterio del responsable de cumplimiento difiera del cálculo. Deja el nivel vacío para volver al cálculo automático.</p>
              <div className="grid gap-3 md:grid-cols-3">
                <div className="grid gap-2">
                  <Label htmlFor="override_level">Nivel</Label>
                  <select id="override_level" name="level" defaultValue={overrideLevel ?? ""} className={selectClass}>
                    <option value="">Automático</option>
                    {RISK_LEVELS.map((level) => <option key={level} value={level}>{RISK_LEVEL_LABELS[level]}</option>)}
                  </select>
                </div>
                <div className="grid gap-2 md:col-span-2">
                  <Label htmlFor="override_reason">Motivo</Label>
                  <Input id="override_reason" name="reason" defaultValue={overrideReason ?? ""} maxLength={500} />
                </div>
              </div>
              <Button type="submit" variant="outline" disabled={override.pending}>{override.pending ? "Guardando…" : "Guardar ajuste"}</Button>
            </form>
          </>
        ) : (
          <p className="text-xs text-muted-foreground">La aprobación de un PEP y el ajuste manual del riesgo los registra el dueño, el administrador o un gerente.</p>
        )}
      </CardContent>
    </Card>
  );
}
