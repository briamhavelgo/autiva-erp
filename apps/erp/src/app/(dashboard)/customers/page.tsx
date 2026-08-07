import { requireActiveDealer } from "@eltanque/auth";
import { createSupabaseServerClient } from "@eltanque/database";
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@eltanque/ui/components";
import Link from "next/link";
import { PageHeader, EmptyState } from "@/components/page-header";

export default async function CustomersPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: customers } = await supabase
    .from("customers")
    .select("id, full_name, is_company, email, phone, cedula_hash, cedula_verified, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <div>
      <PageHeader title="Clientes" description="Expediente único de compradores y post-venta" createHref="/customers/new" createLabel="Nuevo cliente" />

      {!customers?.length ? (
        <EmptyState title="Sin clientes" description="Registra tu primer cliente." />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Cliente</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Contacto</TableHead>
              <TableHead>Cédula</TableHead>
              <TableHead>Verificada</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {customers.map((c) => (
              <TableRow key={c.id}>
                <TableCell>
                  <Link href={`/customers/${c.id}`} className="font-medium hover:underline">{c.full_name}</Link>
                </TableCell>
                <TableCell>{c.is_company ? "Empresa" : "Persona"}</TableCell>
                <TableCell className="text-muted-foreground">
                  {[c.email, c.phone].filter(Boolean).join(" · ") || "-"}
                </TableCell>
                <TableCell className="font-mono text-xs">
                  {c.cedula_hash ? `${c.cedula_hash.slice(0, 8)}… (cifrada)` : "-"}
                </TableCell>
                <TableCell>
                  {c.cedula_hash ? (
                    <Badge variant={c.cedula_verified ? "success" : "outline"}>
                      {c.cedula_verified ? "Verificada" : "Pendiente"}
                    </Badge>
                  ) : "-"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
