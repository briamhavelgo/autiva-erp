import { requireActiveDealer } from "@autiva/auth";
import { getPermissions } from "@/lib/user-permissions";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { fmtDate } from "@/lib/format";
import { createSupabaseArtifactStore } from "@/lib/sale-document-artifacts";
import { SALE_DOCUMENT_LABELS } from "@/lib/sale-document-requirements";
import { SaleDocumentEmitButton } from "@/components/sale-document-emit-button";

const ISSUED_DOCUMENTS = [
  { code: "contrato_venta_vehiculo", href: (orderId: string) => `/api/contracts/${orderId}/pdf` },
  { code: "cuadre_operacion", href: (orderId: string) => `/api/sales/${orderId}/documents/cuadre_operacion/pdf` },
  { code: "declaracion_responsabilidad_recepcion", href: (orderId: string) => `/api/sales/${orderId}/documents/declaracion_responsabilidad_recepcion/pdf` }
] as const;

/**
 * Documentos que el sistema emite a partir de un modelo aprobado: qué versión del modelo está
 * vigente y cuál es la última emisión de esta venta. Sin modelo aprobado no se emite nada.
 */
export async function SaleIssuedDocumentsPanel({ orderId }: { orderId: string }) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("sales.view")) return null;
  const dealerId = session.profile.dealer_id!;
  const store = createSupabaseArtifactStore(createSupabaseAdminClient());

  const rows = await Promise.all(
    ISSUED_DOCUMENTS.map(async (document) => {
      const [model, latest] = await Promise.all([
        store.findApprovedTemplateVersion(dealerId, document.code),
        store.findLatestArtifact(dealerId, orderId, document.code)
      ]);
      return { ...document, model, latest };
    })
  );

  return (
    <Card>
      <CardHeader><CardTitle>Documentos emitidos</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <ul className="divide-y rounded-md border">
          {rows.map(({ code, href, model, latest }) => (
            <li key={code} className="flex flex-wrap items-start justify-between gap-3 p-3">
              <div className="min-w-0 space-y-1">
                <p className="font-medium">{SALE_DOCUMENT_LABELS[code] ?? code}</p>
                <p className="text-xs text-muted-foreground">
                  {model
                    ? `Modelo aprobado: versión ${model.version_no}${model.effective_from ? ` · vigente desde ${fmtDate(model.effective_from)}` : ""}`
                    : "Sin modelo aprobado y vigente: no se puede emitir."}
                </p>
                {latest ? (
                  <p className="text-xs">
                    Última emisión: <b>versión {latest.version_no}</b> · {fmtDate(latest.generated_at)} · huella {latest.sha256.slice(0, 8)}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">Todavía no se ha emitido para esta venta.</p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-3 text-xs">
                {!model ? <Badge variant="outline">No disponible</Badge> : null}
                {model && latest ? <a className="underline underline-offset-4" href={href(orderId)} target="_blank" rel="noreferrer">Descargar última</a> : null}
                {model ? <SaleDocumentEmitButton orderId={orderId} code={code} label={latest ? "Emitir nueva versión" : "Emitir"} /> : null}
              </div>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Cada emisión queda guardada con la versión del modelo y una huella del archivo. El contrato y el cuadre no se emiten si la cuota inicial, la permuta y el financiamiento no suman el total de la orden.
        </p>
      </CardContent>
    </Card>
  );
}
