"use client";

import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { Button, Checkbox, HelpTooltip, Input, Label, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import type { EcfReadinessWarning } from "@/lib/ecf-readiness";
import { createSaleOrderAction, getCustomerDocAction, type ActionResult } from "../actions";
import { formatCedula, fmtMoney, fmtMoneyDecimal } from "@/lib/format";
import { calcularFacturaDgii, calcularImpuestosVehiculo } from "@/lib/dgii-tax";
import { saleTypeFromQuotePaymentForm } from "@/lib/lead-quote-handoff";
import { buildFinancingPortion, splitSaleFinancing } from "@/lib/sale-financing";
import { computeClosingCharge, type ChargeBasis, type ChargeBeneficiary, type ChargeMode, type ChargeTaxTreatment } from "@/lib/closing-charges";
import { convertTradeInToSaleCurrency } from "@/lib/sale-trade-in";
import { salePriceFromListPrice } from "@/lib/lead-quote-handoff";
import { resolveSaleFeeOrigin, type SaleFeeOriginClass } from "@/lib/sale-fee-policy-draft";
import { HelpLabel } from "@/components/help-label";
import { REFERENCE_LINKS } from "@/lib/reference-links";
import { useQuickCreate } from "@/lib/use-quick-create";
import { QuickCreateLabel } from "@/components/quick-create-label";
import { NewFinancingInstitutionDialog } from "./new-financing-institution-dialog";
import { getBancoCentralRateAction } from "@/lib/banco-central";
import { EXCHANGE_RATE_SOURCES, EXCHANGE_RATE_SOURCE_LABELS, exchangeRateKindLabel, isExchangeRateSource, type ExchangeRateSource } from "@/lib/exchange-rate-meta";

const initialState: ActionResult = {};

interface LeadHandoff {
  leadId: string;
  quoteId: string;
  leadName: string;
  leadPhone: string | null;
  leadEmail: string | null;
  vehicleId: string;
  listPrice: number;
  currency: "DOP" | "USD";
  paymentForm?: "cash" | "financing" | null;
  paymentDetails?: string | null;
}

function formatCustomerDoc(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.length > 9 || value.includes("-") ? formatCedula(value) : digits;
}

interface VehicleOption {
  id: string;
  label: string;
  /** Aviso si el vehículo está fuera (conduce abierto); no impide la venta. */
  out_notice?: string | null;
  source: string;
  cif_usd: number | null;
  cif_exchange_rate?: number | null;
  co2_g_km: number | null;
  placa_amount?: number | null;
  placa_currency?: string;
  marbete_amount?: number | null;
  co2_amount?: number | null;
  co2_currency?: string;
  year: number | null;
  list_price: number | null;
  list_currency: string;
}

interface TradeInVehicleOption {
  id: string;
  label: string;
  purchase_price: number | null;
  purchase_currency: string;
  dealer_invoice_no: string | null;
}

interface Props {
  customers: { id: string; full_name: string }[];
  vehicles: VehicleOption[];
  salespeople: { id: string; full_name: string }[];
  financingEntities: { id: string; name: string }[];
  banks: { id: string; name: string }[];
  cashBoxes: { id: string; name: string; currency: string }[];
  bankAccounts: { id: string; name: string; currency: string }[];
  tradeInVehicles?: TradeInVehicleOption[];
  ecfWarnings: EcfReadinessWarning[];
  saleFeeOriginRules: Record<string, SaleFeeOriginClass | null> | null;
  saleFeePolicyReadError: boolean;
  showSettingsLink: boolean;
  showNcfLink: boolean;
  leadHandoff?: LeadHandoff | null;
  leadHandoffError?: string;
}

interface ChargeRow {
  key: number;
  legRef: string;
  concept: string;
  beneficiary: ChargeBeneficiary;
  beneficiaryName: string;
  basis: ChargeBasis;
  value: number;
  mode: ChargeMode;
  interest: boolean;
  tax: ChargeTaxTreatment;
  taxRate: number;
  includesTax: boolean;
  support: string;
  waiverReason: string;
  borneBy: ChargeBeneficiary;
}

const BENEFICIARY_LABELS: Record<ChargeBeneficiary, string> = { dealer: "El dealer", financier: "La financiera", third_party: "Un tercero" };

export function OrderForm({ customers, vehicles, salespeople, financingEntities: catalogFinancingEntities, banks, cashBoxes, bankAccounts, tradeInVehicles = [], ecfWarnings, saleFeeOriginRules, saleFeePolicyReadError, showSettingsLink, showNcfLink, leadHandoff, leadHandoffError }: Props) {
  const [state, action, pending] = useActionState(createSaleOrderAction, initialState);
  const [customerId, setCustomerId] = useState("");
  const [vehicleId, setVehicleId] = useState(leadHandoff?.vehicleId ?? "");
  const [listPrice, setListPrice] = useState(leadHandoff?.listPrice ?? 0);
  const [tasaCambio, setTasaCambio] = useState<number | undefined>(undefined);
  // Fecha y fuente de la tasa (solo ventas en USD). La propuesta del Banco Central no cambia la tasa hasta que el usuario la usa.
  const [tasaFecha, setTasaFecha] = useState("");
  const [tasaFuente, setTasaFuente] = useState<ExchangeRateSource | "">("");
  const [bcrdProposal, setBcrdProposal] = useState<{ rate: number; effectiveDate: string | null } | null>(null);
  const [bcrdMessage, setBcrdMessage] = useState<string | null>(null);
  const [bcrdPending, fetchBcrdRate] = useTransition();
  const [saleCurrency, setSaleCurrency] = useState<string>(leadHandoff?.currency ?? "DOP");
  const [saleDate, setSaleDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState("");
  const [downPayment, setDownPayment] = useState(0);
  const [dealerFinanced, setDealerFinanced] = useState(0);
  const [dealerTerm, setDealerTerm] = useState(0);
  const [dealerRate, setDealerRate] = useState(0);
  const [bankTerm, setBankTerm] = useState(0);
  const [bankRate, setBankRate] = useState(0);
  const [financingInstitutionId, setFinancingInstitutionId] = useState("none");
  const [extraLegs, setExtraLegs] = useState<{ key: number; entityId: string; principal: number; term: number; rate: number }[]>([]);
  const [nextLegKey, setNextLegKey] = useState(1);
  const [charges, setCharges] = useState<ChargeRow[]>([]);
  const [nextChargeKey, setNextChargeKey] = useState(1);
  const [customInstitution, setCustomInstitution] = useState("");
  // Financieras del selector: las activas que trajo la página más las que se agregan o reactivan desde el diálogo.
  const institutionQuick = useQuickCreate(catalogFinancingEntities);
  const financingEntities = institutionQuick.options;
  // Dónde queda elegida la financiera que se agregue desde el diálogo: la principal o un tramo adicional (su `key`).
  const [institutionTarget, setInstitutionTarget] = useState<"primary" | number>("primary");
  const openNewInstitution = (target: "primary" | number) => {
    setInstitutionTarget(target);
    institutionQuick.setOpen(true);
  };
  const [originBankId, setOriginBankId] = useState("none");
  const [customBank, setCustomBank] = useState("");
  const [saleType, setSaleType] = useState<string>(() => saleTypeFromQuotePaymentForm(leadHandoff?.paymentForm));
  const [paymentMethod, setPaymentMethod] = useState(() => (saleTypeFromQuotePaymentForm(leadHandoff?.paymentForm) === "cash" ? "efectivo" : "financiamiento"));
  const [initialPaymentMethod, setInitialPaymentMethod] = useState("");
  const [initialPaymentSourceId, setInitialPaymentSourceId] = useState("");
  const [ncfType, setNcfType] = useState("");
  const [customerDoc, setCustomerDoc] = useState("");
  const [customerDocVerified, setCustomerDocVerified] = useState(false);
  const [saveDoc, setSaveDoc] = useState(true);
  const [hasTradeIn, setHasTradeIn] = useState(false);
  const [tradeInMode, setTradeInMode] = useState<"new" | "existing">("new");
  const [tradeInVehicleId, setTradeInVehicleId] = useState("");
  const [tradeInStockNo, setTradeInStockNo] = useState("");
  const [tradeInVin, setTradeInVin] = useState("");
  const [tradeInMake, setTradeInMake] = useState("");
  const [tradeInModel, setTradeInModel] = useState("");
  const [tradeInYear, setTradeInYear] = useState("");
  const [tradeInColor, setTradeInColor] = useState("");
  const [tradeInMileage, setTradeInMileage] = useState("0");
  const [tradeInOwnerId, setTradeInOwnerId] = useState("");
  const [tradeInAuthRef, setTradeInAuthRef] = useState("");
  const [tradeInAcqRef, setTradeInAcqRef] = useState("");
  const [tradeInCurrency, setTradeInCurrency] = useState<"DOP" | "USD">("DOP");
  const [tradeInAgreedValue, setTradeInAgreedValue] = useState(0);
  const [tradeInReceivedAt, setTradeInReceivedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [tradeInNotes, setTradeInNotes] = useState("");
  const [, fetchDoc] = useTransition();
  const [, submitForm] = useTransition();

  const vehicle = useMemo(() => vehicles.find((v) => v.id === vehicleId), [vehicles, vehicleId]);
  const eligibleTradeInVehicles = useMemo(
    () => tradeInVehicles.filter((item) => item.id !== vehicleId),
    [tradeInVehicles, vehicleId]
  );
  const effectiveTradeInOwnerId = tradeInOwnerId || customerId;
  const requiresTradeInOwnerAuth = Boolean(
    hasTradeIn && customerId && effectiveTradeInOwnerId && effectiveTradeInOwnerId !== customerId
  );
  const hasActiveSaleFeePolicy = saleFeeOriginRules !== null;
  const policyOrigin = hasActiveSaleFeePolicy && vehicle
    ? resolveSaleFeeOrigin(vehicle.source, { origin_rules: saleFeeOriginRules })
    : null;
  const hasValidPolicyOrigin = policyOrigin === "imported" || policyOrigin === "local" || policyOrigin === "dealer_purchase";
  const policyPreviewBlocked = saleFeePolicyReadError || (hasActiveSaleFeePolicy && (!vehicle || !hasValidPolicyOrigin));

  const handleCustomerChange = (nextCustomerId: string) => {
    if (!nextCustomerId) return;
    if (!tradeInOwnerId || tradeInOwnerId === customerId) {
      setTradeInOwnerId(nextCustomerId);
    }
    setCustomerId(nextCustomerId);
    setCustomerDoc("");
    setNcfType("");
    setCustomerDocVerified(false);
    fetchDoc(async () => {
      const doc = await getCustomerDocAction(nextCustomerId);
      if (doc) {
        setCustomerDoc(doc.is_company ? doc.doc : formatCedula(doc.doc));
        setCustomerDocVerified(doc.verified);
        setNcfType(doc.is_company ? "B01" : "B02");
      }
    });
  };

  const handleVehicleChange = (id: string) => {
    if (!id) return;
    setVehicleId(id);
    if (tradeInVehicleId === id) {
      setTradeInVehicleId("");
    }
    const selected = vehicles.find((v) => v.id === id);
    if (selected) {
      setListPrice(selected.list_price ?? 0);
      setSaleCurrency(selected.list_currency || "DOP");
      if (selected.cif_exchange_rate) {
        setTasaCambio(selected.cif_exchange_rate);
        // La tasa del vehículo no guarda su fecha: el usuario indica a qué fecha corresponde.
        setTasaFuente("vehiculo");
        setTasaFecha("");
        setBcrdProposal(null);
        setBcrdMessage(null);
      }
    }
  };

  // Escribir la tasa a mano la vuelve manual, aunque antes viniera del vehículo o del Banco Central.
  const handleTasaChange = (value: string) => {
    setTasaCambio(value ? Number(value) : undefined);
    if (value) setTasaFuente("manual");
  };

  // Propone la tasa del Banco Central para la fecha de venta; no se aplica hasta que el usuario la confirma.
  const handleFetchBcrdRate = () => {
    if (!saleDate) {
      setBcrdMessage("Indica primero la fecha de venta para consultar la tasa.");
      return;
    }
    setBcrdMessage(null);
    fetchBcrdRate(async () => {
      const res = await getBancoCentralRateAction(saleDate);
      if (res.error || !res.rate) {
        setBcrdProposal(null);
        setBcrdMessage(res.error ?? "No se encontró cotización en el Banco Central para esta fecha.");
        return;
      }
      setBcrdProposal({ rate: res.rate, effectiveDate: res.effectiveDate ?? null });
    });
  };

  const handleUseBcrdRate = () => {
    if (!bcrdProposal) return;
    setTasaCambio(bcrdProposal.rate);
    setTasaFuente("banco_central");
    setTasaFecha(bcrdProposal.effectiveDate ?? "");
    setBcrdProposal(null);
    setBcrdMessage(null);
  };

  const handleExistingTradeInChange = (id: string) => {
    setTradeInVehicleId(id);
    const chosen = eligibleTradeInVehicles.find((item) => item.id === id);
    if (chosen) {
      if (chosen.purchase_price && chosen.purchase_price > 0) {
        setTradeInAgreedValue(Number(chosen.purchase_price));
      }
      if (chosen.purchase_currency === "DOP" || chosen.purchase_currency === "USD") {
        setTradeInCurrency(chosen.purchase_currency);
      }
      if (chosen.dealer_invoice_no) {
        setTradeInAcqRef(chosen.dealer_invoice_no);
      }
    }
  };

  const cur = saleCurrency as "DOP" | "USD";
  const isFinanced = saleType === "financed";

  // Cálculo de tasas del vehículo (en moneda de venta)
  const taxes = useMemo(() => {
    if (!vehicle || saleFeePolicyReadError || (hasActiveSaleFeePolicy && (!hasValidPolicyOrigin || policyOrigin === "local"))) {
      return { placa: 0, marbete: 0, co2: 0, totalTasas: 0 };
    }

    const cur = saleCurrency as "DOP" | "USD";
    const tasa = tasaCambio || (vehicle.cif_exchange_rate ?? 0);
    const isDealerPurchase = hasActiveSaleFeePolicy
      ? policyOrigin === "dealer_purchase"
      : vehicle.source === "dealer_purchase";

    if (isDealerPurchase) {
      if (!(tasa > 0) && [vehicle.placa_currency || "DOP", "DOP", vehicle.co2_currency || "DOP"].some((currency) => currency !== cur)) {
        return { placa: 0, marbete: 0, co2: 0, totalTasas: 0 };
      }
      const calc = calcularFacturaDgii({
        cifUsd: null,
        tasaCambio: tasa,
        co2GPerKm: null,
        anioFabricacion: vehicle.year,
        anioActual: new Date().getFullYear(),
        precioVenta: 0,
        moneda: cur,
        tasasGuardadas: {
          placa: { amount: vehicle.placa_amount, currency: (vehicle.placa_currency || "DOP") as "DOP" | "USD" },
          marbete: { amount: vehicle.marbete_amount, currency: "DOP" },
          co2: { amount: vehicle.co2_amount, currency: (vehicle.co2_currency || "DOP") as "DOP" | "USD" }
        }
      });
      return { placa: calc.placa, marbete: calc.marbete, co2: calc.co2, totalTasas: Math.round((calc.placa + calc.marbete + calc.co2) * 100) / 100 };
    }

    // Si el vehículo ya tiene los impuestos precalculados en DOP
    let placaDop = vehicle.placa_amount ?? 0;
    let marbeteDop = vehicle.marbete_amount ?? 0;
    let co2Dop = vehicle.co2_amount ?? 0;

    if (!placaDop && !marbeteDop && !co2Dop && (vehicle.cif_usd || vehicle.year)) {
      const calc = calcularImpuestosVehiculo({
        cifUsd: vehicle.cif_usd,
        tasaCambio: tasa,
        co2GPerKm: vehicle.co2_g_km,
        anioFabricacion: vehicle.year,
        monedaLista: "DOP"
      });
      placaDop = calc.placa;
      marbeteDop = calc.marbete;
      co2Dop = calc.co2;
    }

    if (cur === "USD" && tasa > 0) {
      const placa = Math.round((placaDop / tasa) * 100) / 100;
      const marbete = Math.round((marbeteDop / tasa) * 100) / 100;
      const co2 = Math.round((co2Dop / tasa) * 100) / 100;
      return { placa, marbete, co2, totalTasas: Math.round((placa + marbete + co2) * 100) / 100 };
    }

    const totalTasas = Math.round((placaDop + marbeteDop + co2Dop) * 100) / 100;
    return { placa: placaDop, marbete: marbeteDop, co2: co2Dop, totalTasas };
  }, [vehicle, saleCurrency, tasaCambio, saleFeePolicyReadError, hasActiveSaleFeePolicy, hasValidPolicyOrigin, policyOrigin]);

  const additionalTaxes = 0;
  const nonAdditionalTaxes = taxes.totalTasas;

  const requiresExchangeRate = Boolean(
    (vehicle && (
      saleCurrency === "USD"
      || vehicle.cif_usd
      || ((hasActiveSaleFeePolicy ? policyOrigin === "dealer_purchase" : vehicle.source === "dealer_purchase")
        && [vehicle.placa_currency || "DOP", "DOP", vehicle.co2_currency || "DOP"].some((currency) => currency !== saleCurrency))
    ))
    || (hasTradeIn && tradeInCurrency !== saleCurrency)
  );

  // En importados se quitan las tasas del precio público; en compras a dealer ya se guardó limpio.
  const precioVentaLimpio = policyPreviewBlocked
    ? 0
    : salePriceFromListPrice(listPrice, vehicle?.source ?? "", taxes.totalTasas, hasActiveSaleFeePolicy ? policyOrigin ?? undefined : undefined);
  const baseImponible = Math.round((precioVentaLimpio / 1.18) * 100) / 100;
  const itbisVehiculo = Math.round((baseImponible * 0.18) * 100) / 100;

  // Financiamiento: inicial + permuta + banco + dealer = total (la factura no cambia).
  const totalVenta = policyPreviewBlocked
    ? 0
    : hasActiveSaleFeePolicy
      ? precioVentaLimpio
      : Math.round((vehicle?.source === "dealer_purchase"
        ? listPrice + additionalTaxes
        : listPrice - nonAdditionalTaxes) * 100) / 100;
  const tradeInConversion = useMemo(() => {
    if (!hasTradeIn || tradeInAgreedValue <= 0) return null;
    return convertTradeInToSaleCurrency({
      agreedValue: tradeInAgreedValue,
      tradeInCurrency,
      saleCurrency: cur,
      exchangeRate: tasaCambio ?? null
    });
  }, [hasTradeIn, tradeInAgreedValue, tradeInCurrency, cur, tasaCambio]);
  const appliedTradeInAmount = hasTradeIn && tradeInConversion?.ok ? tradeInConversion.appliedAmount : 0;
  const handleSaleTypeChange = (value: string) => {
    setSaleType(value);
    const cashInitial = Math.max(0, Math.round((totalVenta - appliedTradeInAmount) * 100) / 100);
    setPaymentMethod(value === "cash" ? (cashInitial === 0 && appliedTradeInAmount > 0 ? "permuta" : "efectivo") : "financiamiento");
    if (value === "cash") {
      setDownPayment(cashInitial);
      setDealerFinanced(0);
      setDealerTerm(0);
      setDealerRate(0);
    }
  };
  const expectedCashDownPayment = Math.max(0, Math.round((totalVenta - appliedTradeInAmount) * 100) / 100);
  useEffect(() => {
    if (saleType === "cash" && vehicle && downPayment !== expectedCashDownPayment) {
      setDownPayment(expectedCashDownPayment);
    }
  }, [saleType, vehicle, expectedCashDownPayment, downPayment]);
  useEffect(() => {
    if (saleType === "cash") {
      if (expectedCashDownPayment === 0 && appliedTradeInAmount > 0 && paymentMethod === "efectivo") {
        setPaymentMethod("permuta");
      } else if (expectedCashDownPayment > 0 && paymentMethod === "permuta") {
        setPaymentMethod("efectivo");
      }
    }
  }, [saleType, expectedCashDownPayment, appliedTradeInAmount, paymentMethod]);
  const split = splitSaleFinancing({
    total: totalVenta,
    downPayment,
    tradeInAmount: appliedTradeInAmount,
    dealerAmount: dealerFinanced,
    saleType: isFinanced ? "financed" : "cash"
  });
  const extraLegsTotal = Math.round(extraLegs.reduce((sum, leg) => sum + (leg.entityId ? leg.principal : 0), 0) * 100) / 100;
  const primaryAmount = Math.max(0, Math.round((split.bankAmount - extraLegsTotal) * 100) / 100);
  const extraLegsOverflow = extraLegsTotal - split.bankAmount > 0.01;
  const extraLegsPayload = JSON.stringify(
    extraLegs
      .filter((leg) => leg.entityId)
      .map((leg) => ({ financial_entity_id: leg.entityId, principal: leg.principal, annual_rate: leg.rate, term_months: leg.term }))
  );
  const bankPortion = buildFinancingPortion(primaryAmount, bankRate, bankTerm);
  const legsIssues: string[] = [];
  if (isFinanced) {
    extraLegs.forEach((leg, index) => {
      const n = index + 2;
      if (!leg.entityId) legsIssues.push(`Financiera ${n}: elige la financiera o quita la fila.`);
      else {
        if (leg.principal <= 0) legsIssues.push(`Financiera ${n}: indica el monto.`);
        if (leg.term < 1) legsIssues.push(`Financiera ${n}: indica el plazo en meses.`);
      }
    });
    if (extraLegs.length > 0 && !financingEntities.some((entity) => entity.id === financingInstitutionId)) {
      legsIssues.push("Selecciona la financiera principal del catálogo.");
    }
    if (primaryAmount > 0.004 && bankTerm <= 0) legsIssues.push("Indica el plazo de la financiera principal.");
  }
  const chargeLegOptions = [
    ...(primaryAmount > 0 && financingEntities.some((entity) => entity.id === financingInstitutionId)
      ? [{ ref: financingInstitutionId, label: financingEntities.find((entity) => entity.id === financingInstitutionId)?.name ?? "Financiera principal", principal: primaryAmount, term: bankTerm }]
      : []),
    ...extraLegs
      .filter((leg) => leg.entityId)
      .map((leg) => ({ ref: leg.entityId, label: financingEntities.find((entity) => entity.id === leg.entityId)?.name ?? "Financiera", principal: leg.principal, term: leg.term })),
    ...(dealerFinanced > 0 ? [{ ref: "dealer", label: "Dealer (crédito propio)", principal: dealerFinanced, term: dealerTerm }] : [])
  ];
  const closingChargesPayload = JSON.stringify(
    charges.map((row) => ({
      leg_ref: row.legRef,
      concept: row.concept,
      beneficiary_kind: row.beneficiary,
      beneficiary_name: row.beneficiaryName,
      basis: row.basis,
      value: row.value,
      mode: row.mode,
      interest_on_charge: row.mode === "financed" && row.interest,
      tax_treatment: row.tax,
      tax_rate: row.tax === "taxable" ? row.taxRate : 0,
      amount_includes_tax: row.tax === "taxable" && row.includesTax,
      support_ref: row.support,
      waiver_reason: row.mode === "waived" ? row.waiverReason : null,
      waiver_cost_borne_by: row.mode === "waived" ? row.borneBy : null
    }))
  );
  const chargesInvalid = charges.some((row) => {
    const leg = chargeLegOptions.find((option) => option.ref === row.legRef);
    if (!leg) return true;
    return Boolean(computeClosingCharge(
      {
        leg_ref: row.legRef, concept: row.concept.trim(), beneficiary_kind: row.beneficiary, beneficiary_name: row.beneficiaryName.trim() || null,
        basis: row.basis, value: row.value, mode: row.mode, interest_on_charge: row.interest, tax_treatment: row.tax, tax_rate: row.taxRate,
        amount_includes_tax: row.includesTax, support_ref: row.support.trim() || null, waiver_reason: row.waiverReason.trim() || null,
        waiver_cost_borne_by: row.mode === "waived" ? row.borneBy : null
      },
      { legPrincipal: leg.principal, legTermMonths: leg.term, salePrice: totalVenta }
    ).error);
  });
  const updateCharge = (key: number, patch: Partial<ChargeRow>) => setCharges((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const dealerPortion = buildFinancingPortion(split.dealerAmount, dealerRate, dealerTerm);
  const initialPaymentAmount = Math.round(downPayment * 100) / 100;
  const collectionCurrency = cur;
  const availableCashBoxes = cashBoxes.filter((box) => box.currency === collectionCurrency);
  const availableBankAccounts = bankAccounts.filter((account) => account.currency === collectionCurrency);
  const selectedInstitution = financingEntities.find((entity) => entity.id === financingInstitutionId);
  const institutionName = financingInstitutionId === "custom" ? customInstitution.trim() : selectedInstitution?.name ?? "";
  const selectedBank = banks.find((entity) => entity.id === originBankId);
  const bankName = originBankId === "custom" ? customBank.trim() : selectedBank?.name ?? "";
  const hasDestructiveEcfWarning = ecfWarnings.some((warning) => warning.tone === "destructive");
  const feeModeLabel = hasActiveSaleFeePolicy && policyOrigin === "dealer_purchase" ? "Incluido" : "Informativo";

  return (
    <>
    <form
      onSubmit={(event) => {
        // Se envía sin dejar que React reinicie el formulario: si el servidor rechaza la venta,
        // lo capturado (selecciones, financieras, gastos de cierre) se conserva.
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        submitForm(() => action(data));
      }}
      className="space-y-6"
    >
      {/* Campos ocultos enviados a la Server Action */}
      <input type="hidden" name="sale_price" value={precioVentaLimpio} />
      <input type="hidden" name="financed_amount" value={split.financedAmount} />
      <input type="hidden" name="financing_institution" value={institutionName} />
      <input type="hidden" name="bank_origin_destination" value={bankName} />
      <input type="hidden" name="initial_payment_method" value={initialPaymentMethod} />
      <input type="hidden" name="initial_payment_source_id" value={initialPaymentSourceId} />
      {leadHandoff ? (
        <>
          <input type="hidden" name="lead_id" value={leadHandoff.leadId} />
          <input type="hidden" name="quote_id" value={leadHandoff.quoteId} />
          <input type="hidden" name="vehicle_id" value={leadHandoff.vehicleId} />
        </>
      ) : null}
      <input
        type="hidden"
        name="financing_institution_id"
        value={financingInstitutionId === "custom" || financingInstitutionId === "none" ? "" : financingInstitutionId}
      />
      <input
        type="hidden"
        name="origin_bank_id"
        value={originBankId === "custom" || originBankId === "none" ? "" : originBankId}
      />

      {ecfWarnings.length > 0 ? (
        <div
          role="status"
          className={
            hasDestructiveEcfWarning
              ? "rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm"
              : "rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm"
          }
        >
          <p className="font-medium">Preparación e-CF</p>
          <ul className="mt-1 space-y-1">
            {ecfWarnings.map((warning) => (
              <li
                key={`${warning.code}:${warning.subject}`}
                className={warning.tone === "destructive" ? "text-destructive" : "text-muted-foreground"}
              >
                {warning.message}
                {warning.link === "/settings" && showSettingsLink ? (
                  <>
                    {" "}
                    <Link href="/settings" className="underline underline-offset-2">
                      Configurar
                    </Link>
                  </>
                ) : null}
                {warning.link === "/impuestos/609" && showNcfLink ? (
                  <>
                    {" "}
                    <Link href="/impuestos/609" className="underline underline-offset-2">
                      Ver B17
                    </Link>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {leadHandoffError ? (
        <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {leadHandoffError} Abre una cotización aceptada y vigente desde el CRM o continúa con una venta nueva sin el enlace.
        </div>
      ) : null}
      {saleFeePolicyReadError || (hasActiveSaleFeePolicy && vehicle && !hasValidPolicyOrigin) ? (
        <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {saleFeePolicyReadError
            ? "No se pudo verificar la política activa de cargos; no se puede previsualizar ni crear esta venta."
            : policyOrigin === "excluded"
              ? "El origen de este vehículo está excluido de la política activa."
              : "El origen de este vehículo no está clasificado en la política activa."}
        </div>
      ) : null}
      {leadHandoff ? (
        <div role="status" className="rounded-md border bg-muted/30 px-4 py-3 text-sm">
          <p className="font-medium">Traspaso desde CRM · {leadHandoff.leadName}</p>
          <p className="text-muted-foreground">
            Teléfono: {leadHandoff.leadPhone || "—"} · Correo: {leadHandoff.leadEmail || "—"}
          </p>
          <p className="mt-1 text-muted-foreground">
            Cotización aceptada: {fmtMoney(leadHandoff.listPrice, leadHandoff.currency)}. Selecciona o registra el cliente ERP que corresponda; el prospecto no se convertirá automáticamente.
          </p>
          {leadHandoff.paymentForm ? (
            <p className="text-muted-foreground">
              Forma de pago de la cotización: {leadHandoff.paymentForm === "cash" ? "Contado" : "Financiamiento"}{leadHandoff.paymentDetails ? ` · ${leadHandoff.paymentDetails}` : ""}.
            </p>
          ) : null}
          <Link href="/customers/new" className="mt-1 inline-block underline underline-offset-2">Registrar cliente</Link>
        </div>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2">
        {/* 1. Cliente y Documentos Fiscales */}
        <div className="grid gap-2">
           <HelpLabel help="Cliente que realiza la compra y a cuyo nombre se registrará la orden.">Cliente *</HelpLabel>
          <Select name="customer_id" required value={customerId} onValueChange={handleCustomerChange}>
            <SelectTrigger><SelectValue placeholder="Selecciona cliente" /></SelectTrigger>
            <SelectContent>
              {customers.length ? customers.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.full_name}</SelectItem>
              )) : <SelectEmpty>Registra un cliente antes de crear la venta.</SelectEmpty>}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
           <HelpLabel help="Vehículo disponible del inventario que se está vendiendo.">Vehículo *</HelpLabel>
          {leadHandoff ? (
            <Input value={vehicle?.label ?? "Vehículo de la cotización"} readOnly aria-readonly="true" />
          ) : (
            <Select name="vehicle_id" required value={vehicleId} onValueChange={handleVehicleChange}>
              <SelectTrigger><SelectValue placeholder="Selecciona vehículo" /></SelectTrigger>
              <SelectContent>
                {vehicles.length ? vehicles.map((v) => (
                  <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>
                )) : <SelectEmpty>No hay vehículos disponibles para vender.</SelectEmpty>}
              </SelectContent>
            </Select>
          )}
          {vehicle?.out_notice ? (
            <p role="status" className="rounded-md border border-warning/40 bg-warning/15 p-2 text-xs text-warning">{vehicle.out_notice}</p>
          ) : null}
        </div>

        <div className="grid gap-2">
           <HelpLabel help="Selecciona B01 para una empresa con crédito fiscal o B02 para una persona física/venta de consumo." href={REFERENCE_LINKS.ncfTypes} linkLabel="Consultar tipos de NCF en DGII">Tipo de facturación *</HelpLabel>
          <Select name="ncf_type" value={ncfType} onValueChange={setNcfType}>
            <SelectTrigger><SelectValue placeholder="Selecciona tipo" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="B01">B01 — Crédito Fiscal (empresa)</SelectItem>
              <SelectItem value="B02">B02 — Consumo (persona)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
           <HelpLabel help="Cédula dominicana del comprador persona o RNC del comprador empresa. Se valida y se cifra al guardarse." href={REFERENCE_LINKS.cedula} linkLabel="Consultar documentos en DGII">Documento fiscal (cédula/RNC)</HelpLabel>
          <Input
            name="customer_doc"
            value={customerDoc}
            onChange={(e) => setCustomerDoc(formatCustomerDoc(e.target.value))}
            placeholder="000-1234567-8 o 131234567"
          />
          {customerDoc ? (
            <p className={customerDocVerified ? "text-xs text-emerald-600 dark:text-emerald-400" : "text-xs text-amber-600 dark:text-amber-400"}>
              {customerDocVerified ? "Documento verificado" : "Documento pendiente de verificación"}
            </p>
          ) : null}
          <div className="flex items-center gap-2">
            <Checkbox id="save_doc_to_customer" checked={saveDoc} onCheckedChange={(v) => setSaveDoc(Boolean(v))} />
             <Label htmlFor="save_doc_to_customer" className="text-xs text-muted-foreground">Guardar documento en la ficha del cliente</Label>
             <HelpTooltip text="Si está activo, el documento capturado también actualizará la ficha del cliente seleccionado." />
          </div>
          <input type="hidden" name="save_doc_to_customer" value={saveDoc ? "on" : ""} />
        </div>

        {/* 2. Precios y Condiciones Comerciales */}
        <div className="grid gap-2">
           <HelpLabel htmlFor="list_price" help="Precio total que pagará el cliente por el vehículo. Incluye ITBIS; las tasas se desglosan en el resumen fiscal." href={REFERENCE_LINKS.itbis} linkLabel="Consultar ITBIS en DGII">{vehicle?.source === "dealer_purchase" ? "Precio del vehículo (con ITBIS) *" : "Precio de lista (Público total) *"}</HelpLabel>
          <Input
            id="list_price"
            name="list_price"
            type="number"
            min={1}
            step="0.01"
            required
            value={listPrice || ""}
            readOnly={Boolean(leadHandoff)}
            onChange={(e) => setListPrice(Number(e.target.value))}
          />
          <p className="text-xs text-muted-foreground">
            Precio de venta del vehículo (con ITBIS): <b>{fmtMoney(precioVentaLimpio, cur)}</b>
          </p>
        </div>

        <div className="grid gap-2">
           <HelpLabel help="Moneda en la que se cotiza y factura la venta.">Moneda de la venta</HelpLabel>
          {leadHandoff ? (
            <>
              <input type="hidden" name="sale_currency" value={saleCurrency} />
              <Input value={saleCurrency} readOnly aria-readonly="true" />
            </>
          ) : (
            <Select name="sale_currency" value={saleCurrency} onValueChange={setSaleCurrency}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="DOP">DOP</SelectItem>
                <SelectItem value="USD">USD</SelectItem>
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="grid gap-2">
           <HelpLabel htmlFor="tasa_cambio" help="Pesos dominicanos por cada dólar usados para expresar el equivalente fiscal y convertir las tasas cuando la venta es en USD." href={REFERENCE_LINKS.bancoCentral} linkLabel="Consultar Banco Central">Tasa de cambio USD→DOP{requiresExchangeRate ? " *" : ""}</HelpLabel>
          <Input
            id="tasa_cambio"
            name="tasa_cambio"
            type="number"
            min={0}
            step="0.0001"
            required={requiresExchangeRate}
            value={tasaCambio ?? ""}
            onChange={(e) => handleTasaChange(e.target.value)}
            placeholder="Ej. 60.2500"
          />
          <p className="text-xs text-muted-foreground">
            {requiresExchangeRate && !tasaCambio
              ? "Requerida: el vehículo tiene CIF o la venta es en USD."
              : "Al elegir el vehículo se usa la tasa de su importación; también puedes traer la del Banco Central o escribir otra."}
          </p>
        </div>

        {saleCurrency === "USD" ? (
          <div className="grid gap-3 rounded-lg border bg-muted/20 p-4 md:col-span-2">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="grid gap-2">
                <HelpLabel htmlFor="tasa_cambio_fecha" help="Fecha a la que corresponde la tasa. Queda guardada en la orden y en la factura.">Fecha de la tasa *</HelpLabel>
                <Input
                  id="tasa_cambio_fecha"
                  name="tasa_cambio_fecha"
                  type="date"
                  required
                  max={new Date().toISOString().slice(0, 10)}
                  value={tasaFecha}
                  onChange={(e) => setTasaFecha(e.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <HelpLabel help="De dónde salió la tasa: Banco Central (propuesta confirmada), la del vehículo o una escrita a mano.">Fuente de la tasa *</HelpLabel>
                <Select
                  name="tasa_cambio_fuente"
                  required
                  value={tasaFuente}
                  onValueChange={(value) => { if (isExchangeRateSource(value)) setTasaFuente(value); }}
                >
                  <SelectTrigger><SelectValue placeholder="Selecciona la fuente" /></SelectTrigger>
                  <SelectContent>
                    {EXCHANGE_RATE_SOURCES.map((source) => (
                      <SelectItem key={source} value={source}>{EXCHANGE_RATE_SOURCE_LABELS[source]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={handleFetchBcrdRate} disabled={bcrdPending}>
                {bcrdPending ? "Consultando..." : "Traer tasa del Banco Central"}
              </Button>
              <span className="text-xs text-muted-foreground">Consulta la tasa de venta del día hábil anterior a la fecha de venta. No se aplica hasta que la confirmes.</span>
            </div>
            {bcrdProposal ? (
              <div className="grid gap-2 rounded-md border border-brand/40 bg-background p-3 text-sm" role="status">
                <p>
                  El Banco Central propone <b>RD$ {bcrdProposal.rate.toFixed(4)}</b>
                  {bcrdProposal.effectiveDate ? <> vigente al <b>{bcrdProposal.effectiveDate}</b></> : null}.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="brand" onClick={handleUseBcrdRate}>Usar esta tasa</Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setBcrdProposal(null)}>Descartar</Button>
                </div>
              </div>
            ) : null}
            {bcrdMessage ? <p className="text-xs text-destructive" role="alert">{bcrdMessage}</p> : null}
            {tasaFuente === "vehiculo" && !tasaFecha ? (
              <p className="text-xs text-muted-foreground">La tasa del vehículo no guarda su fecha: indica a qué fecha corresponde.</p>
            ) : null}
          </div>
        ) : null}

        <div className="grid gap-2">
           <HelpLabel htmlFor="sale_date" help="Fecha en que se formaliza la venta y se crea la orden.">Fecha de venta *</HelpLabel>
          <Input
            id="sale_date"
            name="sale_date"
            type="date"
            required
            value={saleDate}
            onChange={(e) => setSaleDate(e.target.value)}
          />
        </div>

        <div className="grid gap-2">
           <HelpLabel help="Contado registra el pago completo; financiamiento registra una cuota inicial y un monto pendiente.">Tipo de venta *</HelpLabel>
          <Select name="sale_type" value={saleType} onValueChange={handleSaleTypeChange}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="financed">Financiamiento</SelectItem>
              <SelectItem value="cash">Contado (pago completo)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
           <HelpLabel htmlFor="down_payment" help="Monto que el cliente paga al inicio. Reduce el monto que queda financiado.">Cuota inicial</HelpLabel>
          <Input
            id="down_payment"
            name="down_payment"
            type="number"
            min={0}
            step="0.01"
            value={downPayment || ""}
            readOnly={saleType === "cash"}
            onChange={(e) => setDownPayment(Number(e.target.value))}
          />
          {saleType === "cash" && appliedTradeInAmount > 0 ? (
            <p className="text-xs text-muted-foreground">
              Diferencia monetaria tras aplicar la permuta: {fmtMoney(downPayment, cur)}
            </p>
          ) : null}
        </div>

        {/* Vehículo recibido en permuta (parte de pago) */}
        <div className="grid gap-4 rounded-lg border bg-muted/20 p-4 md:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Checkbox
                id="has_trade_in"
                checked={hasTradeIn}
                onCheckedChange={(checked) => setHasTradeIn(Boolean(checked))}
              />
              <Label htmlFor="has_trade_in" className="text-sm font-semibold cursor-pointer">
                Recibir vehículo en permuta (parte de pago)
              </Label>
            </div>
            {hasTradeIn ? (
              <span className="text-xs font-medium text-brand">
                Aplicado a la venta: {fmtMoney(appliedTradeInAmount, cur)}
              </span>
            ) : (
              <span className="text-xs text-muted-foreground">
                No genera ingreso de caja/banco y crea la compra vinculada al inventario.
              </span>
            )}
          </div>
          <input type="hidden" name="has_trade_in" value={hasTradeIn ? "on" : ""} />

          {hasTradeIn ? (
            <div className="grid gap-4 border-t pt-4 md:grid-cols-2">
              <input type="hidden" name="trade_in_exchange_rate" value={tasaCambio ?? ""} />
              <div className="grid gap-2">
                <Label>Origen de la unidad recibida *</Label>
                <Select name="trade_in_mode" value={tradeInMode} onValueChange={(v) => setTradeInMode(v === "existing" ? "existing" : "new")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="new">Registrar vehículo nuevo en permuta</SelectItem>
                    <SelectItem value="existing">Seleccionar unidad trade-in existente</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {tradeInMode === "existing" ? (
                <div className="grid gap-2">
                  <Label>Unidad en inventario (origen permuta) *</Label>
                  <Select name="trade_in_vehicle_id" value={tradeInVehicleId} onValueChange={handleExistingTradeInChange}>
                    <SelectTrigger><SelectValue placeholder="Selecciona unidad elegible" /></SelectTrigger>
                    <SelectContent>
                      {eligibleTradeInVehicles.length ? eligibleTradeInVehicles.map((v) => (
                        <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>
                      )) : <SelectEmpty>No hay unidades trade-in libres disponibles.</SelectEmpty>}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <>
                  <div className="grid gap-2">
                    <Label htmlFor="trade_in_stock_no">Stock vehículo recibido *</Label>
                    <Input id="trade_in_stock_no" name="trade_in_stock_no" value={tradeInStockNo} onChange={(e) => setTradeInStockNo(e.target.value)} placeholder="TI-0001" required maxLength={60} />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="trade_in_vin">VIN vehículo recibido *</Label>
                    <Input id="trade_in_vin" name="trade_in_vin" value={tradeInVin} onChange={(e) => setTradeInVin(e.target.value.toUpperCase())} placeholder="17 caracteres alfanuméricos" required minLength={5} maxLength={17} />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="trade_in_make">Marca recibida *</Label>
                    <Input id="trade_in_make" name="trade_in_make" value={tradeInMake} onChange={(e) => setTradeInMake(e.target.value)} placeholder="Toyota" required />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="trade_in_model">Modelo recibido *</Label>
                    <Input id="trade_in_model" name="trade_in_model" value={tradeInModel} onChange={(e) => setTradeInModel(e.target.value)} placeholder="Corolla" required />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="trade_in_year">Año</Label>
                    <Input id="trade_in_year" name="trade_in_year" type="number" min={1900} max={2100} value={tradeInYear} onChange={(e) => setTradeInYear(e.target.value)} placeholder="2020" />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="trade_in_color">Color</Label>
                    <Input id="trade_in_color" name="trade_in_color" value={tradeInColor} onChange={(e) => setTradeInColor(e.target.value)} placeholder="Blanco" />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="trade_in_mileage">Millaje / Km</Label>
                    <Input id="trade_in_mileage" name="trade_in_mileage" type="number" min={0} value={tradeInMileage} onChange={(e) => setTradeInMileage(e.target.value)} />
                  </div>
                </>
              )}

              <div className="grid gap-2">
                <HelpLabel help="Titular registrado en la matrícula del vehículo entregado en permuta.">Titular de la unidad recibida *</HelpLabel>
                <Select name="trade_in_owner_id" value={effectiveTradeInOwnerId} onValueChange={setTradeInOwnerId}>
                  <SelectTrigger><SelectValue placeholder="Igual al comprador" /></SelectTrigger>
                  <SelectContent>
                    {customers.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.id === customerId ? `${c.full_name} (comprador)` : c.full_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {requiresTradeInOwnerAuth ? (
                <div className="grid gap-2">
                  <HelpLabel htmlFor="trade_in_authorization_ref" help="Documento que autoriza vender o ceder el vehículo cuando el titular no coincide con el comprador.">Autorización de venta del titular *</HelpLabel>
                  <Input
                    id="trade_in_authorization_ref"
                    name="trade_in_authorization_ref"
                    value={tradeInAuthRef}
                    onChange={(e) => setTradeInAuthRef(e.target.value)}
                    placeholder="Ej. Poder notarial / Autorización AUT-001"
                    required
                    minLength={3}
                    maxLength={120}
                  />
                </div>
              ) : null}

              <div className="grid gap-2">
                <HelpLabel htmlFor="trade_in_acquisition_ref" help="Referencia del acto de permuta, recibo o comprobante de compra de la unidad recibida.">Referencia comprobante / acto de permuta *</HelpLabel>
                <Input
                  id="trade_in_acquisition_ref"
                  name="trade_in_acquisition_ref"
                  value={tradeInAcqRef}
                  onChange={(e) => setTradeInAcqRef(e.target.value)}
                  placeholder="Ej. ACT-PERM-001"
                  required
                  minLength={2}
                  maxLength={120}
                />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="trade_in_agreed_value">Valor acordado *</Label>
                <Input
                  id="trade_in_agreed_value"
                  name="trade_in_agreed_value"
                  type="number"
                  min={0.01}
                  step="0.01"
                  required
                  value={tradeInAgreedValue || ""}
                  onChange={(e) => setTradeInAgreedValue(Number(e.target.value) || 0)}
                />
              </div>

              <div className="grid gap-2">
                <Label>Moneda de valoración *</Label>
                <Select name="trade_in_currency" value={tradeInCurrency} onValueChange={(v) => setTradeInCurrency(v === "USD" ? "USD" : "DOP")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DOP">DOP</SelectItem>
                    <SelectItem value="USD">USD</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="trade_in_received_at">Fecha de recepción *</Label>
                <Input
                  id="trade_in_received_at"
                  name="trade_in_received_at"
                  type="date"
                  required
                  value={tradeInReceivedAt}
                  onChange={(e) => setTradeInReceivedAt(e.target.value)}
                />
              </div>

              <div className="grid gap-2 md:col-span-2">
                <Label htmlFor="trade_in_notes">Observaciones de recepción</Label>
                <Input
                  id="trade_in_notes"
                  name="trade_in_notes"
                  maxLength={500}
                  value={tradeInNotes}
                  onChange={(e) => setTradeInNotes(e.target.value)}
                  placeholder="Condición, documentos entregados o detalle de valoración"
                />
              </div>

              {tradeInConversion && !tradeInConversion.ok ? (
                <p className="text-sm font-medium text-destructive md:col-span-2">{tradeInConversion.error}</p>
              ) : tradeInAgreedValue > 0 && tradeInCurrency !== cur ? (
                <p className="text-xs text-muted-foreground md:col-span-2">
                  Equivalente aplicado a la venta ({cur}): <b>{fmtMoney(appliedTradeInAmount, cur)}</b> (tasa {tasaCambio?.toFixed(4)})
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        {initialPaymentAmount > 0 ? (
          <div className="grid gap-3 rounded-lg border bg-muted/30 p-4 md:col-span-2">
            <div>
              <h3 className="text-sm font-semibold">Cobro de la cuota inicial</h3>
              <p className="text-xs text-muted-foreground">
                Se registrarán {fmtMoney(initialPaymentAmount, cur)} como cobro al crear la orden.
              </p>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="grid gap-2">
                <HelpLabel help="Selecciona el medio utilizado para cobrar la inicial.">Forma de cobro *</HelpLabel>
                <Select
                  value={initialPaymentMethod}
                  onValueChange={(value) => {
                    if (!value) return;
                    setInitialPaymentMethod(value);
                    setInitialPaymentSourceId("");
                  }}
                >
                  <SelectTrigger><SelectValue placeholder="Selecciona forma de cobro" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cash">Efectivo</SelectItem>
                    <SelectItem value="transfer">Transferencia</SelectItem>
                    <SelectItem value="card">Tarjeta</SelectItem>
                    <SelectItem value="check">Cheque</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {initialPaymentMethod ? (
                <div className="grid gap-2">
                  <HelpLabel help="La cuenta o caja debe estar activa y tener la misma moneda de la venta.">
                    {initialPaymentMethod === "cash" ? "Caja receptora *" : "Cuenta bancaria receptora *"}
                  </HelpLabel>
                  <Select value={initialPaymentSourceId} onValueChange={(value) => { if (value) setInitialPaymentSourceId(value); }}>
                    <SelectTrigger>
                      <SelectValue placeholder={initialPaymentMethod === "cash" ? "Selecciona caja abierta" : "Selecciona cuenta activa"} />
                    </SelectTrigger>
                    <SelectContent>
                      {initialPaymentMethod === "cash"
                        ? availableCashBoxes.map((box) => (
                            <SelectItem key={box.id} value={box.id}>{box.name} ({box.currency})</SelectItem>
                          ))
                        : availableBankAccounts.map((account) => (
                            <SelectItem key={account.id} value={account.id}>{account.name} ({account.currency})</SelectItem>
                          ))}
                      {initialPaymentMethod === "cash" && availableCashBoxes.length === 0 ? (
                        <SelectEmpty>No hay cajas abiertas en {collectionCurrency}.</SelectEmpty>
                      ) : null}
                      {initialPaymentMethod !== "cash" && availableBankAccounts.length === 0 ? (
                        <SelectEmpty>No hay cuentas activas en {collectionCurrency}.</SelectEmpty>
                      ) : null}
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {isFinanced ? (
          <>
            <div className="grid gap-2 md:col-span-2 border-t pt-4">
              <h3 className="text-sm font-semibold">Financiera principal</h3>
              <p className="text-xs text-muted-foreground">
                Banco o financiera externa (por ejemplo Alfa Global) que otorga el crédito al cliente. Su monto es el resto después de la inicial, la permuta, el financiamiento directo del dealer y las otras financieras.
              </p>
            </div>
            <div className="grid gap-2">
               <HelpLabel help="Banco o financiera del catálogo que otorga el crédito al cliente.">Institución financiera</HelpLabel>
              <Select value={financingInstitutionId} onValueChange={setFinancingInstitutionId}>
                <SelectTrigger><SelectValue placeholder="Selecciona institución" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin institución</SelectItem>
                  {financingEntities.map((entity) => (
                    <SelectItem key={entity.id} value={entity.id}>{entity.name}</SelectItem>
                  ))}
                  <SelectItem value="custom">Otra (escribir)</SelectItem>
                </SelectContent>
              </Select>
              {financingInstitutionId === "custom" ? (
                <Input value={customInstitution} onChange={(e) => setCustomInstitution(e.target.value)} placeholder="Nombre de la institución" maxLength={80} />
              ) : null}
              <Button type="button" variant="link" size="sm" className="h-auto justify-start p-0 text-xs" onClick={() => openNewInstitution("primary")}>
                ¿No está en la lista? Agregar una financiera al catálogo
              </Button>
            </div>
            <div className="grid gap-2">
               <HelpLabel help="Monto que financia la financiera principal. Se calcula como el total menos la inicial, la permuta, el financiamiento directo y las otras financieras.">Monto de la financiera principal</HelpLabel>
              <Input value={fmtMoney(primaryAmount, cur)} readOnly disabled />
              <p className="text-xs text-muted-foreground">
                {fmtMoney(downPayment, cur)} inicial
                {split.tradeInAmount > 0 ? ` + ${fmtMoney(split.tradeInAmount, cur)} permuta` : ""}
                {` + ${fmtMoney(primaryAmount, cur)} principal`}
                {extraLegsTotal > 0 ? ` + ${fmtMoney(extraLegsTotal, cur)} otras financieras` : ""}
                {` + ${fmtMoney(split.dealerAmount, cur)} dealer = ${fmtMoney(totalVenta, cur)}`}
              </p>
            </div>
            <div className="grid gap-2">
               <HelpLabel htmlFor="term_months" help="Meses pactados para pagar lo que financia la financiera principal.">Plazo financiera principal (meses)</HelpLabel>
              <Input id="term_months" name="term_months" type="number" min={0} value={bankTerm || ""} onChange={(e) => setBankTerm(Number(e.target.value) || 0)} />
            </div>
            <div className="grid gap-2">
               <HelpLabel htmlFor="interest_rate" help="Tasa de interés anual indicada por la financiera principal.">Tasa anual financiera principal (%)</HelpLabel>
              <Input id="interest_rate" name="interest_rate" type="number" min={0} step="0.01" value={bankRate || ""} onChange={(e) => setBankRate(Number(e.target.value) || 0)} />
              {primaryAmount > 0 && bankTerm > 0 ? (
                <p className="text-xs text-muted-foreground">Cuota estimada financiera principal: {fmtMoney(bankPortion.payment, cur)}</p>
              ) : null}
            </div>

            <div className="grid gap-3 md:col-span-2 border-t pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">Otras financieras externas (opcional)</h3>
                  <p className="text-xs text-muted-foreground">
                    Si el crédito lo reparten varias financieras (por ejemplo un banco y Alfa Global), agrega aquí un tramo por cada una de las demás, con su monto, plazo y tasa.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={extraLegs.length >= 4}
                  onClick={() => {
                    setExtraLegs((legs) => [...legs, { key: nextLegKey, entityId: "", principal: 0, term: 0, rate: 0 }]);
                    setNextLegKey((key) => key + 1);
                  }}
                >
                  Agregar tramo de financiamiento
                </Button>
              </div>
              <input type="hidden" name="extra_financing_legs" value={extraLegsPayload} />
              {extraLegs.map((leg, index) => {
                const base = `extra-leg-${leg.key}`;
                return (
                  <div key={leg.key} role="group" aria-label={`Financiera adicional ${index + 2}`} className="grid gap-3 rounded-lg border bg-muted/20 p-3 md:grid-cols-5">
                    <div className="grid gap-2 md:col-span-2">
                      <QuickCreateLabel htmlFor={`${base}-entity`} createLabel="Nueva financiera" onCreate={() => openNewInstitution(leg.key)}>
                        Financiera {index + 2}
                      </QuickCreateLabel>
                      <Select value={leg.entityId || "none"} onValueChange={(value) => setExtraLegs((legs) => legs.map((item) => item.key === leg.key ? { ...item, entityId: value === "none" ? "" : value } : item))}>
                        <SelectTrigger id={`${base}-entity`}><SelectValue placeholder="Selecciona financiera" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Selecciona financiera</SelectItem>
                          {financingEntities
                            .filter((entity) => entity.id !== financingInstitutionId && !extraLegs.some((other) => other.key !== leg.key && other.entityId === entity.id))
                            .map((entity) => (
                              <SelectItem key={entity.id} value={entity.id}>{entity.name}</SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`${base}-principal`}>Monto</Label>
                      <Input id={`${base}-principal`} type="number" min={0} step="0.01" value={leg.principal || ""} onChange={(e) => setExtraLegs((legs) => legs.map((item) => item.key === leg.key ? { ...item, principal: Number(e.target.value) || 0 } : item))} />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`${base}-term`}>Plazo (meses)</Label>
                      <Input id={`${base}-term`} type="number" min={0} value={leg.term || ""} onChange={(e) => setExtraLegs((legs) => legs.map((item) => item.key === leg.key ? { ...item, term: Number(e.target.value) || 0 } : item))} />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`${base}-rate`}>Tasa anual (%)</Label>
                      <Input id={`${base}-rate`} type="number" min={0} step="0.01" value={leg.rate || ""} onChange={(e) => setExtraLegs((legs) => legs.map((item) => item.key === leg.key ? { ...item, rate: Number(e.target.value) || 0 } : item))} />
                    </div>
                    <div className="flex justify-end md:col-span-5">
                      <Button type="button" variant="ghost" size="sm" aria-label={`Quitar financiera ${index + 2}`} onClick={() => setExtraLegs((legs) => legs.filter((item) => item.key !== leg.key))}>Quitar</Button>
                    </div>
                  </div>
                );
              })}
              {extraLegsOverflow ? (
                <p className="text-sm font-medium text-destructive">Las otras financieras suman más que el monto a financiar por entidades externas.</p>
              ) : null}
              {legsIssues.length > 0 ? (
                <ul role="alert" className="list-disc space-y-1 pl-5 text-sm font-medium text-destructive">
                  {legsIssues.map((issue) => <li key={issue}>{issue}</li>)}
                </ul>
              ) : null}
            </div>

            <div className="grid gap-2 md:col-span-2 border-t pt-4">
              <h3 className="text-sm font-semibold">Financiamiento directo del dealer (opcional)</h3>
              <p className="text-xs text-muted-foreground">
                Crédito propio del dealer. No se agrega a la factura: genera una cuenta por cobrar separada del cliente. Alfa Global y otras financieras no van aquí: son financieras externas.
              </p>
            </div>
            <div className="grid gap-2">
               <HelpLabel htmlFor="dealer_financed_amount" help="Monto que financia directamente el dealer, además de lo que financian las financieras.">Monto dealer</HelpLabel>
              <Input
                id="dealer_financed_amount"
                name="dealer_financed_amount"
                type="number"
                min={0}
                step="0.01"
                value={dealerFinanced || ""}
                onChange={(e) => setDealerFinanced(Number(e.target.value) || 0)}
              />
            </div>
            <div className="grid gap-2">
               <HelpLabel htmlFor="dealer_term_months" help="Meses pactados para pagar la porción del dealer.">Plazo dealer (meses)</HelpLabel>
              <Input
                id="dealer_term_months"
                name="dealer_term_months"
                type="number"
                min={0}
                value={dealerTerm || ""}
                onChange={(e) => setDealerTerm(Number(e.target.value) || 0)}
                required={dealerFinanced > 0}
              />
            </div>
            <div className="grid gap-2">
               <HelpLabel htmlFor="dealer_interest_rate" help="Tasa anual para la porción del dealer; usa 0 si no cobra interés.">Tasa anual dealer (%)</HelpLabel>
              <Input
                id="dealer_interest_rate"
                name="dealer_interest_rate"
                type="number"
                min={0}
                step="0.01"
                value={dealerRate || ""}
                onChange={(e) => setDealerRate(Number(e.target.value) || 0)}
              />
              {split.dealerAmount > 0 && dealerTerm > 0 ? (
                <p className="text-xs text-muted-foreground">Cuota estimada dealer: {fmtMoney(dealerPortion.payment, cur)}</p>
              ) : null}
            </div>
            <div className="grid gap-3 md:col-span-2 border-t pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">Gastos de cierre (opcional)</h3>
                  <p className="text-xs text-muted-foreground">
                    Cada línea pertenece a una de las financieras de la venta. El monto, quién cobra y el ITBIS se capturan por operación; el sistema no aplica tarifas por defecto.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={chargeLegOptions.length === 0 || charges.length >= 12}
                  onClick={() => {
                    setCharges((rows) => [...rows, {
                      key: nextChargeKey, legRef: chargeLegOptions[0]?.ref ?? "", concept: "Gastos de cierre", beneficiary: "financier", beneficiaryName: "",
                      basis: "fixed", value: 0, mode: "paid", interest: false, tax: "none", taxRate: 18, includesTax: false, support: "", waiverReason: "", borneBy: "dealer"
                    }]);
                    setNextChargeKey((key) => key + 1);
                  }}
                >
                  Agregar gasto de cierre
                </Button>
              </div>
              {chargeLegOptions.length === 0 ? (
                <p className="text-xs text-muted-foreground">Elige una financiera del catálogo (o el crédito del dealer) para poder agregar gastos de cierre.</p>
              ) : null}
              <input type="hidden" name="closing_charges" value={closingChargesPayload} />
              {charges.map((row, rowIndex) => {
                const base = `charge-${row.key}`;
                const leg = chargeLegOptions.find((option) => option.ref === row.legRef);
                const preview = leg
                  ? computeClosingCharge(
                      {
                        leg_ref: row.legRef, concept: row.concept.trim(), beneficiary_kind: row.beneficiary, beneficiary_name: row.beneficiaryName.trim() || null,
                        basis: row.basis, value: row.value, mode: row.mode, interest_on_charge: row.interest, tax_treatment: row.tax, tax_rate: row.taxRate,
                        amount_includes_tax: row.includesTax, support_ref: row.support.trim() || null, waiver_reason: row.waiverReason.trim() || null,
                        waiver_cost_borne_by: row.mode === "waived" ? row.borneBy : null
                      },
                      { legPrincipal: leg.principal, legTermMonths: leg.term, salePrice: totalVenta }
                    )
                  : { error: "Elige la financiera a la que pertenece este gasto." };
                return (
                  <div key={row.key} role="group" aria-label={`Gasto de cierre ${rowIndex + 1}`} className="grid gap-3 rounded-lg border bg-muted/20 p-3 md:grid-cols-4">
                    <div className="flex flex-wrap items-start justify-between gap-2 md:col-span-4">
                      <p role="status" className={`text-sm font-medium ${preview.error ? "text-destructive" : "text-foreground"}`}>
                        {preview.error
                          ? preview.error
                          : `Total ${fmtMoneyDecimal(preview.charge?.total_amount ?? 0, cur)}${preview.charge && preview.charge.tax_amount > 0 ? ` (ITBIS ${fmtMoneyDecimal(preview.charge.tax_amount, cur)})` : ""} · ${row.mode === "waived" ? "se condona" : row.mode === "financed" ? "se suma al capital de la financiera" : "se cobra al cierre"}`}
                      </p>
                      <Button type="button" variant="ghost" size="sm" aria-label={`Quitar gasto de cierre ${rowIndex + 1}`} onClick={() => setCharges((rows) => rows.filter((item) => item.key !== row.key))}>Quitar</Button>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`${base}-leg`}>Financiera</Label>
                      <Select value={leg ? row.legRef : "none"} onValueChange={(value) => updateCharge(row.key, { legRef: value === "none" ? "" : value })}>
                        <SelectTrigger id={`${base}-leg`}><SelectValue placeholder="Selecciona financiera" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Selecciona financiera</SelectItem>
                          {chargeLegOptions.map((option) => <SelectItem key={option.ref} value={option.ref}>{option.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2 md:col-span-2">
                      <Label htmlFor={`${base}-concept`}>Concepto</Label>
                      <Input id={`${base}-concept`} value={row.concept} maxLength={80} onChange={(e) => updateCharge(row.key, { concept: e.target.value })} />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`${base}-beneficiary`}>Quién cobra</Label>
                      <Select value={row.beneficiary} onValueChange={(value) => updateCharge(row.key, { beneficiary: value as ChargeBeneficiary })}>
                        <SelectTrigger id={`${base}-beneficiary`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {(Object.keys(BENEFICIARY_LABELS) as ChargeBeneficiary[]).map((kind) => <SelectItem key={kind} value={kind}>{BENEFICIARY_LABELS[kind]}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    {row.beneficiary === "third_party" ? (
                      <div className="grid gap-2 md:col-span-2">
                        <Label htmlFor={`${base}-beneficiary-name`}>Nombre del tercero</Label>
                        <Input id={`${base}-beneficiary-name`} value={row.beneficiaryName} maxLength={80} onChange={(e) => updateCharge(row.key, { beneficiaryName: e.target.value })} />
                      </div>
                    ) : null}
                    <div className="grid gap-2">
                      <Label htmlFor={`${base}-basis`}>Cómo se calcula</Label>
                      <Select value={row.basis} onValueChange={(value) => updateCharge(row.key, { basis: value as ChargeBasis })}>
                        <SelectTrigger id={`${base}-basis`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="fixed">Monto fijo o manual</SelectItem>
                          <SelectItem value="percent_leg">% del monto de la financiera</SelectItem>
                          <SelectItem value="percent_price">% del total de la venta</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`${base}-value`}>{row.basis === "fixed" ? "Monto" : "Porcentaje (%)"}</Label>
                      <Input id={`${base}-value`} type="number" min={0} step="0.01" value={row.value || ""} onChange={(e) => updateCharge(row.key, { value: Number(e.target.value) || 0 })} />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`${base}-mode`}>Cobro</Label>
                      <Select value={row.mode} onValueChange={(value) => updateCharge(row.key, { mode: value as ChargeMode })}>
                        <SelectTrigger id={`${base}-mode`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="paid">Pagado al cierre</SelectItem>
                          <SelectItem value="financed">Financiado</SelectItem>
                          <SelectItem value="waived">Exonerado (condonado)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor={`${base}-tax`}>ITBIS</Label>
                      <Select value={row.tax} onValueChange={(value) => updateCharge(row.key, { tax: value as ChargeTaxTreatment })}>
                        <SelectTrigger id={`${base}-tax`}><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sin ITBIS</SelectItem>
                          <SelectItem value="taxable">Gravado</SelectItem>
                          <SelectItem value="exempt">Exento</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {row.tax === "taxable" ? (
                      <>
                        <div className="grid gap-2">
                          <Label htmlFor={`${base}-tax-rate`}>Tasa ITBIS (%)</Label>
                          <Input id={`${base}-tax-rate`} type="number" min={0} step="0.01" value={row.taxRate || ""} onChange={(e) => updateCharge(row.key, { taxRate: Number(e.target.value) || 0 })} />
                        </div>
                        <div className="flex items-center gap-2 md:col-span-2 md:self-end md:pb-2">
                          <Checkbox id={`${base}-incl`} checked={row.includesTax} onCheckedChange={(checked) => updateCharge(row.key, { includesTax: Boolean(checked) })} />
                          <Label htmlFor={`${base}-incl`} className="cursor-pointer text-xs">El monto ya incluye ITBIS</Label>
                        </div>
                      </>
                    ) : null}
                    {row.mode === "financed" ? (
                      <div className="flex items-center gap-2 md:col-span-4">
                        <Checkbox id={`${base}-int`} checked={row.interest} onCheckedChange={(checked) => updateCharge(row.key, { interest: Boolean(checked) })} />
                        <Label htmlFor={`${base}-int`} className="cursor-pointer text-xs">Este gasto financiado genera interés (a la tasa de esa financiera)</Label>
                      </div>
                    ) : null}
                    {row.mode === "waived" ? (
                      <>
                        <div className="grid gap-2 md:col-span-2">
                          <Label htmlFor={`${base}-waiver-reason`}>Motivo de la condonación</Label>
                          <Input id={`${base}-waiver-reason`} value={row.waiverReason} maxLength={300} onChange={(e) => updateCharge(row.key, { waiverReason: e.target.value })} />
                        </div>
                        <div className="grid gap-2">
                          <Label htmlFor={`${base}-borne-by`}>Quién asume el costo</Label>
                          <Select value={row.borneBy} onValueChange={(value) => updateCharge(row.key, { borneBy: value as ChargeBeneficiary })}>
                            <SelectTrigger id={`${base}-borne-by`}><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {(Object.keys(BENEFICIARY_LABELS) as ChargeBeneficiary[]).map((kind) => <SelectItem key={kind} value={kind}>{BENEFICIARY_LABELS[kind]}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </div>
                      </>
                    ) : null}
                    <div className="grid gap-2 md:col-span-4">
                      <Label htmlFor={`${base}-support`}>Referencia del respaldo (contrato, recibo o factura)</Label>
                      <Input id={`${base}-support`} value={row.support} maxLength={120} onChange={(e) => updateCharge(row.key, { support: e.target.value })} />
                    </div>
                  </div>
                );
              })}
              {charges.some((row) => {
                const leg = chargeLegOptions.find((option) => option.ref === row.legRef);
                return !leg;
              }) ? <p className="text-sm font-medium text-destructive">Hay gastos de cierre sin financiera asignada; revisa las financieras elegidas.</p> : null}
            </div>

            <div className="grid gap-2">
               <HelpLabel htmlFor="due_date" help="Fecha límite para el pago asociado a la orden financiada.">Fecha límite de pago *</HelpLabel>
              <Input id="due_date" name="due_date" type="date" required={isFinanced} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
          </>
        ) : (
          <>
            <input type="hidden" name="dealer_financed_amount" value="0" />
            <input type="hidden" name="dealer_term_months" value="0" />
            <input type="hidden" name="dealer_interest_rate" value="0" />
            <input type="hidden" name="term_months" value="0" />
            <input type="hidden" name="interest_rate" value="0" />
          </>
        )}
        {split.error ? <p className="text-sm font-medium text-destructive md:col-span-2">{split.error}</p> : null}

        <div className="grid gap-2">
           <HelpLabel help="Vendedor responsable de la operación. Se utiliza para trazabilidad y comisiones.">Vendedor</HelpLabel>
          <Select name="salesperson_id">
            <SelectTrigger><SelectValue placeholder="Sin asignar" /></SelectTrigger>
            <SelectContent>
              {salespeople.length ? salespeople.map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.full_name}</SelectItem>
              )) : <SelectEmpty>No hay vendedores disponibles.</SelectEmpty>}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
           <HelpLabel help="Medio usado para recibir el pago: financiamiento, transferencia, efectivo, tarjeta o cheque.">Forma de pago</HelpLabel>
          <Select name="payment_method" value={paymentMethod} onValueChange={setPaymentMethod}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="financiamiento">Financiamiento</SelectItem>
              <SelectItem value="transferencia">Transferencia</SelectItem>
              <SelectItem value="efectivo">Efectivo</SelectItem>
              <SelectItem value="tarjeta">Tarjeta</SelectItem>
              <SelectItem value="cheque">Cheque</SelectItem>
              {split.tradeInAmount > 0 ? <SelectItem value="permuta">Permuta (100%)</SelectItem> : null}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
           <HelpLabel help="Banco del cliente desde donde sale el dinero (o hacia donde llega). Se configura en Catálogos de venta.">Banco origen/destino</HelpLabel>
          <Select value={originBankId} onValueChange={setOriginBankId}>
            <SelectTrigger><SelectValue placeholder="Selecciona banco" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Ninguno</SelectItem>
              {banks.map((bank) => (
                <SelectItem key={bank.id} value={bank.id}>{bank.name}</SelectItem>
              ))}
              <SelectItem value="custom">Otro (escribir)</SelectItem>
            </SelectContent>
          </Select>
          {originBankId === "custom" ? (
            <Input value={customBank} onChange={(e) => setCustomBank(e.target.value)} placeholder="Nombre del banco" maxLength={80} />
          ) : null}
        </div>

        <div className="grid gap-2 md:col-span-2">
           <HelpLabel htmlFor="notes" help="Notas comerciales que deben quedar asociadas a la orden y pueden aparecer en la factura.">Notas comerciales</HelpLabel>
          <Textarea id="notes" name="notes" rows={2} placeholder="Notas que aparecerán en la factura" />
        </div>
      </div>

      {/* Resumen Fiscal y Facturación NCF */}
      {!policyPreviewBlocked ? <div className="rounded-lg border bg-card/60 p-4 text-sm shadow-sm space-y-3">
        <h4 className="font-semibold">Resumen de Facturación e Impuestos DGII</h4>
        <p className="text-xs text-muted-foreground">
          {feeModeLabel === "Incluido"
            ? "Los conceptos aplicables quedan incluidos en el precio pactado y requieren soporte activo de compra."
            : "Los cargos adicionales siguen bloqueados y los cargos informativos no aumentan el total cobrable."}
        </p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <div className="flex items-center justify-between gap-2 border-b pb-1 sm:border-0 sm:pb-0">
            <span className="text-muted-foreground">Primera Placa</span>
            <span className="flex items-center gap-2">
              <b>{fmtMoneyDecimal(taxes.placa, cur)}</b>
              {taxes.placa > 0 ? <span className="text-xs text-muted-foreground">{feeModeLabel}</span> : null}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 border-b pb-1 sm:border-0 sm:pb-0">
            <span className="text-muted-foreground">Marbete</span>
            <span className="flex items-center gap-2">
              <b>{fmtMoneyDecimal(taxes.marbete, cur)}</b>
              {taxes.marbete > 0 ? <span className="text-xs text-muted-foreground">{feeModeLabel}</span> : null}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 border-b pb-1 sm:border-0 sm:pb-0">
            <span className="text-muted-foreground">Emisiones CO2</span>
            <span className="flex items-center gap-2">
              <b>{fmtMoneyDecimal(taxes.co2, cur)}</b>
              {taxes.co2 > 0 ? <span className="text-xs text-muted-foreground">{feeModeLabel}</span> : null}
            </span>
          </div>
          <p className="flex justify-between border-b pb-1 sm:border-0 sm:pb-0">
            <span className="text-muted-foreground">Vehículo (con ITBIS)</span>
            <span className="text-right">
              <b className="text-emerald-600 dark:text-emerald-400 block">{fmtMoneyDecimal(precioVentaLimpio, cur)}</b>
              <span className="text-[10px] text-muted-foreground block font-normal">Base {fmtMoney(baseImponible, cur)} + ITBIS {fmtMoney(itbisVehiculo, cur)}</span>
            </span>
          </p>
        </div>

        <div className="border-t pt-2 flex flex-wrap items-center justify-between font-medium">
          <span className="text-muted-foreground">Total de la venta:</span>
          <span className="text-base font-bold text-primary">
            {fmtMoney(totalVenta, cur)}
          </span>
        </div>
        {nonAdditionalTaxes > 0 && feeModeLabel !== "Incluido" ? (
          <p className="text-xs text-muted-foreground">Los cargos marcados como informativos no suman al total cobrable.</p>
        ) : null}
        {isFinanced || split.tradeInAmount > 0 ? (
          <p className="text-xs text-muted-foreground">
            Reparto: {fmtMoney(downPayment, cur)} cobro inicial
            {split.tradeInAmount > 0 ? ` · ${fmtMoney(split.tradeInAmount, cur)} permuta` : ""}
            {isFinanced ? ` · ${fmtMoney(primaryAmount, cur)} financiera principal` : ""}
            {isFinanced && extraLegsTotal > 0 ? ` · ${fmtMoney(extraLegsTotal, cur)} otras financieras` : ""}
            {isFinanced && split.dealerAmount > 0 ? ` · ${fmtMoney(split.dealerAmount, cur)} dealer` : ""}
          </p>
        ) : null}

        {cur === "USD" && typeof tasaCambio === "number" && tasaCambio > 0 ? (
          <div className="rounded-md bg-muted/60 border px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-1">
            <span className="text-muted-foreground">
              Equivalente fiscal oficial DGII ({exchangeRateKindLabel(tasaFuente)}: RD$ {tasaCambio.toFixed(4)}):
            </span>
            <b className="text-foreground font-semibold">
              RD$ {fmtMoney(totalVenta * tasaCambio, "DOP")}
            </b>
          </div>
        ) : null}
      </div> : null}

      {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
      <Button type="submit" disabled={pending || Boolean(split.error) || extraLegsOverflow || chargesInvalid || legsIssues.length > 0 || Boolean(leadHandoffError) || policyPreviewBlocked || Boolean(hasTradeIn && tradeInAgreedValue > 0 && tradeInConversion && !tradeInConversion.ok)}>{pending ? "Creando…" : "Crear orden (borrador)"}</Button>
    </form>
    {/* Fuera del formulario de la venta: un envío dentro de él subiría hasta ese formulario y crearía la orden. */}
    <NewFinancingInstitutionDialog
      open={institutionQuick.open}
      onOpenChange={institutionQuick.setOpen}
      // La financiera recién agregada (o reactivada) entra al selector y queda elegida donde se pidió: como principal
      // o en el tramo adicional desde el que se abrió el diálogo.
      onCreated={(institution) => {
        institutionQuick.add(institution);
        if (institutionTarget === "primary") setFinancingInstitutionId(institution.id);
        else setExtraLegs((legs) => legs.map((item) => item.key === institutionTarget ? { ...item, entityId: institution.id } : item));
      }}
    />
    </>
  );
}
