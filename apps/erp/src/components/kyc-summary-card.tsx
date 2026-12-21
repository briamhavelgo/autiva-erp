import Link from "next/link";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { fmtDate } from "@/lib/format";
import { getPermissions } from "@/lib/user-permissions";
import { canViewCustomerAttachments } from "@/lib/customer-attachments";
import { loadKycContext } from "@/lib/kyc-data";
import { DILIGENCE_LABELS, REVIEW_STATUS_LABELS, RISK_LEVEL_LABELS, diligenceFor, reviewStatus, todayInSantoDomingo, type RiskLevel } from "@/lib/kyc";

const RISK_VARIANTS: Record<RiskLevel, "success" | "warning" | "destructive"> = {
  low: "success",
  medium: "warning",
  high: "destructive"
};

/** Resumen de «Conozca su Cliente» para la ficha del cliente. Son datos personales: sin el rol adecuado no se muestra nada. */
export async function KycSummaryCard({ customerId, dealerId, role }: { customerId: string; dealerId: string; role: string | null | undefined }) {
  if (!canViewCustomerAttachments(role)) return null;
  const supabase = await createSupabaseServerClient();
  const context = await loadKycContext(supabase, dealerId, customerId);
  if (!context) return null;

  const status = reviewStatus(context.profile?.next_review_on, todayInSantoDomingo());
  const level = context.effectiveLevel;
  const canEdit = (await getPermissions()).has("customers.kyc");

  return (
    <Card>
      <CardHeader><CardTitle>Conozca su Cliente (KYC)</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {context.profile ? (
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={RISK_VARIANTS[level]}>{RISK_LEVEL_LABELS[level]}</Badge>
            <Badge variant="outline">{DILIGENCE_LABELS[diligenceFor(level)]}</Badge>
            <Badge variant={context.complete ? "success" : "warning"}>{context.complete ? "Ficha completa" : `Faltan ${context.gaps.length} datos`}</Badge>
            <Badge variant={status === "overdue" ? "destructive" : status === "soon" ? "warning" : "outline"}>{REVIEW_STATUS_LABELS[status]}</Badge>
          </div>
        ) : (
          <p className="text-muted-foreground">Todavía no se ha llenado la ficha de este cliente.</p>
        )}
        {context.profile?.next_review_on ? (
          <p className="text-muted-foreground">Próxima revisión: {fmtDate(context.profile.next_review_on)}</p>
        ) : null}
        {canEdit ? (
          <Button asChild variant="outline" size="sm">
            <Link href={`/customers/${customerId}/kyc`}>{context.profile ? "Abrir la ficha" : "Llenar la ficha"}</Link>
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
