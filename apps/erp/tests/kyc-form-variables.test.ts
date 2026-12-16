import { describe, expect, it } from "vitest";
import {
  KYC_FORM_VARIABLE_KEYS,
  KYC_FORM_VARIABLE_LABELS,
  buildKycFormVariables,
  kycCountryName,
  type KycFormInput,
  type KycFormPerson,
  type KycFormProfile
} from "@/lib/kyc-form-variables";
import { TEMPLATE_VARIABLE_CATALOG } from "@/lib/document-template-studio-shared";

const BLANK_PROFILE: KycFormProfile = {
  idDocType: null,
  residenceCountry: null,
  occupation: null,
  mainActivity: null,
  companyType: null,
  registryNumber: null,
  registryJurisdiction: null,
  purpose: null,
  originOfFunds: null,
  bankReference: null,
  commercialReferences: null,
  isPep: false,
  pepPosition: null
};

function person(overrides: Partial<KycFormPerson>): KycFormPerson {
  return {
    role: "beneficial_owner",
    fullName: "Persona Demo",
    idType: "cedula",
    idNumber: "001-0000000-1",
    nationality: "Dominicana",
    position: null,
    ownershipPct: null,
    isPep: false,
    ...overrides
  };
}

function individual(overrides: Partial<KycFormInput> = {}): KycFormInput {
  return {
    customerName: "Pedro Antonio Jiménez",
    isCompany: false,
    hasCedula: true,
    nationality: "Dominicana",
    address: "Calle 1 #2, Santo Domingo",
    phone: "809-555-0100",
    email: "pedro@demo.test",
    profile: { ...BLANK_PROFILE, residenceCountry: "DO", occupation: "Ingeniero", purpose: "Uso personal", originOfFunds: "Salario" },
    persons: [],
    ...overrides
  };
}

const BLANK_LINE = /^_+$/;

