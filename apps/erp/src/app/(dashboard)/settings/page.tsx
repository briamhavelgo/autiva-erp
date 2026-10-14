import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { IssuerForm } from "./issuer-form";
import { EcfForm, type EcfCertMeta } from "./ecf-form";

export default async function SettingsPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();
  const { data: dealer } = await supabase
    .from("dealers")
    .select("name, legal_name, rnc, issuer_document_type, issuer_document, address, phone, email, logo_url, theme_color, ecf_enabled, ecf_cert_meta, ecf_cert_enc")
    .eq("id", session.profile.dealer_id!)
    .single();

  return (
    <div className="space-y-6">
      <PageHeader title="Configuración" description="Datos del concesionario, logo e identidad del emisor." />
      <div className="mb-6">
        <h2 className="text-lg font-semibold">Perfil e Identidad Fiscal del Concesionario</h2>
        <p className="text-sm text-muted-foreground">Configura el logo, color del sistema y datos fiscales para facturas y contratos.</p>
      </div>
      {dealer ? <IssuerForm issuer={dealer} /> : <p>No se encontró el concesionario.</p>}
      {dealer ? (
        <EcfForm
          enabled={dealer.ecf_enabled}
          hasCert={Boolean(dealer.ecf_cert_enc)}
          meta={(dealer.ecf_cert_meta as EcfCertMeta | null) ?? null}
        />
      ) : null}
    </div>
  );
}
