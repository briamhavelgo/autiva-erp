"use client";

import { useEffect, useState } from "react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { fmtDate, fmtMoney } from "@/lib/format";
import { HelpLabel } from "@/components/help-label";
import { useToastAction, type ActionResult } from "@/lib/use-toast-action";
import {
  addVehicleCostComponentAction,
  listEligibleVehicleCostSupplierDocumentsAction,
  resolveVehicleCostSupplierDocumentLinkAction,
  validateVehicleCostComponentAction,
  type EligibleVehicleCostSupplierDocument
} from "./cost-actions";

export type CostTypeOption = {
  code: string;
  name: string;
  default_capitalization: string;
  is_active: boolean;
};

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

const DEFAULT_CAPITALIZATION_HELP = "Suma al valor del vehículo en inventario y al costo real al facturar.";
const CAPITALIZATION_HELP: Record<string, string> = {
  capitalize: DEFAULT_CAPITALIZATION_HELP,
  expense: "Se reconoce como gasto del período; no incrementa el valor del vehículo.",
  exclude: "No genera asiento ni impacta el margen; al validar exige motivo."
};

export function capitalizationHelpText(value: string) {
  return CAPITALIZATION_HELP[value] ?? DEFAULT_CAPITALIZATION_HELP;
}

const ACCOUNTING_STATUS_LABELS: Record<string, string> = {
  pending: "Sin asiento",
  posted: "Contabilizado",
  already_posted: "Ya en 606 / previo",
  excluded: "Excluido",
  failed: "Error contable"
};

interface CostComponent {
  id: string;
  concept: string;
  amount: number;
  currency: string;
  base_amount: number;
  capitalization: string;
  validation_status: string;
  accounting_status: string;
  incurred_at: string;
  document_ref: string | null;
  supplier_tax_document_id: string | null;
  supplier_tax_document_ncf: string | null;
}

interface CashBoxOption {
  id: string;
  name: string;
  currency: string;
}

interface BankAccountOption {
  id: string;
  name: string;
  currency: string;
}

export function EligibleSupplierDocumentsSelect({
  options,
  selectedDocumentId,
  onChange,
  loading = false,
  error = null,
  readOnly = false
}: {
  options: EligibleVehicleCostSupplierDocument[];
  selectedDocumentId: string;
  onChange: (documentId: string) => void;
  loading?: boolean;
  error?: string | null;
  readOnly?: boolean;
}) {
  if (loading) return <p role="status">Cargando facturas 606 elegibles…</p>;
  if (error) return <p role="alert">{error}</p>;
  if (options.length === 0) return <p role="status">No hay facturas 606 elegibles para este costo.</p>;

  return (
    <>
      <select
        name={readOnly ? undefined : "supplier_tax_document_id"}
        aria-label="Factura 606 vinculada"
        value={selectedDocumentId}
        onChange={(event) => onChange(event.target.value)}
        disabled={readOnly}
        required
        className="h-8 max-w-full rounded-md border bg-background px-2 text-xs"
      >
        <option value="">Selecciona factura 606 elegible</option>
        {options.map((document) => (
          <option key={document.document_id} value={document.document_id}>
            {document.ncf} · {document.supplier_name} · OC {document.purchase_order_no} · VIN {document.vehicle_vin} · {document.currency} · Base {fmtMoney(document.historical_base, document.currency)} · Asignado {fmtMoney(document.allocated_amount, document.currency)} · Saldo {fmtMoney(document.available_amount, document.currency)}
          </option>
        ))}
      </select>
      {readOnly && selectedDocumentId ? (
        <input type="hidden" name="supplier_tax_document_id" value={selectedDocumentId} />
      ) : null}
    </>
  );
}

export function canSubmitSupplierDocumentLink({
  loading,
  error,
  options,
  selectedDocumentId
}: {
  loading: boolean;
  error: string | null;
  options: EligibleVehicleCostSupplierDocument[];
  selectedDocumentId: string;
}) {
  return !loading && !error && options.some((document) => document.document_id === selectedDocumentId);
}

