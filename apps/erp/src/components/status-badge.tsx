import { Badge } from "@autiva/ui/components";
import { type BadgeVariant } from "@/lib/format";

export function StatusBadge({
  value,
  labels,
  variants,
  fallback = "outline"
}: {
  value: string | null | undefined;
  labels?: Record<string, string>;
  variants?: Record<string, BadgeVariant>;
  fallback?: BadgeVariant;
}) {
  const v = value ?? "";
  return (
    <Badge variant={(variants?.[v] ?? fallback) as never}>
      {labels?.[v] ?? v}
    </Badge>
  );
}
