import type { Metadata } from "next";
import Link from "next/link";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@autiva/ui/components";
import { LeadForm } from "./form";

export const metadata: Metadata = { title: "Nuevo lead | Autiva CRM" };

export default function NewLeadPage() {
  return (
    <main className="w-full">
      <Card>
        <CardHeader className="flex-row items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Nuevo lead</h1>
            <CardTitle className="sr-only">Nuevo lead</CardTitle>
          <CardDescription>Captura la información del prospecto y llévalo por tu pipeline.</CardDescription>
          </div>
          <Button asChild variant="outline"><Link href="/leads">Cancelar</Link></Button>
        </CardHeader>
        <CardContent>
          <LeadForm />
        </CardContent>
      </Card>
    </main>
  );
}