export function getEffectiveValidationMode(linkOnly: boolean, mode: string, exclude: boolean) {
  if (linkOnly) return "link_supplier_document";
  if (exclude) return mode === "link_supplier_document" ? mode : "exclude_without_supplier_document";
  return mode === "exclude_without_supplier_document" ? "accounts_payable" : mode;
}

export function transitionCostSettlement(
  current: { mode: string; supplierTaxDocumentId: string },
  mode: string
) {
  return {
    mode,
    supplierTaxDocumentId: mode === current.mode ? current.supplierTaxDocumentId : ""
  };
}

export function requiresCostDecisionReason({
  capitalization,
  baseAmount,
  mode,
  supplierTaxDocumentId
}: {
  capitalization: string;
  baseAmount: number;
  mode: string;
  supplierTaxDocumentId: string;
}) {
  return capitalization === "exclude" || baseAmount <= 0 || (mode === "already_posted" && !supplierTaxDocumentId);
}

function ComponentRow({
  vehicleId,
  component,
  canValidate,
  cashBoxes,
  bankAccounts,
  conceptLabels,
}: {
  vehicleId: string;
  component: CostComponent;
  canValidate: boolean;
  cashBoxes: CashBoxOption[];
  bankAccounts: BankAccountOption[];
  conceptLabels: Record<string, string>;
}) {
  const validate = useToastAction(validateVehicleCostComponentAction);
  const resolveLink = useToastAction(resolveVehicleCostSupplierDocumentLinkAction);
  const linkOnly = component.validation_status === "validated"
    || component.accounting_status === "failed"
    || Boolean(component.supplier_tax_document_id);
  const [settlement, setSettlement] = useState({
    mode: component.capitalization === "exclude" ? "exclude_without_supplier_document" : "accounts_payable",
    supplierTaxDocumentId: ""
  });
  const { mode, supplierTaxDocumentId } = settlement;
  const effectiveMode = getEffectiveValidationMode(linkOnly, mode, component.capitalization === "exclude");
  const [supplierDocuments, setSupplierDocuments] = useState<EligibleVehicleCostSupplierDocument[]>([]);
  const [supplierDocumentsError, setSupplierDocumentsError] = useState<string | null>(null);
  const [supplierDocumentsLoading, setSupplierDocumentsLoading] = useState(false);
  const selectedDocumentId = supplierTaxDocumentId;
  const requiresReason = requiresCostDecisionReason({
    capitalization: component.capitalization,
    baseAmount: component.base_amount,
    mode: effectiveMode,
    supplierTaxDocumentId: selectedDocumentId
  });
  const matchingBoxes = cashBoxes.filter((b) => b.currency === component.currency);
  const matchingBanks = bankAccounts.filter((b) => b.currency === component.currency);

  useEffect(() => {
    if (!canValidate || effectiveMode !== "link_supplier_document") return;
    let active = true;
    const formData = new FormData();
    formData.set("component_id", component.id);
    setSupplierDocuments([]);
    setSettlement((current) => ({ ...current, supplierTaxDocumentId: "" }));
    setSupplierDocumentsError(null);
    setSupplierDocumentsLoading(true);
    void listEligibleVehicleCostSupplierDocumentsAction({}, formData)
      .then((rawResult) => rawResult as ActionResult & { options?: EligibleVehicleCostSupplierDocument[] })
      .then((result) => {
        if (!active) return;
        if (result.error) {
          setSupplierDocumentsError(result.error);
          return;
        }
        setSupplierDocuments(result.options ?? []);
        if (component.supplier_tax_document_id) {
          if (result.options?.some((document) => document.document_id === component.supplier_tax_document_id)) {
            setSettlement((current) => ({ ...current, supplierTaxDocumentId: component.supplier_tax_document_id! }));
          } else {
            setSupplierDocumentsError("La factura 606 vinculada no está disponible como evidencia elegible.");
          }
        }
      })
      .catch(() => {
        if (active) setSupplierDocumentsError("No se pudieron cargar las facturas 606 elegibles.");
      })
      .finally(() => {
        if (active) setSupplierDocumentsLoading(false);
      });
    return () => { active = false; };
  }, [canValidate, component.id, component.supplier_tax_document_id, effectiveMode]);

  return (
    <li className="space-y-1.5 rounded-lg border p-2.5 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-medium">{conceptLabels[component.concept] ?? component.concept} · {fmtMoney(component.amount, component.currency)}</p>
          <p className="text-muted-foreground">
            <time dateTime={component.incurred_at}>{fmtDate(component.incurred_at)}</time> · Base {fmtMoney(component.base_amount, "DOP")} · {CAPITALIZATION_LABELS[component.capitalization] ?? component.capitalization}
            {component.document_ref ? ` · ${component.document_ref}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={component.validation_status === "validated" ? "default" : "outline"}>
            {component.validation_status === "validated" ? "Validado" : "Pendiente"}
          </Badge>
          <Badge variant={component.accounting_status === "failed" ? "destructive" : "secondary"}>
            {ACCOUNTING_STATUS_LABELS[component.accounting_status] ?? component.accounting_status}
          </Badge>
        </div>
      </div>
      {canValidate && (component.validation_status === "pending" || component.validation_status === "validated" || component.accounting_status === "failed") ? (
        <form action={validate.submit} className="flex flex-wrap items-center gap-2 pt-1">
          <input type="hidden" name="vehicle_id" value={vehicleId} />
          <input type="hidden" name="component_id" value={component.id} />
          {linkOnly ? (
            <input type="hidden" name="settlement_mode" value="link_supplier_document" />
          ) : component.capitalization === "exclude" ? (
            <select
              name="settlement_mode"
              aria-label="Modo de exclusión"
              value={effectiveMode}
              onChange={(e) => setSettlement((current) => transitionCostSettlement(current, e.target.value))}
              className="h-8 rounded-md border bg-background px-2 text-xs"
            >
              <option value="exclude_without_supplier_document">Validar exclusión sin factura 606</option>
              <option value="link_supplier_document">Vincular factura 606 posteada</option>
            </select>
          ) : (
            <>
              <select
                name="settlement_mode"
                aria-label="Forma de contabilización"
                value={mode}
                onChange={(e) => setSettlement((current) => transitionCostSettlement(current, e.target.value))}
                className="h-8 rounded-md border bg-background px-2 text-xs"
              >
                <option value="accounts_payable">Cuentas por pagar</option>
                <option value="cash">Caja</option>
                <option value="bank">Banco</option>
                <option value="link_supplier_document">Vincular factura 606 posteada</option>
                <option value="already_posted">Ya contabilizado sin factura 606</option>
              </select>
              {effectiveMode === "cash" ? (
                <select name="cash_box_id" aria-label="Caja" required className="h-8 rounded-md border bg-background px-2 text-xs">
                  <option value="">Selecciona caja ({component.currency})</option>
                  {matchingBoxes.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              ) : null}
              {effectiveMode === "bank" ? (
                <select name="bank_account_id" aria-label="Banco" required className="h-8 rounded-md border bg-background px-2 text-xs">
                  <option value="">Selecciona banco ({component.currency})</option>
                  {matchingBanks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
              ) : null}
            </>
          )}
          {effectiveMode === "link_supplier_document" ? (
            <div className="flex flex-col gap-1">
              <EligibleSupplierDocumentsSelect
                options={supplierDocuments}
                selectedDocumentId={selectedDocumentId}
                onChange={(documentId) => setSettlement((current) => ({ ...current, supplierTaxDocumentId: documentId }))}
                loading={supplierDocumentsLoading}
                error={supplierDocumentsError}
                readOnly={Boolean(component.supplier_tax_document_id)}
              />
            </div>
          ) : null}
          {requiresReason ? (
            <div className="min-w-48 flex-1 space-y-1">
              <Label htmlFor={`cost-decision-reason-${component.id}`}>Motivo de la decisión *</Label>
              <Input id={`cost-decision-reason-${component.id}`} name="reason" maxLength={500} required />
            </div>
          ) : null}
          <Button
            type="submit"
            size="sm"
            variant="outline"
            disabled={validate.pending || (effectiveMode === "link_supplier_document" && !canSubmitSupplierDocumentLink({
              loading: supplierDocumentsLoading,
              error: supplierDocumentsError,
              options: supplierDocuments,
              selectedDocumentId
            }))}
          >
            {effectiveMode === "link_supplier_document"
              ? "Vincular factura 606"
              : effectiveMode === "exclude_without_supplier_document"
                ? "Validar exclusión"
                : "Validar costo"}
          </Button>
        </form>
      ) : null}
      {canValidate && component.supplier_tax_document_id ? (
        <details className="pt-1">
          <summary className="cursor-pointer font-medium underline">Desligar de factura</summary>
          <form action={resolveLink.submit} className="mt-2 flex flex-wrap items-end gap-2">
            <input type="hidden" name="vehicle_id" value={vehicleId} />
            <input type="hidden" name="component_id" value={component.id} />
            <input type="hidden" name="expected_supplier_tax_document_id" value={component.supplier_tax_document_id} />
            <p>Factura 606 vinculada: {component.supplier_tax_document_ncf ?? component.supplier_tax_document_id}</p>
            <p className="text-muted-foreground">Si el vínculo cambió, recarga la página antes de volver a intentarlo.</p>
            <div className="min-w-48 flex-1 space-y-1">
              <Label htmlFor={`cost-unlink-reason-${component.id}`}>Motivo para desligar la factura *</Label>
              <Input id={`cost-unlink-reason-${component.id}`} name="reason" maxLength={500} required />
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" name="confirmation" value="confirm" required />
              Confirmo desligar esta factura y devolver el costo a pendiente
            </label>
            <Button type="submit" size="sm" variant="outline" disabled={resolveLink.pending}>Confirmar desligado</Button>
          </form>
        </details>
      ) : null}
    </li>
  );
}

export function VehicleCostComponentsCard({
  vehicleId,
  components,
  canValidate,
  cashBoxes = [],
  bankAccounts = [],
  costTypes,
}: {
  vehicleId: string;
  components: CostComponent[];
  canValidate: boolean;
  cashBoxes?: CashBoxOption[];
  bankAccounts?: BankAccountOption[];
  costTypes?: CostTypeOption[];
}) {
  const add = useToastAction(addVehicleCostComponentAction);
  const resolvedCostTypes: CostTypeOption[] =
    costTypes && costTypes.length > 0
      ? costTypes
      : Object.entries(CONCEPT_LABELS).map(([code, name]) => ({
          code,
          name,
          default_capitalization: "capitalize",
          is_active: true,
        }));
  const activeCostTypes = resolvedCostTypes.filter((ct) => ct.is_active);
  const conceptLabels = Object.fromEntries([
    ...Object.entries(CONCEPT_LABELS),
    ...resolvedCostTypes.map((ct) => [ct.code, ct.name]),
  ]);
  const defaultConcept = activeCostTypes[0]?.code ?? "purchase";
  const [selectedConcept, setSelectedConcept] = useState(defaultConcept);
  const [selectedCapitalization, setSelectedCapitalization] = useState(
    activeCostTypes[0]?.default_capitalization ?? "capitalize"
  );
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
          Un costo sin validar queda como <b>pendiente de validar</b> y no produce margen definitivo, pero sí se incluye en el beneficio proyectado y en los costos directos acumulados.
        </p>
        <p className="text-sm">Costo validado capitalizado: <b>{fmtMoney(validatedTotal, "DOP")}</b></p>

        <form action={add.submit} className="grid gap-2 sm:grid-cols-2">
          <input type="hidden" name="vehicle_id" value={vehicleId} />
          <div className="space-y-1">
            <HelpLabel htmlFor={`cost-concept-${vehicleId}`} help="Tipo de costo directo del vehículo: compra, flete, seguro, aduana, etc. Viene del catálogo de tipos de costo.">Concepto</HelpLabel>
            <Select
              name="concept"
              value={selectedConcept}
              onValueChange={(value) => {
                setSelectedConcept(value);
                const found = activeCostTypes.find((ct) => ct.code === value);
                if (found?.default_capitalization) {
                  setSelectedCapitalization(found.default_capitalization);
                }
              }}
            >
              <SelectTrigger id={`cost-concept-${vehicleId}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {activeCostTypes.map((ct) => <SelectItem key={ct.code} value={ct.code}>{ct.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <HelpLabel htmlFor={`cost-capitalization-${vehicleId}`} help="Decide cómo afecta el costo: Capitalizar suma al valor del vehículo en inventario; Gasto va a costo de ventas sin valorizar el vehículo; Excluir queda como registro auditable, sin asiento ni impacto en margen.">Clasificación</HelpLabel>
            <Select
              name="capitalization"
              value={selectedCapitalization}
              onValueChange={setSelectedCapitalization}
            >
              <SelectTrigger id={`cost-capitalization-${vehicleId}`} aria-describedby={`cost-capitalization-help-${vehicleId}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(CAPITALIZATION_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
            <p id={`cost-capitalization-help-${vehicleId}`} className="text-[11px] text-muted-foreground">
              {capitalizationHelpText(selectedCapitalization)}
            </p>
          </div>
          <div className="space-y-1">
            <HelpLabel htmlFor={`cost-amount-${vehicleId}`} help="Valor del costo en la moneda seleccionada.">Importe</HelpLabel>
            <Input id={`cost-amount-${vehicleId}`} name="amount" type="number" min="0.01" step="0.01" required />
          </div>
          <div className="space-y-1">
            <HelpLabel htmlFor={`cost-currency-${vehicleId}`} help="Moneda en la que se registra el costo. En USD se exige la tasa del día.">Moneda</HelpLabel>
            <Select name="currency" defaultValue="DOP">
              <SelectTrigger id={`cost-currency-${vehicleId}`}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="DOP">DOP</SelectItem>
                <SelectItem value="USD">USD</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <HelpLabel htmlFor={`cost-incurred-at-${vehicleId}`} help="Fecha en que se incurrió el costo. Por defecto es hoy.">Fecha</HelpLabel>
            <Input id={`cost-incurred-at-${vehicleId}`} name="incurred_at" type="date" defaultValue={new Date().toISOString().slice(0, 10)} />
          </div>
          <div className="space-y-1">
            <HelpLabel htmlFor={`cost-rate-${vehicleId}`} help="Tasa de cambio DOP por USD con la que se calcula la base en pesos.">Tasa (solo USD)</HelpLabel>
            <Input id={`cost-rate-${vehicleId}`} name="exchange_rate" type="number" min="0.000001" step="0.000001" />
          </div>
          <div className="space-y-1">
            <HelpLabel htmlFor={`cost-document-${vehicleId}`} help="Referencia del soporte del costo: factura, BL o comprobante.">Documento</HelpLabel>
            <Input id={`cost-document-${vehicleId}`} name="document_ref" placeholder="Factura, BL, comprobante" />
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" size="sm" disabled={add.pending}>Agregar costo</Button>
          </div>
        </form>

        {components.length > 0 ? (
          <ul className="space-y-2">
            {components.map((component) => (
              <ComponentRow
                key={component.id}
                vehicleId={vehicleId}
                component={component}
                canValidate={canValidate}
                cashBoxes={cashBoxes}
                bankAccounts={bankAccounts}
                conceptLabels={conceptLabels}
              />
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Sin costos registrados.</p>}
      </CardContent>
    </Card>
  );
}
