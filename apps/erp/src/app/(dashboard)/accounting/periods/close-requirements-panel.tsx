import type { AccountingCloseRequirement, CloseRequirementStatus } from "@/lib/accounting-close-requirements";

const statusLabels: Record<CloseRequirementStatus, string> = {
  satisfied: "Cumplido",
  blocking: "Bloqueante",
  informational: "Informativo"
};

const detailLabels = {
  period: "Período",
  account: "Cuenta",
  event: "Evento"
} as const;

export function AccountingCloseRequirementsPanel({
  requirements,
  periodNames
}: {
  requirements: AccountingCloseRequirement[];
  periodNames?: Readonly<Record<string, string>>;
}) {
  return (
    <section aria-label="Requisitos del cierre">
      <ul className="space-y-3">
        {requirements.map((requirement) => (
          <li
            key={`${requirement.period_id ?? ""}:${requirement.id}`}
            data-period-id={requirement.period_id}
            className="rounded-lg border p-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <strong>{requirement.label}</strong>
              <span data-status={requirement.status}>{statusLabels[requirement.status]}</span>
            </div>
            <p className="mt-1 text-sm">{requirement.message}</p>
            {requirement.period_id && (
              <p className="mt-1 text-sm text-muted-foreground">
                Período: {periodNames?.[requirement.period_id] ?? requirement.period_id}
              </p>
            )}
            {requirement.detail && (
              <p className="mt-1 text-sm text-muted-foreground">
                {detailLabels[requirement.detail.type]}: {requirement.detail.label ?? requirement.detail.id}
              </p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
