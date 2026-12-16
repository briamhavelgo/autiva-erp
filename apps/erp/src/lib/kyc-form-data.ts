import { decryptPii } from "@autiva/database";
import type { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import type { KycFormInput, KycFormPerson } from "./kyc-form-variables";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

function safeDecrypt(value: string | null): string | null {
  if (!value) return null;
  try {
    return decryptPii(value);
  } catch {
    return null;
  }
}

export interface KycFormCustomer {
  id: string;
  full_name: string;
  is_company?: boolean | null;
  cedula_enc?: string | null;
  nationality?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
}

/**
 * Reúne lo que la ficha «Conozca su Cliente» ya sabe del cliente para llenar el formulario imprimible.
 * Si no se puede leer, devuelve null y el formulario sale en blanco, como antes: nunca bloquea la emisión.
 */
export async function loadKycFormInput(admin: AdminClient, dealerId: string, customer: KycFormCustomer): Promise<KycFormInput | null> {
  try {
    const [profileResult, personsResult] = await Promise.all([
      admin
        .from("customer_kyc_profiles")
        .select(
          "id_doc_type, residence_country, occupation, main_activity, company_type, registry_number, registry_jurisdiction, purpose, origin_of_funds, bank_reference, commercial_references, is_pep, pep_position"
        )
        .eq("dealer_id", dealerId)
        .eq("customer_id", customer.id)
        .maybeSingle(),
      admin
        .from("customer_related_persons")
        .select("role, full_name, id_type, id_enc, nationality, position, ownership_pct, is_pep")
        .eq("dealer_id", dealerId)
        .eq("customer_id", customer.id)
        .is("removed_at", null)
        .order("created_at")
    ]);
    if (profileResult.error || personsResult.error) return null;

    const profile = profileResult.data;
    const persons: KycFormPerson[] = [];
    for (const row of personsResult.data ?? []) {
      if (row.role !== "representative" && row.role !== "beneficial_owner") continue;
      persons.push({
        role: row.role,
        fullName: row.full_name,
        idType: row.id_type,
        idNumber: safeDecrypt(row.id_enc),
        nationality: row.nationality,
        position: row.position,
        ownershipPct: row.ownership_pct === null ? null : Number(row.ownership_pct),
        isPep: row.is_pep
      });
    }

    return {
      customerName: customer.full_name,
      isCompany: Boolean(customer.is_company),
      hasCedula: Boolean(customer.cedula_enc),
      nationality: customer.nationality ?? null,
      address: customer.address ?? null,
      phone: customer.phone ?? null,
      email: customer.email ?? null,
      profile: profile
        ? {
            idDocType: profile.id_doc_type,
            residenceCountry: profile.residence_country,
            occupation: profile.occupation,
            mainActivity: profile.main_activity,
            companyType: profile.company_type,
            registryNumber: profile.registry_number,
            registryJurisdiction: profile.registry_jurisdiction,
            purpose: profile.purpose,
            originOfFunds: profile.origin_of_funds,
            bankReference: profile.bank_reference,
            commercialReferences: profile.commercial_references,
            isPep: profile.is_pep,
            pepPosition: profile.pep_position
          }
        : null,
      persons
    };
  } catch {
    return null;
  }
}
