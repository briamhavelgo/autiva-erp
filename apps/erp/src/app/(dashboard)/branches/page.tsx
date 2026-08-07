import { requireActiveDealer } from "@eltanque/auth";
import { createSupabaseServerClient } from "@eltanque/database";
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Tabs, TabsContent, TabsList, TabsTrigger } from "@eltanque/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtDate } from "@/lib/format";
import { BranchForm, DocumentForm, SopForm } from "./branch-forms";

export default async function BranchesPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const [{ data: branches }, { data: sops }, { data: documents }] = await Promise.all([
    supabase.from("branches").select("*").order("name"),
    supabase.from("sops").select("*").order("created_at", { ascending: false }).limit(50),
    supabase.from("documents").select("*").order("created_at", { ascending: false }).limit(50)
  ]);

  return (
    <div>
      <PageHeader title="Oficinas, SOPs y documentos" description="Sucursales, procedimientos operativos y archivos" />

      <Tabs defaultValue="branches">
        <TabsList>
          <TabsTrigger value="branches">Oficinas</TabsTrigger>
          <TabsTrigger value="sops">SOPs</TabsTrigger>
          <TabsTrigger value="documents">Documentos</TabsTrigger>
        </TabsList>

        <TabsContent value="branches" className="space-y-4">
          <div className="max-w-xl rounded-lg border p-4">
            <h3 className="mb-3 text-sm font-semibold">Nueva oficina</h3>
            <BranchForm />
          </div>
          <Table>
            <TableHeader>
              <TableRow><TableHead>Nombre</TableHead><TableHead>Dirección</TableHead><TableHead>Contacto</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {branches?.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="font-medium">{b.name}</TableCell>
                  <TableCell className="text-muted-foreground">{b.address || "-"}</TableCell>
                  <TableCell className="text-muted-foreground">{b.phone || "-"}</TableCell>
                </TableRow>
              ))}
              {!branches?.length ? <TableRow><TableCell colSpan={3} className="text-muted-foreground">Sin oficinas</TableCell></TableRow> : null}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="sops" className="space-y-4">
          <div className="max-w-xl rounded-lg border p-4">
            <h3 className="mb-3 text-sm font-semibold">Nuevo SOP</h3>
            <SopForm />
          </div>
          <Table>
            <TableHeader>
              <TableRow><TableHead>Título</TableHead><TableHead>Categoría</TableHead><TableHead>Creado</TableHead><TableHead>Actualizado</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {sops?.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium">{s.title}</TableCell>
                  <TableCell className="capitalize"><Badge variant="outline">{s.category}</Badge></TableCell>
                  <TableCell className="text-xs">{fmtDate(s.created_at)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">{fmtDate(s.updated_at)}</TableCell>
                </TableRow>
              ))}
              {!sops?.length ? <TableRow><TableCell colSpan={4} className="text-muted-foreground">Sin SOPs</TableCell></TableRow> : null}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="documents" className="space-y-4">
          <div className="max-w-xl rounded-lg border p-4">
            <h3 className="mb-3 text-sm font-semibold">Registrar documento</h3>
            <DocumentForm />
          </div>
          <Table>
            <TableHeader>
              <TableRow><TableHead>Título</TableHead><TableHead>Categoría</TableHead><TableHead>Tipo</TableHead><TableHead>Fecha</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {documents?.map((d) => (
                <TableRow key={d.id}>
                  <TableCell className="font-medium">{d.name}</TableCell>
                  <TableCell className="capitalize"><Badge variant="outline">{d.category}</Badge></TableCell>
                  <TableCell className="font-mono text-xs">{d.mime || "-"}</TableCell>
                  <TableCell className="text-xs">{fmtDate(d.created_at)}</TableCell>
                </TableRow>
              ))}
              {!documents?.length ? <TableRow><TableCell colSpan={4} className="text-muted-foreground">Sin documentos</TableCell></TableRow> : null}
            </TableBody>
          </Table>
        </TabsContent>
      </Tabs>
    </div>
  );
}
