"use client";

import Link from "next/link";
import { clsx } from "clsx";
import type { Opportunity } from "../lib/api";

interface OpportunityCardProps {
  opportunity: Opportunity;
}

const difficultyColors: Record<Opportunity["difficulty"], string> = {
  low: "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40",
  medium: "bg-amber-500/20 text-amber-300 border border-amber-500/40",
  high: "bg-rose-500/20 text-rose-300 border border-rose-500/40",
};

const OpportunityCard = ({ opportunity }: OpportunityCardProps) => {
  const interestPercent = Math.round((opportunity.fitReport.interestAlignmentScore ?? 0) * 100);
  const matchedSkills = opportunity.fitReport.skillsMatched.slice(0, 3);
  const missingSkills = opportunity.fitReport.missingSkills.slice(0, 3);

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/50 p-6 shadow-lg shadow-slate-900/40 transition hover:-translate-y-1 hover:border-primary-600/60">
      <div className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col">
            <span className="text-xs uppercase tracking-wide text-slate-400">
              {opportunity.category}
            </span>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] uppercase tracking-wide text-slate-500">
              {matchedSkills.length > 0 && (
                <span className="rounded-full border border-emerald-400/40 bg-emerald-900/20 px-2 py-0.5 text-emerald-200/90">
                  {matchedSkills.join(" · ")}
                </span>
              )}
              <span className={clsx("rounded-full px-2 py-0.5 font-semibold", difficultyColors[opportunity.difficulty])}>
                {opportunity.difficulty.toUpperCase()}
              </span>
            </div>
          </div>
          <div className="flex flex-col items-end text-right">
            <span className="text-[10px] uppercase tracking-wide text-slate-500">Score</span>
            <span className="rounded-full bg-primary-600/20 px-3 py-1 text-sm font-semibold text-primary-200">
              {opportunity.score.toFixed(1)}
            </span>
            <span className="mt-2 text-[10px] uppercase tracking-wide text-emerald-300/80">
              ROI {opportunity.returnOnEffort.toFixed(1)}
            </span>
          </div>
        </div>
        <h3 className="text-lg font-semibold text-slate-50">{opportunity.title}</h3>
        <p className="text-sm leading-relaxed text-slate-400 line-clamp-3">
          {opportunity.description}
        </p>
        <div className="space-y-3 text-xs text-slate-400">
          <div>
            <span className="text-[10px] uppercase tracking-wide text-slate-500">Interest Alignment</span>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-primary-500"
                style={{ width: `${Math.min(100, Math.max(0, interestPercent))}%` }}
              />
            </div>
            <span className="mt-1 inline-block text-[10px] uppercase tracking-wide text-slate-500">
              {interestPercent}% aligned
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase tracking-wide text-slate-500">Missing Skills</span>
            <div className="mt-1 flex flex-wrap gap-1">
              {missingSkills.length === 0 ? (
                <span className="rounded-full border border-emerald-400/30 bg-emerald-900/10 px-2 py-0.5 text-[10px] text-emerald-200">
                  No gaps detected
                </span>
              ) : (
                missingSkills.map((skill) => (
                  <span
                    key={skill}
                    className="rounded-full border border-rose-400/30 bg-rose-900/10 px-2 py-0.5 text-[10px] text-rose-200"
                  >
                    {skill}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
      <div className="mt-6 flex items-center justify-between text-xs text-slate-500">
        <div className="flex gap-4">
          <span>{opportunity.estimatedTimeHours} hrs</span>
          {opportunity.estimatedCost !== null && (
            <span>${opportunity.estimatedCost}</span>
          )}
        </div>
        <Link
          href={`/opportunity/${opportunity.id}`}
          className="rounded-full bg-primary-600 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-primary-500"
        >
          View Playbook
        </Link>
      </div>
    </article>
  );
};

export default OpportunityCard;
