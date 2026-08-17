"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { Building2, Plus, Ship } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@autiva/ui/lib/utils";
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
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea
} from "@autiva/ui/components";
import { createVehicleAction, createQuickSupplierAction, type ActionResult } from "../actions";
import { getBancoCentralRateAction } from "@/lib/banco-central";
import { ImageUploader } from "@/components/image-uploader";
import { calcularImpuestosVehiculo, calcularPrecioCompraDealer, CO2_OPTIONS, getCo2OptionValue } from "@/lib/dgii-tax";
import { fmtMoneyDecimal } from "@/lib/format";
import { CarFront, Calculator, CircleDollarSign, Image as ImageIcon } from "lucide-react";

const initialState: ActionResult = {};

type VehicleFormData = {
  id?: string; stock_no: string; vin: string; make: string; model: string; year: number | null;
  color: string | null; mileage: number; engine: string | null; transmission: string | null;
  status: string; source: string; lot_number: string | null; acquired_at: string | null;
  location: string | null; purchase_price: number | null; purchase_currency: string;
  cif_usd: number | null; cif_exchange_rate?: number | null; co2_g_km: number | null;
  supplier_id?: string | null; dealer_invoice_no?: string | null;
  placa_amount?: number | null; placa_currency?: string; marbete_amount?: number | null; co2_amount?: number | null; co2_currency?: string;
  list_price: number | null; list_currency: string; description: string | null; photos?: string[];
};

type DealerSupplier = { id: string; name: string };
type AcquisitionMode = "import" | "purchase";

