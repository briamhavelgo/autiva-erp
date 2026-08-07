import type { Metadata } from "next";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@eltanque/ui/components";
import { LeadForm } from "./form";

export const metadata: Metadata = { title: "Nuevo lead | Autiva CRM" };

export default function NewLeadPage() {
  return (
    <main className="mx-auto max-w-2xl">
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">Nuevo lead</CardTitle>
          <CardDescription>Captura la información del prospecto y llévalo por tu pipeline.</CardDescription>
        </CardHeader>
        <CardContent>
          <LeadForm />
        </CardContent>
      </Card>
    </main>
  );
}
