"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGrid } from "lucide-react";
import { cn } from "@autiva/ui/lib/utils";
import type { VisibleReportCategory } from "@/lib/reports-catalog";

export function ReportsNav({ categories }: { categories: VisibleReportCategory[] }) {
  const pathname = usePathname();
  const isCatalog = pathname === "/reports";

  return (
    <nav aria-label="Navegación de reportes" className="rounded-lg border bg-card p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <Link
          href="/reports"
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
            isCatalog
              ? "border-primary bg-primary text-primary-foreground"
              : "border-transparent bg-muted/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          )}
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          Catálogo
        </Link>
        {categories.flatMap((category) =>
          category.reports.map((report) => {
            const active = pathname === report.href;
            return (
              <Link
                key={report.id}
                href={report.href}
                className={cn(
                  "rounded-md border px-2.5 py-1 text-xs transition-colors",
                  active
                    ? "border-primary bg-primary font-medium text-primary-foreground"
                    : "border-transparent bg-muted/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                )}
              >
                {report.title}
              </Link>
            );
          })
        )}
      </div>
    </nav>
  );
}
