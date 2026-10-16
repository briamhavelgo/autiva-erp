import Link from "next/link";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@autiva/database";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { AuditFilter } from "./audit-filter";
import { AuditEventDetail } from "./audit-event-detail";
import { formatAuditAction, formatAuditEntity } from "./audit-format";
import { fmtDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

function pageHref(page: number, dealer?: string): string {
  const params = new URLSearchParams();
  if (dealer) params.set("dealer", dealer);
  params.set("page", String(page));
  return `/admin/audit?${params.toString()}`;
}

export default async function AdminAuditPage({ searchParams }: { searchParams: Promise<{ dealer?: string; page?: string }> }) {
  const { dealer, page } = await searchParams;
  const parsedPage = Number.parseInt(page ?? "1", 10);
  const currentPage = Number.isSafeInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("audit_logs")
    .select("id, action, entity, entity_id, meta, ip, created_at, dealers(name), profiles(full_name)", { count: "exact" })
    .order("created_at", { ascending: false })
    .range((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE - 1);
  if (dealer === "platform") query = query.is("dealer_id", null);
  else if (dealer) query = query.eq("dealer_id", dealer);

  const [{ data: dealers }, { data: logs, count }] = await Promise.all([
    supabase.from("dealers").select("id, name").order("name"),
    query
  ]);
  const totalCount = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  if (currentPage > totalPages) redirect(pageHref(totalPages, dealer));
  const firstRecord = totalCount === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const lastRecord = Math.min(currentPage * PAGE_SIZE, totalCount);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">Auditoría</h1>
          <p className="text-sm text-muted-foreground">Registro inmutable de acciones a nivel plataforma y por dealer.</p>
        </div>
        <AuditFilter dealers={dealers ?? []} current={dealer ?? ""} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Eventos</CardTitle>
          <CardDescription>
            {totalCount === 0
              ? "No hay eventos registrados."
              : `Mostrando ${firstRecord}–${lastRecord} de ${totalCount} eventos · Página ${currentPage} de ${totalPages}.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!logs?.length ? (
            <p className="text-sm text-muted-foreground">Sin eventos registrados.</p>
          ) : (
            <>
            <p className="mb-2 text-xs text-muted-foreground sm:hidden">Desliza la tabla para consultar todas las columnas.</p>
            <Table scrollRegionLabel="Tabla de auditoría. Desplázate horizontalmente para consultar todas las columnas.">
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Acción</TableHead>
                  <TableHead>Entidad</TableHead>
                  <TableHead>Detalle</TableHead>
                  <TableHead>Dealer</TableHead>
                  <TableHead>Actor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="whitespace-nowrap text-xs">{fmtDateTime(l.created_at)}</TableCell>
                    <TableCell>{formatAuditAction(l.action, l.meta)}</TableCell>
                    <TableCell className="text-xs">{formatAuditEntity(l.entity)}</TableCell>
                    <TableCell className="max-w-[280px]">
                      <AuditEventDetail action={l.action} entity={l.entity} entityId={l.entity_id} metadata={l.meta} />
                    </TableCell>
                    <TableCell className="text-xs">{l.dealers?.name ?? "Plataforma"}</TableCell>
                    <TableCell className="text-xs">{l.profiles?.full_name ?? "sistema"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </>
          )}
        </CardContent>
      </Card>
      <nav className="flex items-center justify-between gap-3" aria-label="Paginación de eventos de auditoría">
        {currentPage > 1 ? (
          <Button asChild variant="outline" size="sm">
            <Link href={pageHref(currentPage - 1, dealer)}>Anterior</Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled>Anterior</Button>
        )}
        <span className="text-sm text-muted-foreground">Página {currentPage} de {totalPages}</span>
        {currentPage < totalPages ? (
          <Button asChild variant="outline" size="sm">
            <Link href={pageHref(currentPage + 1, dealer)}>Siguiente</Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled>Siguiente</Button>
        )}
      </nav>
    </div>
  );
}