export function VehicleForm({
  vehicle,
  editAction,
  dealerSuppliers = []
}: {
  vehicle?: VehicleFormData;
  editAction?: typeof createVehicleAction;
  dealerSuppliers?: DealerSupplier[];
}) {
  const [state, action, pending] = useActionState(editAction ?? createVehicleAction, initialState);

  const initialMode: AcquisitionMode = useMemo(() => {
    if (!vehicle) return "import";
    if (
      vehicle.source === "dealer_purchase" ||
      vehicle.source === "trade_in" ||
      vehicle.source === "consignment"
    ) {
      return "purchase";
    }
    return "import";
  }, [vehicle]);

  const [acquisitionMode, setAcquisitionMode] = useState<AcquisitionMode>(initialMode);
  const [acquiredAt, setAcquiredAt] = useState(vehicle?.acquired_at ?? "");
  const [cifExchangeRate, setCifExchangeRate] = useState<number | undefined>(vehicle?.cif_exchange_rate ?? undefined);
  const [cifUsd, setCifUsd] = useState<number | undefined>(vehicle?.cif_usd ?? undefined);
  const [co2GPerKm, setCo2GPerKm] = useState<number | undefined>(vehicle?.co2_g_km ?? undefined);
  const [year, setYear] = useState<number | undefined>(vehicle?.year ?? undefined);
  const [source, setSource] = useState(vehicle?.source ?? (initialMode === "import" ? "purchase" : "dealer_purchase"));
  const [supplierId, setSupplierId] = useState(vehicle?.supplier_id ?? "");
  const [suppliersList, setSuppliersList] = useState<DealerSupplier[]>(dealerSuppliers);
  const [purchasePrice, setPurchasePrice] = useState<number | undefined>(vehicle?.purchase_price ?? undefined);
  const [purchaseCurrency, setPurchaseCurrency] = useState<"DOP" | "USD">((vehicle?.purchase_currency as "DOP" | "USD") ?? (initialMode === "import" ? "USD" : "DOP"));
  const [placaAmount, setPlacaAmount] = useState<number | undefined>(vehicle?.placa_amount ?? undefined);
  const [placaCurrency, setPlacaCurrency] = useState<"DOP" | "USD">((vehicle?.placa_currency as "DOP" | "USD") ?? "DOP");
  const [co2Amount, setCo2Amount] = useState<number | undefined>(vehicle?.co2_amount ?? undefined);
  const [co2Currency, setCo2Currency] = useState<"DOP" | "USD">((vehicle?.co2_currency as "DOP" | "USD") ?? "DOP");
  const [listPrice, setListPrice] = useState<number | undefined>(vehicle?.list_price ?? undefined);
  const [listCurrency, setListCurrency] = useState<"DOP" | "USD">((vehicle?.list_currency as "DOP" | "USD") ?? "DOP");
  const [mileageUnit, setMileageUnit] = useState<"km" | "mi">("km");
  const [inputMileage, setInputMileage] = useState<number | string>(vehicle?.mileage ?? "");

  // Modal para creación rápida de proveedor dealer
  const [supplierDialogOpen, setSupplierDialogOpen] = useState(false);
  const [newSupplierName, setNewSupplierName] = useState("");
  const [newSupplierRnc, setNewSupplierRnc] = useState("");
  const [newSupplierPhone, setNewSupplierPhone] = useState("");
  const [newSupplierEmail, setNewSupplierEmail] = useState("");
  const [supplierCreating, startSupplierTransition] = useTransition();

  const handleCreateQuickSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSupplierName.trim()) {
      toast.error("El nombre del proveedor es requerido");
      return;
    }

    startSupplierTransition(async () => {
      const fd = new FormData();
      fd.append("name", newSupplierName.trim());
      if (newSupplierRnc.trim()) fd.append("rnc", newSupplierRnc.trim());
      if (newSupplierPhone.trim()) fd.append("phone", newSupplierPhone.trim());
      if (newSupplierEmail.trim()) fd.append("email", newSupplierEmail.trim());

      const res = await createQuickSupplierAction({}, fd);
      if (res.error) {
        toast.error(res.error);
      } else if (res.supplier) {
        setSuppliersList((prev) => {
          if (prev.some((s) => s.id === res.supplier!.id)) return prev;
          return [...prev, res.supplier!].sort((a, b) => a.name.localeCompare(b.name));
        });
        setSupplierId(res.supplier.id);
        toast.success("Proveedor dealer creado exitosamente");
        setNewSupplierName("");
        setNewSupplierRnc("");
        setNewSupplierPhone("");
        setNewSupplierEmail("");
        setSupplierDialogOpen(false);
      }
    });
  };

  const handleModeChange = (newMode: AcquisitionMode) => {
    if (newMode === acquisitionMode) return;
    setAcquisitionMode(newMode);

    if (newMode === "import") {
      if (source !== "purchase" && source !== "auction_copart" && source !== "auction_manheim") {
        setSource("purchase");
      }
      if (purchaseCurrency !== "USD") {
        setPurchaseCurrency("USD");
      }
    } else {
      if (source === "purchase" || source === "auction_copart" || source === "auction_manheim") {
        setSource("dealer_purchase");
      }
      if (purchaseCurrency !== "DOP") {
        setPurchaseCurrency("DOP");
      }
      setPlacaCurrency("DOP");
      setCo2Currency("DOP");
    }
  };

  const handleUnitChange = (newUnit: "km" | "mi") => {
    if (newUnit === mileageUnit) return;
    const currentNum = Number(inputMileage) || 0;
    if (currentNum > 0) {
      if (newUnit === "mi") {
        setInputMileage(Math.round(currentNum / 1.60934));
      } else {
        setInputMileage(Math.round(currentNum * 1.60934));
      }
    }
    setMileageUnit(newUnit);
  };

  const rawNum = Number(inputMileage) || 0;
  const kmValue = mileageUnit === "mi" ? Math.round(rawNum * 1.60934) : rawNum;
  const miValue = mileageUnit === "km" ? Math.round(rawNum / 1.60934) : rawNum;

  const isAuction = acquisitionMode === "import" && (source === "auction_copart" || source === "auction_manheim");
  const isDealerPurchase = acquisitionMode === "purchase" && source === "dealer_purchase";

  const [rateLoading, startRateTransition] = useTransition();
  const [rateMessage, setRateMessage] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  const handleAcquiredAtChange = (newDate: string) => {
    setAcquiredAt(newDate);
    if (!newDate || acquisitionMode !== "import") {
      setRateMessage(null);
      return;
    }

    startRateTransition(async () => {
      setRateMessage(null);
      const res = await getBancoCentralRateAction(newDate);
      if (res.error) {
        setRateMessage({ type: "error", text: res.error });
      } else if (res.rate) {
        setCifExchangeRate(res.rate);
        const note = res.effectiveDate
          ? `Tasa Banco Central (día anterior: ${res.effectiveDate}): RD$ ${res.rate.toFixed(4)}`
          : `Tasa Banco Central: RD$ ${res.rate.toFixed(4)}`;
        setRateMessage({ type: "success", text: note });
      }
    });
  };

  const handleRefreshRate = () => {
    if (!acquiredAt) {
      setRateMessage({ type: "info", text: "Ingresa primero la fecha de adquisición para consultar la tasa." });
      return;
    }
    handleAcquiredAtChange(acquiredAt);
  };

  const impuestos = useMemo(
    () =>
      calcularImpuestosVehiculo({
        cifUsd: cifUsd ?? 0,
        tasaCambio: cifExchangeRate ?? 0,
        co2GPerKm: co2GPerKm ?? 0,
        anioFabricacion: year ?? 0,
        precioLista: listPrice ?? 0,
        monedaLista: listCurrency
      }),
    [cifUsd, cifExchangeRate, co2GPerKm, year, listPrice, listCurrency]
  );

  const dealerMarbete = useMemo(
    () => calcularImpuestosVehiculo({ cifUsd: 0, tasaCambio: 0, co2GPerKm: 0, anioFabricacion: year }).marbete,
    [year]
  );

  const effectiveListPrice = (listPrice !== undefined && listPrice > 0) ? listPrice : (purchasePrice ?? 0);

  const dealerFinancials = useMemo(
    () =>
      calcularPrecioCompraDealer({
        precioCompra: purchasePrice ?? 0,
        monedaCompra: purchaseCurrency,
        tasaCambio: 0,
        precioLista: effectiveListPrice,
        tasas: {
          placa: { amount: placaAmount ?? 0, currency: placaCurrency },
          marbete: { amount: dealerMarbete, currency: purchaseCurrency === "USD" ? "USD" : "DOP" },
          co2: { amount: co2Amount ?? 0, currency: co2Currency }
        }
      }),
    [purchasePrice, purchaseCurrency, placaAmount, placaCurrency, dealerMarbete, co2Amount, co2Currency, effectiveListPrice]
  );

  return (
    <>
      <form action={action} className="space-y-6">
        {vehicle?.id ? <input type="hidden" name="vehicle_id" value={vehicle.id} /> : null}

        {/* Switch Superior: Importación vs Compra */}
        <div className="rounded-xl border bg-muted/40 p-2 shadow-sm">
          <div className="flex items-center justify-between px-2 pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Modalidad de ingreso
            </span>
            <span className="text-xs font-medium text-muted-foreground">
              {acquisitionMode === "import" ? "Vehículo importado (Directo / Subasta DGII)" : "Compra a dealer, canje o consignación"}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleModeChange("import")}
              className={cn(
                "flex items-center justify-center gap-2 rounded-lg py-2.5 px-4 text-sm font-semibold transition-all cursor-pointer",
                acquisitionMode === "import"
                  ? "bg-background text-foreground shadow-sm ring-1 ring-border/50"
                  : "text-muted-foreground hover:text-foreground hover:bg-background/40"
              )}
            >
              <Ship className="h-4 w-4 text-primary" />
              <span>Importación</span>
            </button>
            <button
              type="button"
              onClick={() => handleModeChange("purchase")}
              className={cn(
                "flex items-center justify-center gap-2 rounded-lg py-2.5 px-4 text-sm font-semibold transition-all cursor-pointer",
                acquisitionMode === "purchase"
                  ? "bg-background text-foreground shadow-sm ring-1 ring-border/50"
                  : "text-muted-foreground hover:text-foreground hover:bg-background/40"
              )}
            >
              <Building2 className="h-4 w-4 text-primary" />
              <span>Compra</span>
            </button>
          </div>
        </div>

        {/* Hidden inputs para sincronización de tasas según modalidad */}
        {acquisitionMode === "import" ? (
          <>
            <input type="hidden" name="placa_amount" value={impuestos.placa} />
            <input type="hidden" name="placa_currency" value="DOP" />
            <input type="hidden" name="marbete_amount" value={impuestos.marbete} />
            <input type="hidden" name="co2_amount" value={impuestos.co2} />
            <input type="hidden" name="co2_currency" value="DOP" />
          </>
        ) : isDealerPurchase ? (
          <input type="hidden" name="marbete_amount" value={dealerMarbete} />
        ) : (
          <>
            <input type="hidden" name="placa_amount" value="0" />
            <input type="hidden" name="placa_currency" value={purchaseCurrency} />
            <input type="hidden" name="marbete_amount" value={dealerMarbete} />
            <input type="hidden" name="co2_amount" value="0" />
            <input type="hidden" name="co2_currency" value={purchaseCurrency} />
          </>
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="stock_no">Stock *</Label>
            <Input id="stock_no" name="stock_no" placeholder="A-0004" defaultValue={vehicle?.stock_no} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="vin">VIN *</Label>
            <Input id="vin" name="vin" placeholder="1HGCM82633A004352" maxLength={17} defaultValue={vehicle?.vin} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="make">Marca *</Label>
            <Input id="make" name="make" placeholder="Toyota" defaultValue={vehicle?.make} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="model">Modelo *</Label>
            <Input id="model" name="model" placeholder="Corolla" defaultValue={vehicle?.model} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="year">Año de fabricación *</Label>
            <Input
              id="year"
              name="year"
              type="number"
              min={1900}
              max={2100}
              value={year ?? ""}
              onChange={(e) => setYear(e.target.value ? Number(e.target.value) : undefined)}
              required
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="color">Color</Label>
            <Input id="color" name="color" defaultValue={vehicle?.color ?? ""} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="mileage-input">Millaje *</Label>
            <div className="flex gap-2">
              <Input
                id="mileage-input"
                type="number"
                min={0}
                placeholder={mileageUnit === "mi" ? "Ej. 45000" : "Ej. 72000"}
                value={inputMileage}
                onChange={(e) => setInputMileage(e.target.value === "" ? "" : Number(e.target.value))}
                className="flex-1"
                required
              />
              <Select value={mileageUnit} onValueChange={(val) => handleUnitChange(val as "km" | "mi")}>
                <SelectTrigger className="w-28 shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="km">km</SelectItem>
                  <SelectItem value="mi">Millas (mi)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <input type="hidden" name="mileage" value={kmValue} />
            {rawNum > 0 ? (
              <span className="text-[11px] text-muted-foreground">
                {mileageUnit === "mi"
                  ? `≈ ${kmValue.toLocaleString("es-DO")} km (se guardará en kilómetros)`
                  : `≈ ${miValue.toLocaleString("es-DO")} mi`}
              </span>
            ) : null}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="engine">Motor</Label>
            <Input id="engine" name="engine" placeholder="2.0 L" defaultValue={vehicle?.engine ?? ""} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="transmission">Transmisión</Label>
            <Input id="transmission" name="transmission" placeholder="Automática" defaultValue={vehicle?.transmission ?? ""} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="status">Estado</Label>
            <Select name="status" defaultValue={vehicle?.status ?? "available"}>
              <SelectTrigger><SelectValue placeholder="Estado" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="in_transit">En tránsito</SelectItem>
                <SelectItem value="in_stock">En stock</SelectItem>
                <SelectItem value="available">Disponible</SelectItem>
                <SelectItem value="reserved">Reservado</SelectItem>
                <SelectItem value="in_repair">En taller</SelectItem>
                <SelectItem value="consigned">Consignado</SelectItem>
                <SelectItem value="in_auction">En subasta</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Selector de Origen filtrado por Modo con opciones principales */}
          <div className="grid gap-2">
            <Label htmlFor="source">Origen *</Label>
            <Select name="source" value={source} onValueChange={setSource}>
              <SelectTrigger><SelectValue placeholder="Origen" /></SelectTrigger>
              <SelectContent>
                {acquisitionMode === "import" ? (
                  <>
                    <SelectItem value="purchase">Importación directa</SelectItem>
                    <SelectItem value="auction_copart">Subasta Copart</SelectItem>
                    <SelectItem value="auction_manheim">Subasta Manheim</SelectItem>
                  </>
                ) : (
                  <>
                    <SelectItem value="dealer_purchase">Compra a otro dealer</SelectItem>
                    <SelectItem value="trade_in">Canje (trade-in)</SelectItem>
                    <SelectItem value="consignment">Consignación</SelectItem>
                  </>
                )}
              </SelectContent>
            </Select>
          </div>

          {/* Campo Lote: Solo visible cuando el origen es Subasta */}
          {isAuction ? (
            <div className="grid gap-2">
              <Label htmlFor="lot_number">Lote (subasta) *</Label>
              <Input id="lot_number" name="lot_number" placeholder="Ej. 39201764" defaultValue={vehicle?.lot_number ?? ""} required={isAuction} />
            </div>
          ) : null}

          {/* Campos específicos de Compra a Dealer con creación rápida */}
          {isDealerPurchase ? (
            <>
              <div className="grid gap-2">
                <div className="flex items-center justify-between">
                  <Label>Dealer proveedor *</Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-xs text-primary hover:text-primary"
                    onClick={() => setSupplierDialogOpen(true)}
                  >
                    <Plus className="mr-1 h-3 w-3" />
                    Nuevo proveedor
                  </Button>
                </div>
                <Select name="supplier_id" value={supplierId} onValueChange={setSupplierId} required>
                  <SelectTrigger><SelectValue placeholder="Selecciona el dealer vendedor" /></SelectTrigger>
                  <SelectContent>
                    {suppliersList.length ? suppliersList.map((supplier) => (
                      <SelectItem key={supplier.id} value={supplier.id}>{supplier.name}</SelectItem>
                    )) : <SelectItem value="__empty" disabled>No hay proveedores marcados como dealer.</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="dealer_invoice_no">NCF o factura del dealer *</Label>
                <Input id="dealer_invoice_no" name="dealer_invoice_no" placeholder="B0100000001" defaultValue={vehicle?.dealer_invoice_no ?? ""} required />
              </div>
            </>
          ) : null}

          {/* Fecha de Adquisición */}
          <div className="grid gap-2">
            <Label htmlFor="acquired_at">Fecha de adquisición *</Label>
            <Input
              id="acquired_at"
              name="acquired_at"
              type="date"
              value={acquiredAt}
              onChange={(e) => handleAcquiredAtChange(e.target.value)}
              required
            />
            {acquisitionMode === "import" ? (
              rateLoading ? (
                <p className="text-xs text-muted-foreground animate-pulse">Consultando tasa del Banco Central…</p>
              ) : rateMessage ? (
                <p className={`text-xs ${rateMessage.type === "error" ? "text-destructive" : rateMessage.type === "success" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
                  {rateMessage.text}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">La tasa de cambio del Banco Central se consulta automáticamente.</p>
              )
            ) : null}
          </div>

          {/* Campos de Importación (Tasa BC, CIF, CO2) */}
          {acquisitionMode === "import" ? (
            <>
              <div className="grid gap-2">
                <Label htmlFor="cif_exchange_rate">Tasa de cambio Banco Central (USD→DOP) *</Label>
                <div className="flex gap-2">
                  <Input
                    id="cif_exchange_rate"
                    name="cif_exchange_rate"
                    type="number"
                    min={0.01}
                    step="0.0001"
                    placeholder="Ej. 60.2500"
                    value={cifExchangeRate ?? ""}
                    onChange={(e) => setCifExchangeRate(e.target.value ? Number(e.target.value) : undefined)}
                    required
                  />
                  <Button type="button" variant="outline" size="sm" onClick={handleRefreshRate} disabled={rateLoading}>
                    {rateLoading ? "…" : "Tasa BC"}
                  </Button>
                </div>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cif_usd">CIF (USD) *</Label>
                <Input
                  id="cif_usd"
                  name="cif_usd"
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="Costo + seguro + flete (aduana)"
                  value={cifUsd ?? ""}
                  onChange={(e) => setCifUsd(e.target.value ? Number(e.target.value) : undefined)}
                  required
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="co2_g_km">Emisiones de CO2 *</Label>
                <Select
                  name="co2_g_km"
                  defaultValue={getCo2OptionValue(co2GPerKm)}
                  onValueChange={(val) => setCo2GPerKm(Number(val))}
                >
                  <SelectTrigger id="co2_g_km"><SelectValue placeholder="Selecciona escala de emisiones CO2" /></SelectTrigger>
                  <SelectContent>
                    {CO2_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          ) : isDealerPurchase ? (
            <>
              <div className="grid gap-2">
                <Label htmlFor="placa_amount">Primera Placa (factura del dealer) *</Label>
                <div className="flex gap-2">
                  <Input id="placa_amount" name="placa_amount" type="number" min={0} step="0.01" value={placaAmount ?? ""} onChange={(e) => setPlacaAmount(e.target.value ? Number(e.target.value) : undefined)} required />
                  <Select name="placa_currency" value={placaCurrency} onValueChange={(value) => setPlacaCurrency(value as "DOP" | "USD")}>
                    <SelectTrigger className="w-28 shrink-0"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="co2_amount">Emisiones CO2 (factura del dealer) *</Label>
                <div className="flex gap-2">
                  <Input id="co2_amount" name="co2_amount" type="number" min={0} step="0.01" value={co2Amount ?? ""} onChange={(e) => setCo2Amount(e.target.value ? Number(e.target.value) : undefined)} required />
                  <Select name="co2_currency" value={co2Currency} onValueChange={(value) => setCo2Currency(value as "DOP" | "USD")}>
                    <SelectTrigger className="w-28 shrink-0"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
                  </Select>
                </div>
              </div>
            </>
          ) : null}

          <div className="grid gap-2">
            <Label htmlFor="location">Ubicación</Label>
            <Input id="location" name="location" placeholder="Patio principal" defaultValue={vehicle?.location ?? ""} />
          </div>

          {/* Costos y Precios */}
          <div className="grid gap-2">
            <Label htmlFor="purchase_price">
              {isDealerPurchase ? "Total factura del dealer *" : acquisitionMode === "import" ? "Costo de compra (opcional)" : "Costo de compra *"}
            </Label>
            <Input
              id="purchase_price"
              name="purchase_price"
              type="number"
              min={0}
              step="0.01"
              value={purchasePrice ?? ""}
              onChange={(e) => {
                const num = e.target.value ? Number(e.target.value) : undefined;
                setPurchasePrice(num);
                if (isDealerPurchase && (listPrice === undefined || listPrice === purchasePrice)) {
                  setListPrice(num);
                }
              }}
              required={isDealerPurchase || acquisitionMode === "purchase"}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="purchase_currency">Moneda de compra</Label>
            <Select name="purchase_currency" value={purchaseCurrency} onValueChange={(value) => setPurchaseCurrency(value as "DOP" | "USD")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="DOP">DOP</SelectItem>
                <SelectItem value="USD">USD</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="list_price">Precio de lista (Público final) *</Label>
            <Input
              id="list_price"
              name="list_price"
              type="number"
              min={0}
              step="0.01"
              placeholder={isDealerPurchase && purchasePrice ? String(purchasePrice) : "Ej. 1250000"}
              value={listPrice ?? ""}
              onChange={(e) => setListPrice(e.target.value ? Number(e.target.value) : undefined)}
              required
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="list_currency">Moneda de lista</Label>
            <Select
              name="list_currency"
              value={listCurrency}
              onValueChange={(v) => setListCurrency(v as "DOP" | "USD")}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="DOP">DOP</SelectItem>
                <SelectItem value="USD">USD</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Desgloses Financieros */}
        {isDealerPurchase ? (
          <div className="rounded-lg border bg-card/60 p-5 text-sm shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between border-b pb-2">
              <h4 className="font-semibold text-foreground">Desglose de Compra y Precio de Lista</h4>
              <span className="text-xs text-muted-foreground">
                Factura: {fmtMoneyDecimal(purchasePrice ?? 0, purchaseCurrency)} | Precio Lista: {fmtMoneyDecimal(effectiveListPrice, listCurrency)}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-md border bg-muted/20 p-3">
                <span className="text-xs text-muted-foreground block">Primera Placa (manual)</span>
                <b className="text-base text-foreground">{fmtMoneyDecimal(placaAmount ?? 0, placaCurrency)}</b>
              </div>
              <div className="rounded-md border bg-muted/20 p-3">
                <span className="text-xs text-muted-foreground block">Marbete ({year && (new Date().getFullYear() - year <= 5) ? "≤5 años" : ">5 años"})</span>
                <b className="text-base text-foreground">{fmtMoneyDecimal(dealerMarbete, "DOP")}</b>
              </div>
              <div className="rounded-md border bg-muted/20 p-3">
                <span className="text-xs text-muted-foreground block">Emisiones CO2 (manual)</span>
                <b className="text-base text-foreground">{fmtMoneyDecimal(co2Amount ?? 0, co2Currency)}</b>
              </div>
              <div className="rounded-md border border-primary/20 bg-primary/5 p-3">
                <span className="text-xs font-medium text-primary block">Total Tasas Factura</span>
                <b className="text-base text-primary">{fmtMoneyDecimal(dealerFinancials.tasasEnMonedaCompra, purchaseCurrency)}</b>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 border-t pt-3 text-xs">
              <div>
                <span className="text-muted-foreground block">Precio de Lista:</span>
                <b className="text-sm text-foreground">{fmtMoneyDecimal(effectiveListPrice, listCurrency)}</b>
                {listPrice === undefined || listPrice === 0 ? (
                  <span className="text-[11px] text-muted-foreground block">(Sugerido = Factura)</span>
                ) : null}
              </div>
              <div>
                <span className="text-muted-foreground block">Precio vehículo (con ITBIS):</span>
                <b className="text-sm text-emerald-600 dark:text-emerald-400">{fmtMoneyDecimal(dealerFinancials.precioLimpioConItbis, listCurrency)}</b>
                <span className="text-[11px] text-muted-foreground block">(= Lista − Tasas)</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Importe sin ITBIS:</span>
                <b className="text-sm text-foreground">{fmtMoneyDecimal(dealerFinancials.baseImponibleSinItbis, listCurrency)}</b>
                <span className="text-[11px] text-muted-foreground block">(= Neto / 1.18)</span>
              </div>
              <div>
                <span className="text-muted-foreground block">ITBIS (18%):</span>
                <b className="text-sm text-foreground">{fmtMoneyDecimal(dealerFinancials.itbisVehiculo, listCurrency)}</b>
                <span className="text-[11px] text-muted-foreground block">(= Base × 0.18)</span>
              </div>
            </div>
          </div>
        ) : acquisitionMode === "import" ? (
          <div className="rounded-lg border bg-card/60 p-5 text-sm shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between border-b pb-2">
              <h4 className="font-semibold text-foreground">Desglose de Importación y Tasas DGII</h4>
              <span className="text-xs text-muted-foreground">
                {cifExchangeRate && cifUsd ? `CIF: US$ ${fmtMoneyDecimal(cifUsd, "USD")} × ${cifExchangeRate.toFixed(4)} = RD$ ${fmtMoneyDecimal(impuestos.cifDop, "DOP")}` : "Completa CIF y Tasa"}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-md border bg-muted/20 p-3">
                <span className="text-xs text-muted-foreground block">Primera Placa (17% CIF)</span>
                <b className="text-base text-foreground">{fmtMoneyDecimal(impuestos.placa, "DOP")}</b>
              </div>
              <div className="rounded-md border bg-muted/20 p-3">
                <span className="text-xs text-muted-foreground block">Marbete ({year && (new Date().getFullYear() - year <= 5) ? "≤5 años" : ">5 años"})</span>
                <b className="text-base text-foreground">{fmtMoneyDecimal(impuestos.marbete, "DOP")}</b>
              </div>
              <div className="rounded-md border bg-muted/20 p-3">
                <span className="text-xs text-muted-foreground block">Emisiones CO2 ({Math.round(impuestos.pctCo2 * 100)}%)</span>
                <b className="text-base text-foreground">{fmtMoneyDecimal(impuestos.co2, "DOP")}</b>
              </div>
              <div className="rounded-md border border-primary/20 bg-primary/5 p-3">
                <span className="text-xs font-medium text-primary block">Total Tasas DGII</span>
                <b className="text-base text-primary">
                  {listCurrency === "USD" ? fmtMoneyDecimal(impuestos.totalTasasMoneda, "USD") : fmtMoneyDecimal(impuestos.totalTasasDop, "DOP")}
                </b>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-3 border-t pt-3 text-xs">
              <div>
                <span className="text-muted-foreground block">Precio de Lista (Público):</span>
                <b className="text-sm text-foreground">{fmtMoneyDecimal(listPrice ?? 0, listCurrency)}</b>
              </div>
              <div>
                <span className="text-muted-foreground block">Precio de Venta Limpio (con ITBIS):</span>
                <b className="text-sm text-emerald-600 dark:text-emerald-400">{fmtMoneyDecimal(impuestos.precioLimpioConItbis, listCurrency)}</b>
                <span className="text-[11px] text-muted-foreground block">(= Precio Lista − Tasas DGII)</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Base Imponible / ITBIS (18%):</span>
                <b className="text-sm text-foreground">
                  {fmtMoneyDecimal(impuestos.baseImponibleSinItbis, listCurrency)} + {fmtMoneyDecimal(impuestos.itbisVehiculo, listCurrency)}
                </b>
              </div>
            </div>
          </div>
        ) : null}

        <ImageUploader existingPhotos={vehicle?.photos} maxPhotos={5} />

        <div className="grid gap-2">
          <Label htmlFor="description">Descripción</Label>
          <Textarea id="description" name="description" rows={3} defaultValue={vehicle?.description ?? ""} />
        </div>

        {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
        <div className="flex gap-2">
          <Button type="submit" disabled={pending}>{pending ? "Guardando…" : vehicle ? "Actualizar vehículo" : "Guardar vehículo"}</Button>
          {!vehicle ? <Button type="reset" variant="outline">Limpiar</Button> : null}
        </div>
      </form>

      {/* Diálogo para dar de alta nuevo proveedor dealer */}
      <Dialog open={supplierDialogOpen} onOpenChange={setSupplierDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nuevo proveedor dealer</DialogTitle>
            <DialogDescription>
              Registra un nuevo dealer o proveedor para asociarlo de inmediato a esta compra.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateQuickSupplier} className="space-y-4">
            <div className="grid gap-2">
              <Label htmlFor="quick-supplier-name">Nombre comercial o razón social *</Label>
              <Input
                id="quick-supplier-name"
                placeholder="Ej. Auto Mayorista del Caribe SRL"
                value={newSupplierName}
                onChange={(e) => setNewSupplierName(e.target.value)}
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="quick-supplier-rnc">RNC / Cédula</Label>
              <Input
                id="quick-supplier-rnc"
                placeholder="101000001"
                value={newSupplierRnc}
                onChange={(e) => setNewSupplierRnc(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="quick-supplier-phone">Teléfono</Label>
              <Input
                id="quick-supplier-phone"
                placeholder="809-555-0100"
                value={newSupplierPhone}
                onChange={(e) => setNewSupplierPhone(e.target.value)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="quick-supplier-email">Correo electrónico</Label>
              <Input
                id="quick-supplier-email"
                type="email"
                placeholder="contacto@automayorista.do"
                value={newSupplierEmail}
                onChange={(e) => setNewSupplierEmail(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSupplierDialogOpen(false)} disabled={supplierCreating}>
                Cancelar
              </Button>
              <Button type="submit" disabled={supplierCreating}>
                {supplierCreating ? "Guardando…" : "Crear y seleccionar"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
