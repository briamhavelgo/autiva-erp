import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { fmtDate, formatCedula, formatPhone } from "@/lib/format";
import { VerifyDocumentsForm } from "./verify-documents-form";
import { CustomerActions } from "./customer-actions";

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: customer } = await supabase.from("customers").select("*").eq("id", id).maybeSingle();
  if (!customer) notFound();

  let cedula: string | null = null;
  let rnc: string | null = null;
  try {
    if (customer.cedula_enc) cedula = decryptPii(customer.cedula_enc);
    if (customer.rnc_enc) rnc = decryptPii(customer.rnc_enc);
  } catch {
    // clave ausente: no mostrar
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">{customer.full_name}</h1>
          <CustomerActions customerId={customer.id} />
        </div>
        <p className="text-sm text-muted-foreground">
          {customer.is_company ? "Empresa" : "Persona física"} · Registrado {fmtDate(customer.created_at)}
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Identificación (PII)</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Cédula</span>
              <span className="font-mono">{cedula ? formatCedula(cedula) : "No registrada"}</span>
            </div>
            {customer.cedula_hash ? (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Estado</span>
                <Badge variant={customer.cedula_verified ? "success" : "outline"}>
                  {customer.cedula_verified ? "Verificada" : "Pendiente"}
                </Badge>
              </div>
            ) : null}
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">RNC</span>
              <span className="font-mono">{rnc ?? "No registrado"}</span>
            </div>
            {customer.rnc_hash ? (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Estado RNC</span>
                <Badge variant={customer.rnc_verified ? "success" : "outline"}>
                  {customer.rnc_verified ? "Verificado" : "Pendiente"}
                </Badge>
              </div>
            ) : null}
            {customer.cedula_hash || customer.rnc_hash ? <VerifyDocumentsForm customerId={customer.id} /> : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Contacto</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p><span className="text-muted-foreground">Email:</span> {customer.email ?? "-"}</p>
            <p><span className="text-muted-foreground">Teléfono:</span> {customer.phone ? formatPhone(customer.phone) : "-"}</p>
            <p><span className="text-muted-foreground">Dirección:</span> {customer.address ?? "-"}</p>
            {customer.notes ? <p className="pt-2 text-muted-foreground">{customer.notes}</p> : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
