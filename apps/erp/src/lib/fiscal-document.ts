export type NcfDescriptor = {
  code: string;
  title: string;
  electronic: false;
};

export const NCF_DESCRIPTORS: Record<string, NcfDescriptor> = {
  B01: { code: "B01", title: "FACTURA DE CRÉDITO FISCAL", electronic: false },
  B02: { code: "B02", title: "FACTURA DE CONSUMO", electronic: false },
  B14: { code: "B14", title: "COMPROBANTE DE REGÍMENES ESPECIALES", electronic: false },
  B15: { code: "B15", title: "COMPROBANTE GUBERNAMENTAL", electronic: false }
};

export type IssuerSnapshot = {
  name: string;
  legal_name: string;
  document_type: "rnc" | "cedula";
  document: string;
  rnc: string;
  address: string;
  phone: string;
  email: string;
};

type IssuerSource = Record<string, unknown>;

export function resolveIssuer(snapshot: unknown, dealer: IssuerSource): IssuerSnapshot {
  const saved = snapshot && typeof snapshot === "object" ? snapshot as IssuerSource : {};
  const documentType = saved.document_type === "cedula" || dealer.issuer_document_type === "cedula" ? "cedula" : "rnc";
  const document = String(saved.document ?? saved.rnc ?? dealer.issuer_document ?? dealer.rnc ?? "");
  return {
    name: String(saved.name ?? dealer.name ?? ""),
    legal_name: String(saved.legal_name ?? dealer.legal_name ?? ""),
    document_type: documentType,
    document,
    rnc: documentType === "rnc" ? document : "",
    address: String(saved.address ?? dealer.address ?? ""),
    phone: String(saved.phone ?? dealer.phone ?? ""),
    email: String(saved.email ?? dealer.email ?? "")
  };
}

export function missingIssuerFields(issuer: IssuerSource): string[] {
  return (["name", "legal_name", "issuer_document", "address", "phone", "email"] as const)
    .filter((field) => !String(issuer[field] ?? "").trim());
}

export type CustomerSnapshot = {
  full_name: string;
  document_type: "rnc" | "cedula" | null;
  document_enc: string | null;
  address: string | null;
  phone: string | null;
};

export function resolveCustomer(snapshot: unknown, customer: IssuerSource | null | undefined): CustomerSnapshot {
  const saved = snapshot && typeof snapshot === "object" ? snapshot as IssuerSource : {};
  return {
    full_name: String(saved.full_name ?? customer?.full_name ?? "Consumidor Final"),
    document_type: saved.document_type === "rnc" || saved.document_type === "cedula" ? saved.document_type : null,
    document_enc: typeof saved.document_enc === "string" ? saved.document_enc : null,
    address: saved.address == null ? (customer?.address as string | null ?? null) : String(saved.address),
    phone: saved.phone == null ? (customer?.phone as string | null ?? null) : String(saved.phone)
  };
}
