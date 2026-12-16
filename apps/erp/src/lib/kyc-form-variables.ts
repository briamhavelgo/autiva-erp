import { ID_DOC_TYPE_LABELS, RELATED_ROLE_LABELS } from "./kyc";

/**
 * Datos de la ficha «Conozca su Cliente» que ya tiene el sistema, listos para llenar el formulario imprimible.
 * Todo es opcional: lo que el cliente no tiene registrado queda como línea en blanco para llenarlo a mano.
 */
export interface KycFormPerson {
  role: "representative" | "beneficial_owner";
  fullName: string;
  idType: string;
  /** Número ya descifrado, o null si no se registró. */
  idNumber: string | null;
  nationality: string | null;
  position: string | null;
  ownershipPct: number | null;
  isPep: boolean;
}

export interface KycFormProfile {
  idDocType: string | null;
  residenceCountry: string | null;
  occupation: string | null;
  mainActivity: string | null;
  companyType: string | null;
  registryNumber: string | null;
  registryJurisdiction: string | null;
  purpose: string | null;
  originOfFunds: string | null;
  bankReference: string | null;
  commercialReferences: string | null;
  isPep: boolean;
  pepPosition: string | null;
}

export interface KycFormInput {
  customerName: string;
  isCompany: boolean;
  hasCedula: boolean;
  nationality: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  profile: KycFormProfile | null;
  /** Solo las personas vigentes: las retiradas de la ficha no se imprimen. */
  persons: readonly KycFormPerson[];
}

const BLANK = {
  short: "____________________",
  medium: "______________________________",
  long: "______________________________________________",
  percent: "________"
} as const;

/** Beneficiarios finales que caben en el formulario; el resto se anexa en hoja aparte. */
export const KYC_FORM_BENEFICIAL_OWNER_SLOTS = 3;

