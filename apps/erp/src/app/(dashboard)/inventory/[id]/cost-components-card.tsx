"use client";

import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { fmtMoney } from "@/lib/format";
import { useToastAction } from "@/lib/use-toast-action";
import { addVehicleCostComponentAction, validateVehicleCostComponentAction } from "./cost-actions";

const CONCEPT_LABELS: Record<string, string> = {
  purchase: "Compra",
  freight: "Flete",
  insurance: "Seguro",
  customs: "Aduana",
  non_recoverable_tax: "Impuesto no recuperable",
  transport: "Transporte",
  repair: "Reparación",
  other: "Otro"
};

const CAPITALIZATION_LABELS: Record<string, string> = {
  capitalize: "Capitalizar",
  expense: "Gasto",
  exclude: "Excluir"
};

interface CostComponent {
  id: string;
  concept: string;
  amount: number;
  currency: string;
  base_amount: number;
  capitalization: string;
  validation_status: string;
  document_ref: string | null;
}

function ComponentRow({ vehicleId, component, canValidate }: { vehicleId: string; component: CostComponent; canValidate: boolean }) {
  const validate = useToastAction(validateVehicleCostComponentAction);

  return (
    <li className="space-y-1 rounded-lg border p-2 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-medium">{CONCEPT_LABELS[component.concept] ?? component.concept} · {fmtMoney(component.amount, component.currency)}</p>
          <p className="text-muted-foreground">
            Base {fmtMoney(component.base_amount, "DOP")} · {CAPITALIZATION_LABELS[component.capitalization] ?? component.capitalization}
            {component.document_ref ? ` · ${component.document_ref}` : ""}
          </p>
        </div>
        <Badge variant={component.validation_status === "validated" ? "default" : "outline"}>
          {component.validation_status === "validated" ? "Validado" : "Pendiente"}
        </Badge>
      </div>
      {canValidate && component.validation_status === "pending" ? (
        <form action={validate.submit}>
          <input type="hidden" name="vehicle_id" value={vehicleId} />
          <input type="hidden" name="component_id" value={component.id} />
          <Button type="submit" size="sm" variant="outline" disabled={validate.pending}>Validar costo</Button>
        </form>
      ) : null}
    </li>
  );
}

export function VehicleCostComponentsCard({
  vehicleId,
  components,
  canValidate
}: {
  vehicleId: string;
  components: CostComponent[];
  canValidate: boolean;
}) {
  const add = useToastAction(addVehicleCostComponentAction);
  const validatedTotal = components
    .filter((component) => component.validation_status === "validated" && component.capitalization === "capitalize")
    .reduce((sum, component) => sum + component.base_amount, 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Registrar y validar costos</CardTitle>
        <p className="text-xs text-muted-foreground">Costo histórico por VIN</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">
          Un costo sin validar queda como <b>pendiente de validar</b> y no produce margen definitivo.
        </p>
        <p className="text-sm">Costo validado capitalizado: <b>{fmtMoney(validatedTotal, "DOP")}</b></p>

        <form action={add.submit} className="grid gap-2 sm:grid-cols-2">
          <input type="hidden" name="vehicle_id" value={vehicleId} />
          <div className="space-y-1">
            <Label htmlFor={`cost-concept-${vehicleId}`}>Concepto</Label>
            <Select name="concept" defaultValue="purchase">
              <SelectTrigger id={`cost-concept-${vehicleId}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(CONCEPT_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`cost-capitalization-${vehicleId}`}>Clasificación</Label>
            <Select name="capitalization" defaultValue="capitalize">
              <SelectTrigger id={`cost-capitalization-${vehicleId}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(CAPITALIZATION_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`cost-amount-${vehicleId}`}>Importe</Label>
            <Input id={`cost-amount-${vehicleId}`} name="amount" type="number" min="0.01" step="0.01" required />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`cost-currency-${vehicleId}`}>Moneda</Label>
            <Select name="currency" defaultValue="DOP">
              <SelectTrigger id={`cost-currency-${vehicleId}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="DOP">DOP</SelectItem>
                <SelectItem value="USD">USD</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`cost-rate-${vehicleId}`}>Tasa (solo USD)</Label>
            <Input id={`cost-rate-${vehicleId}`} name="exchange_rate" type="number" min="0.000001" step="0.000001" />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`cost-document-${vehicleId}`}>Documento</Label>
            <Input id={`cost-document-${vehicleId}`} name="document_ref" placeholder="Factura, BL, comprobante" />
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" size="sm" disabled={add.pending}>Agregar costo</Button>
          </div>
        </form>

        {components.length > 0 ? (
          <ul className="space-y-2">
            {components.map((component) => (
              <ComponentRow key={component.id} vehicleId={vehicleId} component={component} canValidate={canValidate} />
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Sin costos registrados.</p>}
      </CardContent>
    </Card>
  );
}
