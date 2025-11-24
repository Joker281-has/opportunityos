import Link from "next/link";
import type { Opportunity } from "../lib/api";

interface GraphInsightSummary {
  leveragedSkills: number;
  underutilizedSkills: number;
  topOpportunities: Array<{ id: string; label: string; score: number }>;
}

interface RadarFeedProps {
  opportunities: Opportunity[];
  graphInsight?: GraphInsightSummary | null;
}

const RadarFeed = ({ opportunities, graphInsight }: RadarFeedProps) => {
  if (opportunities.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/20 p-6 text-sm text-slate-400">
        No opportunities yet. Head to onboarding to prime your radar.
      </div>
    );
  }

  const grouped = opportunities.reduce<Record<string, number>>((accumulator, item) => {
    accumulator[item.category] = (accumulator[item.category] ?? 0) + 1;
    return accumulator;
  }, {});

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-[0.25rem] text-slate-400">
          Opportunity Radar
        </h2>
        <Link
          href="/graph"
          className="inline-flex items-center justify-center rounded-full border border-slate-700 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-200 transition hover:border-slate-500 hover:text-slate-50"
        >
          See my Opportunity Map
        </Link>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        {Object.entries(grouped).map(([category, count]) => (
          <div
            key={category}
            className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/60 px-4 py-3"
          >
            <span className="text-sm text-slate-300">{category}</span>
            <span className="text-lg font-semibold text-primary-300">{count}</span>
          </div>
        ))}
      </div>
      {graphInsight && (
        <div className="mt-6 rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <h3 className="text-xs font-semibold uppercase tracking-[0.2rem] text-slate-400">Graph Insight</h3>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <span className="text-[10px] uppercase tracking-wide text-emerald-300/80">Skills Leveraged</span>
              <span className="text-2xl font-semibold text-emerald-300">{graphInsight.leveragedSkills}</span>
              <p className="text-xs text-slate-400">Active skills powering your current opportunities.</p>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[10px] uppercase tracking-wide text-amber-300/80">Underutilized Skills</span>
              <span className="text-2xl font-semibold text-amber-300">{graphInsight.underutilizedSkills}</span>
              <p className="text-xs text-slate-400">Skills waiting to be matched with new plays.</p>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[10px] uppercase tracking-wide text-sky-300/80">Top Opportunities</span>
              <ul className="space-y-1 text-xs text-slate-200">
                {graphInsight.topOpportunities.length === 0 && (
                  <li className="text-slate-400">No ranked opportunities yet.</li>
                )}
                {graphInsight.topOpportunities.map((opportunity) => (
                  <li key={opportunity.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">{opportunity.label}</span>
                    <span className="text-slate-400">{opportunity.score.toFixed(1)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default RadarFeed;
