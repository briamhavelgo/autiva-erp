import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { requireActiveDealer } from "@autiva/auth";
import { getPermissions } from "@/lib/user-permissions";
import { Card, CardDescription, CardHeader, CardTitle } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { getVisibleReportCategories } from "@/lib/reports-catalog";

export default async function ReportsCatalogPage() {
  await requireActiveDealer();
  const categories = getVisibleReportCategories(await getPermissions());
  if (categories.length === 0) notFound();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Reportes"
        description="Centro unificado de reportes operativos, cartera, inventario y rentabilidad"
      />

      <div className="space-y-8">
        {categories.map((category) => (
          <section key={category.id} className="space-y-3">
            <div>
              <h2 className="text-base font-semibold">{category.label}</h2>
              <p className="text-sm text-muted-foreground">{category.description}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {category.reports.map((report) => (
                <Link key={report.id} href={report.href} className="group block h-full">
                  <Card className="h-full transition-colors group-hover:border-primary/50 group-hover:bg-accent/30">
                    <CardHeader className="space-y-1.5">
                      <CardTitle className="flex items-center justify-between text-base">
                        <span>{report.title}</span>
                        <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                      </CardTitle>
                      <CardDescription>{report.description}</CardDescription>
                    </CardHeader>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
