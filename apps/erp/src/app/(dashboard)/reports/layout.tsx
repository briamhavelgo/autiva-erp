import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { ReportsNav } from "@/components/reports-nav";
import { getVisibleReportCategories } from "@/lib/reports-catalog";

export default async function ReportsLayout({ children }: { children: React.ReactNode }) {
  const session = await requireActiveDealer();
  const categories = getVisibleReportCategories(session.profile.role);
  if (categories.length === 0) notFound();

  return (
    <div className="space-y-6">
      <ReportsNav categories={categories} />
      {children}
    </div>
  );
}
