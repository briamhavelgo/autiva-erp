import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { getPermissions } from "@/lib/user-permissions";
import { ReportsNav } from "@/components/reports-nav";
import { getVisibleReportCategories } from "@/lib/reports-catalog";

export default async function ReportsLayout({ children }: { children: React.ReactNode }) {
  await requireActiveDealer();
  const categories = getVisibleReportCategories(await getPermissions());
  if (categories.length === 0) notFound();

  return (
    <div className="space-y-6">
      <ReportsNav categories={categories} />
      {children}
    </div>
  );
}
