import type { Metadata } from "next";
import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@autiva/ui/components";
import { LeadForm } from "./form";

export const metadata: Metadata = { title: "Nuevo prospecto | Autiva CRM" };

export default async function NewLeadPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();
  const { data: assignees, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active")
    .eq("dealer_id", session.profile.dealer_id!)
    .eq("is_active", true)
    .in("role", ["owner", "admin", "manager", "sales"])
    .order("full_name");
  if (error) throw error;

  return (
    <main className="w-full">
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Nuevo prospecto</h1>
            <CardTitle className="sr-only">Nuevo prospecto</CardTitle>
            <CardDescription>Registra el interés y el próximo responsable del seguimiento.</CardDescription>
          </div>
          <Button asChild variant="outline"><Link href="/leads">Cancelar</Link></Button>
        </CardHeader>
        <CardContent>
          <LeadForm assignees={assignees ?? []} currentUserId={session.user.id} />
        </CardContent>
      </Card>
    </main>
  );
}
