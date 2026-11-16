export type FeeMode = "included" | "informational" | "additional";
export type VehicleFeeConcept = "placa" | "co2" | "marbete";
export type VehicleCurrency = "DOP" | "USD";

export interface VehicleFee {
  concept: VehicleFeeConcept;
  amount: string;
  currency: VehicleCurrency;
  mode: FeeMode;
}

export interface ResolveVehicleFeesInput {
  source: string;
  currency: VehicleCurrency;
  exchangeRate: string | null;
  fees: VehicleFee[];
}

export interface ResolvedVehicleFees {
  additionalTotal: string;
  fees: VehicleFee[];
}

function amountToCents(value: string, source: string, concept: string): bigint {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) throw new Error(`Monto inválido para ${concept} (${source})`);

  const fraction = match[2] ?? "";
  let cents = BigInt(match[1]!) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2) || "0");
  if (fraction.length > 2 && fraction[2]! >= "5") cents++;
  return cents;
}

function decimalFraction(value: string, source: string): { numerator: bigint; denominator: bigint } {
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) throw new Error(`Tasa de cambio inválida (${source})`);

  const fraction = match[2] ?? "";
  const numerator = BigInt(`${match[1]}${fraction}`);
  if (numerator <= 0n) throw new Error(`Se requiere una tasa de cambio positiva (${source})`);
  return { numerator, denominator: 10n ** BigInt(fraction.length) };
}

function divideRounded(numerator: bigint, denominator: bigint): bigint {
  const whole = numerator / denominator;
  return numerator % denominator * 2n >= denominator ? whole + 1n : whole;
}

function formatCents(cents: bigint): string {
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, "0")}`;
}

function convertCents(
  cents: bigint,
  from: VehicleCurrency,
  to: VehicleCurrency,
  rate: { numerator: bigint; denominator: bigint }
): bigint {
  if (from === to) return cents;
  return from === "USD"
    ? divideRounded(cents * rate.numerator, rate.denominator)
    : divideRounded(cents * rate.denominator, rate.numerator);
}

export function resolveVehicleFees(input: ResolveVehicleFeesInput): ResolvedVehicleFees {
  const seen = new Set<VehicleFeeConcept>();
  const needsConversion = input.fees.some((fee) => fee.currency !== input.currency);
  const rate = needsConversion
    ? input.exchangeRate === null
      ? null
      : decimalFraction(input.exchangeRate, input.source)
    : null;

  if (needsConversion && !rate) {
    throw new Error(`Se requiere una tasa de cambio positiva para ${input.source}`);
  }

  let additionalCents = 0n;
  const fees = input.fees.map((fee) => {
    if (seen.has(fee.concept)) throw new Error(`Concepto duplicado: ${fee.concept}`);
    seen.add(fee.concept);

    if (fee.mode !== "included" && fee.mode !== "informational" && fee.mode !== "additional") {
      throw new Error(`Modo de cargo inválido: ${fee.mode}`);
    }

    const cents = amountToCents(fee.amount, input.source, fee.concept);
    const normalizedCents = fee.currency === input.currency
      ? cents
      : convertCents(cents, fee.currency, input.currency, rate!);

    if (fee.mode === "additional") additionalCents += normalizedCents;
    return { ...fee, amount: formatCents(normalizedCents), currency: input.currency };
  });

  return { additionalTotal: formatCents(additionalCents), fees };
}