function clean(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function filled(value: string | null | undefined, blank: string): string {
  return clean(value) || blank;
}

function box(checked: boolean): string {
  return checked ? "[X]" : "[  ]";
}

let regionNames: Intl.DisplayNames | null | undefined;

/** Nombre en español de un país a partir de su código de dos letras; si no se reconoce, el código tal cual. */
export function kycCountryName(code: string | null | undefined): string {
  const value = clean(code);
  if (!value) return "";
  if (regionNames === undefined) {
    try {
      regionNames = new Intl.DisplayNames(["es"], { type: "region" });
    } catch {
      regionNames = null;
    }
  }
  if (!regionNames || !/^[A-Za-z]{2}$/.test(value)) return value;
  try {
    return regionNames.of(value.toUpperCase()) ?? value;
  } catch {
    return value;
  }
}

function personDocument(person: KycFormPerson): string {
  const number = clean(person.idNumber);
  if (!number) return BLANK.short;
  const label = (ID_DOC_TYPE_LABELS as Record<string, string | undefined>)[person.idType];
  return label ? `${label} ${number}` : number;
}

function formatPercent(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return BLANK.percent;
  return value.toLocaleString("es-DO", { maximumFractionDigits: 2 });
}

/**
 * Variables del formulario imprimible «Conozca su Cliente». Nunca devuelven un valor vacío (una variable vacía
 * bloquearía la emisión del PDF): sin dato, queda una línea para escribir o una casilla sin marcar.
 *
 * Reglas de prudencia: no se marca «No» en las preguntas de PEP, porque el sistema guarda «no» también cuando
 * nadie lo contestó; esa casilla la marca el cliente. La sección de uso interno (riesgo, listas, aprobación) tampoco
 * se llena: no debe pasar por las manos del cliente con el resultado de la evaluación.
 */
export function buildKycFormVariables(input: KycFormInput | null | undefined): Record<string, string> {
  const person = input ?? null;
  const isCompany = person?.isCompany ?? false;
  const isIndividual = person !== null && !isCompany;
  const profile = person?.profile ?? null;
  const persons = person?.persons ?? [];

  const representative = persons.find((item) => item.role === "representative") ?? null;
  const owners = persons.filter((item) => item.role === "beneficial_owner");
  const pepPersons = persons.filter((item) => item.isPep);
  const customerIsPep = Boolean(profile?.isPep);

  const vars: Record<string, string> = {
    kyc_type_individual: box(isIndividual),
    kyc_type_company: box(person !== null && isCompany),

    kyc_id_cedula: box(isIndividual && person.hasCedula),
    kyc_id_passport: box(isIndividual && profile?.idDocType === "passport"),
    kyc_ind_nationality: filled(isIndividual ? person.nationality : null, BLANK.short),
    kyc_ind_residence: filled(isIndividual ? kycCountryName(profile?.residenceCountry) : null, BLANK.short),
    kyc_ind_address: filled(isIndividual ? person.address : null, BLANK.long),
    kyc_ind_phone: filled(isIndividual ? person.phone : null, BLANK.medium),
    kyc_ind_email: filled(isIndividual ? person.email : null, BLANK.medium),
    kyc_ind_occupation: filled(isIndividual ? profile?.occupation : null, BLANK.medium),

    kyc_co_type: filled(isCompany ? profile?.companyType : null, BLANK.medium),
    kyc_co_registry_number: filled(isCompany ? profile?.registryNumber : null, BLANK.short),
    kyc_co_registry_jurisdiction: filled(isCompany ? profile?.registryJurisdiction : null, BLANK.short),
    kyc_co_activity: filled(isCompany ? profile?.mainActivity : null, BLANK.long),
    kyc_co_address: filled(isCompany ? person?.address : null, BLANK.long),
    kyc_co_phone: filled(isCompany ? person?.phone : null, BLANK.medium),
    kyc_co_email: filled(isCompany ? person?.email : null, BLANK.medium),

    kyc_rep_name: filled(representative?.fullName, BLANK.long),
    kyc_rep_document: representative ? personDocument(representative) : BLANK.short,
    kyc_rep_nationality: filled(representative?.nationality, BLANK.short),
    kyc_rep_position: filled(representative?.position, BLANK.short),

    kyc_purpose: filled(profile?.purpose, BLANK.long),
    kyc_origin_of_funds: filled(profile?.originOfFunds, BLANK.long),
    kyc_bank_reference: filled(profile?.bankReference, BLANK.medium),
    kyc_references: filled(profile?.commercialReferences, BLANK.long)
  };

  for (let slot = 0; slot < KYC_FORM_BENEFICIAL_OWNER_SLOTS; slot += 1) {
    const owner = owners[slot] ?? null;
    const prefix = `kyc_bo${slot + 1}`;
    vars[`${prefix}_name`] = filled(owner?.fullName, BLANK.long);
    vars[`${prefix}_document`] = owner ? personDocument(owner) : BLANK.short;
    vars[`${prefix}_nationality`] = filled(owner?.nationality, BLANK.short);
    vars[`${prefix}_pct`] = formatPercent(owner?.ownershipPct ?? null);
    vars[`${prefix}_pep_yes`] = box(Boolean(owner?.isPep));
  }
  const extraOwners = Math.max(0, owners.length - KYC_FORM_BENEFICIAL_OWNER_SLOTS);
  vars.kyc_bo_more = extraOwners > 0
    ? `[X] Hay ${extraOwners} beneficiario${extraOwners === 1 ? "" : "s"} más; se anexan en hoja aparte`
    : "[  ] Hay más beneficiarios; se anexan en hoja aparte";

  const pepNames: string[] = [];
  const pepRelations: string[] = [];
  if (customerIsPep) {
    pepNames.push(clean(person?.customerName) || "El cliente");
    pepRelations.push("El mismo cliente");
  }
  for (const item of pepPersons) {
    pepNames.push(clean(item.fullName));
    pepRelations.push(RELATED_ROLE_LABELS[item.role]);
  }
  vars.kyc_pep_yes = box(pepNames.length > 0);
  vars.kyc_pep_name = filled(pepNames.join("; "), BLANK.medium);
  // El cargo solo se imprime cuando hay una única persona expuesta: con varias no se sabría a quién corresponde.
  vars.kyc_pep_position = filled(pepNames.length === 1 && customerIsPep ? profile?.pepPosition : null, BLANK.medium);
  vars.kyc_pep_relation = filled(pepRelations.join("; "), BLANK.medium);

  return vars;
}

/** Claves que produce el formulario, para el catálogo del editor y las pruebas. */
export const KYC_FORM_VARIABLE_KEYS: readonly string[] = Object.keys(buildKycFormVariables(null));

/** Nombre de cada variable en el editor de plantillas. */
export const KYC_FORM_VARIABLE_LABELS: Record<string, string> = {
  kyc_type_individual: "Casilla persona física",
  kyc_type_company: "Casilla persona jurídica",
  kyc_id_cedula: "Casilla cédula",
  kyc_id_passport: "Casilla pasaporte",
  kyc_ind_nationality: "Nacionalidad (persona física)",
  kyc_ind_residence: "País de residencia (persona física)",
  kyc_ind_address: "Dirección (persona física)",
  kyc_ind_phone: "Teléfono (persona física)",
  kyc_ind_email: "Correo (persona física)",
  kyc_ind_occupation: "Profesión u ocupación",
  kyc_co_type: "Tipo de persona jurídica",
  kyc_co_registry_number: "Registro Mercantil No.",
  kyc_co_registry_jurisdiction: "Cámara de Comercio o jurisdicción",
  kyc_co_activity: "Actividad principal",
  kyc_co_address: "Dirección (persona jurídica)",
  kyc_co_phone: "Teléfono (persona jurídica)",
  kyc_co_email: "Correo (persona jurídica)",
  kyc_rep_name: "Representante: nombre",
  kyc_rep_document: "Representante: documento",
  kyc_rep_nationality: "Representante: nacionalidad",
  kyc_rep_position: "Representante: cargo o calidad",
  kyc_bo1_name: "Beneficiario 1: nombre",
  kyc_bo1_document: "Beneficiario 1: documento",
  kyc_bo1_nationality: "Beneficiario 1: nacionalidad",
  kyc_bo1_pct: "Beneficiario 1: participación",
  kyc_bo1_pep_yes: "Beneficiario 1: casilla PEP",
  kyc_bo2_name: "Beneficiario 2: nombre",
  kyc_bo2_document: "Beneficiario 2: documento",
  kyc_bo2_nationality: "Beneficiario 2: nacionalidad",
  kyc_bo2_pct: "Beneficiario 2: participación",
  kyc_bo2_pep_yes: "Beneficiario 2: casilla PEP",
  kyc_bo3_name: "Beneficiario 3: nombre",
  kyc_bo3_document: "Beneficiario 3: documento",
  kyc_bo3_nationality: "Beneficiario 3: nacionalidad",
  kyc_bo3_pct: "Beneficiario 3: participación",
  kyc_bo3_pep_yes: "Beneficiario 3: casilla PEP",
  kyc_bo_more: "Aviso de más beneficiarios",
  kyc_purpose: "Propósito de la relación comercial",
  kyc_origin_of_funds: "Origen de los fondos",
  kyc_bank_reference: "Referencia bancaria",
  kyc_references: "Referencias comerciales o personales",
  kyc_pep_yes: "Casilla PEP: sí",
  kyc_pep_name: "PEP: nombre",
  kyc_pep_position: "PEP: cargo y entidad",
  kyc_pep_relation: "PEP: relación con el cliente"
};
