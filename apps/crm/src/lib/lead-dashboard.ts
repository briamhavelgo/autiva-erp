import { formatLocalDateKey, getAgendaRange } from "./lead-followups";

export type LeadDashboardStage = { stage_key: string; category: "open" | "won" | "lost" };
export type LeadStageActivity = { created_at: string; old_stage: string | null; new_stage: string | null };
export type LeadDashboardMonth = { key: string; label: string; start: string; end: string };

export function buildLeadDashboardMonths(now = new Date()): LeadDashboardMonth[] {
  const localDate = formatLocalDateKey(now.toISOString());
  if (!localDate) throw new Error("Invalid dashboard date");
  const [year, month] = localDate.split("-").map(Number);
  const firstMonth = new Date(Date.UTC(year!, month! - 1 - 5, 1));

  return Array.from({ length: 6 }, (_, index) => {
    const current = new Date(Date.UTC(firstMonth.getUTCFullYear(), firstMonth.getUTCMonth() + index, 1));
    const next = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + 1, 1));
    const key = current.toISOString().slice(0, 7);
    const nextKey = next.toISOString().slice(0, 10);
    const start = getAgendaRange(`${key}-01`, "day")?.start;
    const end = getAgendaRange(nextKey, "day")?.start;
    if (!start || !end) throw new Error("Invalid dashboard month range");
    return {
      key,
      label: current.toLocaleDateString("es-DO", { month: "short", year: "2-digit", timeZone: "UTC" }),
      start,
      end
    };
  });
}

export function summarizeLeadOutcomes(
  months: LeadDashboardMonth[],
  activities: LeadStageActivity[],
  stages: readonly LeadDashboardStage[]
): (LeadDashboardMonth & { won: number; lost: number })[] {
  const categoryByStage = new Map(stages.map(({ stage_key, category }) => [stage_key, category]));
  const outcomes = months.map((month) => ({ ...month, won: 0, lost: 0 }));
  const monthByKey = new Map(outcomes.map((month) => [month.key, month]));

  for (const activity of activities) {
    const nextCategory = categoryByStage.get(activity.new_stage ?? "");
    const previousCategory = categoryByStage.get(activity.old_stage ?? "");
    if ((nextCategory !== "won" && nextCategory !== "lost") || nextCategory === previousCategory) continue;
    const key = formatLocalDateKey(activity.created_at)?.slice(0, 7);
    const month = key ? monthByKey.get(key) : undefined;
    if (month) month[nextCategory] += 1;
  }

  return outcomes;
}
