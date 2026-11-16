import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";
import { Button } from "@autiva/ui/components";

export function PageHeader({
  title,
  description,
  createHref,
  createLabel,
  backHref,
  backLabel
}: {
  title: string;
  description?: string;
  createHref?: string;
  createLabel?: string;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0">
        {backHref ? (
          <Link
            href={backHref}
            className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {backLabel ?? "Volver"}
          </Link>
        ) : null}
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {createHref ? (
        <Button asChild className="w-full sm:w-auto">
          <Link href={createHref}>
            <Plus />
            {createLabel ?? "Nuevo"}
          </Link>
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="rounded-lg border border-dashed p-12 text-center">
      <p className="text-sm font-medium">{title}</p>
      {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
    </div>
  );
}
