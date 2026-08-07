import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@eltanque/ui/components";

export function PageHeader({
  title,
  description,
  createHref,
  createLabel
}: {
  title: string;
  description?: string;
  createHref?: string;
  createLabel?: string;
}) {
  return (
    <div className="mb-6 flex items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold">{title}</h1>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {createHref ? (
        <Button asChild>
          <Link href={createHref}>
            <Plus />
            {createLabel ?? "Nuevo"}
          </Link>
        </Button>
      ) : null}
    </div>
  );
}
