import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { IssuerForm } from "./issuer-form";

export default async function SettingsPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();
  const { data: dealer } = await supabase
    .from("dealers")
    .select("name, legal_name, rnc, issuer_document_type, issuer_document, address, phone, email")
    .eq("id", session.profile.dealer_id!)
    .single();

  return (
    <div className="space-y-6">
      <PageHeader title="Configuración" description="Datos del emisor que aparecerán en las facturas." />
      <section className="w-full rounded-lg border bg-card p-6 shadow-sm">
        <div className="mb-6">
          <h2 className="text-lg font-semibold">Datos fiscales del emisor</h2>
          <p className="text-sm text-muted-foreground">Todos los campos son obligatorios para poder emitir facturas.</p>
        </div>
        {dealer ? <IssuerForm issuer={dealer} /> : <p>No se encontró el concesionario.</p>}
      </section>
    </div>
  );
}