describe("variables del formulario Conozca su Cliente", () => {
  it("nunca devuelve un valor vacío, con o sin ficha", () => {
    for (const input of [null, undefined, individual(), individual({ profile: null }), individual({ isCompany: true })]) {
      const vars = buildKycFormVariables(input);
      expect(Object.keys(vars).sort()).toEqual([...KYC_FORM_VARIABLE_KEYS].sort());
      for (const [key, value] of Object.entries(vars)) expect(value.trim(), key).not.toBe("");
    }
  });

  it("sin ficha deja todo en blanco y sin casillas marcadas", () => {
    const vars = buildKycFormVariables(null);
    expect(vars.kyc_type_individual).toBe("[  ]");
    expect(vars.kyc_type_company).toBe("[  ]");
    expect(vars.kyc_ind_address).toMatch(BLANK_LINE);
    expect(vars.kyc_purpose).toMatch(BLANK_LINE);
    expect(Object.values(vars).some((value) => value.includes("[X]"))).toBe(false);
  });

  it("llena la persona física con lo que ya se conoce y deja en blanco la sección de empresa", () => {
    const vars = buildKycFormVariables(individual());
    expect(vars).toMatchObject({
      kyc_type_individual: "[X]",
      kyc_type_company: "[  ]",
      kyc_id_cedula: "[X]",
      kyc_id_passport: "[  ]",
      kyc_ind_nationality: "Dominicana",
      kyc_ind_residence: "República Dominicana",
      kyc_ind_address: "Calle 1 #2, Santo Domingo",
      kyc_ind_phone: "809-555-0100",
      kyc_ind_email: "pedro@demo.test",
      kyc_ind_occupation: "Ingeniero",
      kyc_purpose: "Uso personal",
      kyc_origin_of_funds: "Salario"
    });
    expect(vars.kyc_co_address).toMatch(BLANK_LINE);
    expect(vars.kyc_co_type).toMatch(BLANK_LINE);
    expect(vars.kyc_bank_reference).toMatch(BLANK_LINE);
  });

  it("marca pasaporte cuando la ficha lo registra y no hay cédula", () => {
    const vars = buildKycFormVariables(individual({ hasCedula: false, profile: { ...BLANK_PROFILE, idDocType: "passport" } }));
    expect(vars.kyc_id_cedula).toBe("[  ]");
    expect(vars.kyc_id_passport).toBe("[X]");
  });

  it("llena la persona jurídica y deja en blanco la sección de persona física", () => {
    const vars = buildKycFormVariables(
      individual({
        isCompany: true,
        hasCedula: false,
        profile: { ...BLANK_PROFILE, companyType: "SRL", registryNumber: "12345SD", registryJurisdiction: "Cámara de Santo Domingo", mainActivity: "Venta de vehículos" }
      })
    );
    expect(vars).toMatchObject({
      kyc_type_individual: "[  ]",
      kyc_type_company: "[X]",
      kyc_co_type: "SRL",
      kyc_co_registry_number: "12345SD",
      kyc_co_registry_jurisdiction: "Cámara de Santo Domingo",
      kyc_co_activity: "Venta de vehículos",
      kyc_co_address: "Calle 1 #2, Santo Domingo",
      kyc_co_phone: "809-555-0100",
      kyc_co_email: "pedro@demo.test"
    });
    expect(vars.kyc_ind_address).toMatch(BLANK_LINE);
    expect(vars.kyc_id_cedula).toBe("[  ]");
  });

  it("imprime el representante y los beneficiarios finales con su documento y participación", () => {
    const vars = buildKycFormVariables(
      individual({
        isCompany: true,
        persons: [
          person({ role: "representative", fullName: "Ana Representante", position: "Gerente", idNumber: "001-1111111-1" }),
          person({ fullName: "Luis Dueño", ownershipPct: 60, idNumber: "001-2222222-2" }),
          person({ fullName: "Marta Socia", ownershipPct: 12.5, idType: "passport", idNumber: "P123", nationality: "Española", isPep: true })
        ]
      })
    );
    expect(vars).toMatchObject({
      kyc_rep_name: "Ana Representante",
      kyc_rep_document: "Cédula 001-1111111-1",
      kyc_rep_position: "Gerente",
      kyc_bo1_name: "Luis Dueño",
      kyc_bo1_document: "Cédula 001-2222222-2",
      kyc_bo1_pct: "60",
      kyc_bo1_pep_yes: "[  ]",
      kyc_bo2_name: "Marta Socia",
      kyc_bo2_document: "Pasaporte P123",
      kyc_bo2_nationality: "Española",
      kyc_bo2_pct: "12.5",
      kyc_bo2_pep_yes: "[X]"
    });
    expect(vars.kyc_bo3_name).toMatch(BLANK_LINE);
    expect(vars.kyc_bo3_pct).toMatch(BLANK_LINE);
    expect(vars.kyc_bo_more).toBe("[  ] Hay más beneficiarios; se anexan en hoja aparte");
  });

  it("avisa cuando hay más beneficiarios de los que caben en el formulario", () => {
    const owners = [1, 2, 3, 4, 5].map((n) => person({ fullName: `Dueño ${n}` }));
    const vars = buildKycFormVariables(individual({ persons: owners }));
    expect(vars.kyc_bo3_name).toBe("Dueño 3");
    expect(vars.kyc_bo_more).toBe("[X] Hay 2 beneficiarios más; se anexan en hoja aparte");
    expect(buildKycFormVariables(individual({ persons: [...owners.slice(0, 3), person({ fullName: "Dueño 4" })] })).kyc_bo_more).toContain("1 beneficiario más");
  });

  it("solo marca «Sí» en PEP: nunca marca «No» por su cuenta", () => {
    const none = buildKycFormVariables(individual());
    expect(none.kyc_pep_yes).toBe("[  ]");
    expect(none.kyc_pep_name).toMatch(BLANK_LINE);

    const customer = buildKycFormVariables(individual({ profile: { ...BLANK_PROFILE, isPep: true, pepPosition: "Diputado" } }));
    expect(customer).toMatchObject({
      kyc_pep_yes: "[X]",
      kyc_pep_name: "Pedro Antonio Jiménez",
      kyc_pep_position: "Diputado",
      kyc_pep_relation: "El mismo cliente"
    });
  });

  it("con varias personas expuestas no asigna un cargo a ninguna", () => {
    const vars = buildKycFormVariables(
      individual({
        profile: { ...BLANK_PROFILE, isPep: true, pepPosition: "Diputado" },
        persons: [person({ fullName: "Luis Dueño", isPep: true }), person({ role: "representative", fullName: "Ana Rep", isPep: true })]
      })
    );
    expect(vars.kyc_pep_yes).toBe("[X]");
    expect(vars.kyc_pep_name).toBe("Pedro Antonio Jiménez; Luis Dueño; Ana Rep");
    expect(vars.kyc_pep_relation).toBe("El mismo cliente; Beneficiario final; Representante");
    expect(vars.kyc_pep_position).toMatch(BLANK_LINE);
  });

  it("una persona expuesta que no es el cliente también marca «Sí» sin cargo", () => {
    const vars = buildKycFormVariables(individual({ persons: [person({ fullName: "Luis Dueño", isPep: true })] }));
    expect(vars.kyc_pep_yes).toBe("[X]");
    expect(vars.kyc_pep_name).toBe("Luis Dueño");
    expect(vars.kyc_pep_position).toMatch(BLANK_LINE);
  });

  it("no imprime el resultado de la evaluación interna", () => {
    const keys = KYC_FORM_VARIABLE_KEYS.join(" ");
    expect(keys).not.toMatch(/risk|sanction|approval|level|diligence/i);
  });

  it("convierte los saltos de línea de los textos libres en espacios", () => {
    const vars = buildKycFormVariables(individual({ profile: { ...BLANK_PROFILE, commercialReferences: "Banco A\n  Banco B\r\nTienda C" } }));
    expect(vars.kyc_references).toBe("Banco A Banco B Tienda C");
  });

  it("un número de documento que no se pudo descifrar queda en blanco", () => {
    const vars = buildKycFormVariables(individual({ persons: [person({ idNumber: null })] }));
    expect(vars.kyc_bo1_document).toMatch(BLANK_LINE);
  });

  it("nombra los países por su código de dos letras y deja pasar lo que no reconoce", () => {
    expect(kycCountryName("us")).toBe("Estados Unidos");
    expect(kycCountryName("ES")).toBe("España");
    expect(kycCountryName("Panamá")).toBe("Panamá");
    expect(kycCountryName(null)).toBe("");
  });

  it("todas las variables tienen nombre y están en el catálogo del editor", () => {
    const catalogKeys = new Set(TEMPLATE_VARIABLE_CATALOG.filter((item) => item.category === "ficha_kyc").map((item) => item.key));
    for (const key of KYC_FORM_VARIABLE_KEYS) {
      expect(KYC_FORM_VARIABLE_LABELS[key], `${key} sin nombre`).toBeTruthy();
      expect(catalogKeys.has(key), `${key} fuera del catálogo`).toBe(true);
    }
    expect(Object.keys(KYC_FORM_VARIABLE_LABELS).sort()).toEqual([...KYC_FORM_VARIABLE_KEYS].sort());
  });
});
