"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  fetchMultiAgentWorkflow,
  fetchMultiAgentSafety,
  type MultiAgentResult,
  type MultiAgentSafetySnapshot,
} from "../../../lib/api";

const statusStyles: Record<string, string> = {
  safe: "bg-emerald-500/20 text-emerald-200 border border-emerald-400/40",
  needs_attention: "bg-rose-500/10 text-rose-200 border border-rose-400/40",
};

const SafetyPanel = ({ snapshot }: { snapshot: MultiAgentSafetySnapshot | null }) => {
  if (!snapshot) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 text-sm text-slate-300">
        <h2 className="text-lg font-semibold text-slate-100">Safety Insights</h2>
        <p className="mt-3 text-sm text-slate-400">Loading safety telemetry…</p>
      </div>
    );
  }

  const status = snapshot.status;
  const statusLabel = status === "needs_attention" ? "Needs Attention" : "Safe";
  const badgeClass = statusStyles[status] ?? "bg-slate-800 text-slate-200 border border-slate-700";

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-6 text-sm text-slate-300">
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-100">Safety Insights</h2>
          <span className={`rounded-full px-4 py-1 text-xs font-semibold uppercase tracking-wide ${badgeClass}`}>
            {statusLabel}
          </span>
        </div>
        <div className="grid gap-3 text-xs uppercase tracking-wide text-slate-400">
          <div className="flex items-center justify-between">
            <span>Guardrail Summary</span>
            <span className="text-right text-[11px] normal-case text-slate-300">
              {snapshot.guardrailSummary}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Trigger</span>
            <span className="text-right text-[11px] normal-case text-slate-300">
              {snapshot.triggerReason ?? "None"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Fallback Mode</span>
            <span className="text-right text-[11px] normal-case text-slate-300">
              {snapshot.fallbackActive ? "Active" : "Standby"} · {snapshot.fallbackActivations} activations
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Runaway Counter</span>
            <span className="text-right text-[11px] normal-case text-slate-300">
              {snapshot.runawayGenerationCounter}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Max Step Cap</span>
            <span className="text-right text-[11px] normal-case text-slate-300">{snapshot.maxStepCap}</span>
          </div>
        </div>
        {snapshot.anomalyFlags.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-rose-200">Anomaly Flags</h3>
            <ul className="mt-2 space-y-2 text-xs text-rose-100/80">
              {snapshot.anomalyFlags.map((flag) => (
                <li key={flag} className="rounded-lg border border-rose-500/40 bg-rose-900/20 px-3 py-2">
                  {flag}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="rounded-xl border border-slate-800/70 bg-slate-900/60 p-3 text-xs text-slate-400">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wide">
            <span>AI Fallback Activity</span>
            <span>{snapshot.fallbackLastTriggeredAt ?? "No recent activation"}</span>
          </div>
          <div className="mt-2 text-[11px] uppercase tracking-wide text-slate-500">
            Fingerprints monitored: {snapshot.recentPlanFingerprints.length}
          </div>
        </div>
      </div>
    </div>
  );
};

const SegmentTimeline = ({ plan }: { plan: MultiAgentResult }) => {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
      <h2 className="text-lg font-semibold text-slate-100">Agent Segmentation Timeline</h2>
      <div className="relative mt-6">
        <div className="absolute left-4 top-0 h-full w-px bg-slate-700" aria-hidden="true" />
        <ol className="relative flex flex-col gap-6 pl-10">
          {plan.segments.map((segment, index) => (
            <li key={segment.id} className="relative">
              <span className="absolute left-[-2.5rem] top-1 flex h-8 w-8 items-center justify-center rounded-full border border-indigo-400/60 bg-indigo-600/60 text-sm font-semibold text-white">
                {index + 1}
              </span>
              <div className="rounded-xl border border-slate-700 bg-slate-900/60 p-4">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold text-slate-100">{segment.label}</h3>
                    <span className="text-xs uppercase tracking-wide text-slate-500">{segment.focusSteps.length} steps</span>
                  </div>
                  <ul className="space-y-2 text-sm text-slate-300">
                    {segment.focusSteps.map((step, stepIndex) => (
                      <li key={`${segment.id}-${stepIndex}`} className="rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2">
                        {step}
                      </li>
                    ))}
                  </ul>
                  <div className="rounded-lg border border-indigo-500/30 bg-indigo-900/20 px-3 py-2 text-xs text-indigo-100">
                    Handoff: {segment.handoff}
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
};

const CombinedDeliverable = ({ plan }: { plan: MultiAgentResult }) => {
  const timeline = plan.combinedDeliverable.recommendedTimeline;
  const artifacts = plan.combinedDeliverable.sharedArtifacts;

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
      <h2 className="text-lg font-semibold text-slate-100">Combined Deliverable</h2>
      <p className="mt-2 text-sm text-slate-400">{plan.combinedDeliverable.executiveSummary}</p>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-300">Timeline</h3>
          <ul className="space-y-2">
            {timeline.map((entry) => (
              <li key={entry.phase} className="rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-3 text-sm text-slate-200">
                <div className="flex items-center justify-between">
                  <span>{entry.phase}</span>
                  <span className="text-xs uppercase tracking-wide text-slate-500">{entry.durationHours} hrs</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-300">Artifacts</h3>
          <ul className="space-y-2">
            {artifacts.map((artifact) => (
              <li key={artifact.title} className="rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-3 text-sm text-slate-200">
                <div className="font-semibold text-slate-100">{artifact.title}</div>
                <p className="text-xs text-slate-400">{artifact.description}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};

const MultiAgentViewerContent = () => {
  const searchParams = useSearchParams();
  const router = useRouter();
  const planId = searchParams.get("id") ?? "";

  const [loading, setLoading] = useState(true);
  const [plan, setPlan] = useState<MultiAgentResult | null>(null);
  const [safety, setSafety] = useState<MultiAgentSafetySnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPlan = async (id: string) => {
    if (!id) {
      setLoading(false);
      setError("Missing workflow identifier");
      return;
    }

    try {
      setLoading(true);
      setError(null);
      let cachedPlan: MultiAgentResult | null = null;
      if (typeof window !== "undefined") {
        const cached = window.sessionStorage.getItem(`multi-agent-plan-${id}`);
        if (cached) {
          try {
            cachedPlan = JSON.parse(cached) as MultiAgentResult;
            setPlan(cachedPlan);
          } catch {
            // ignore malformed cache
          }
        }
      }

      const [planPayload, safetyPayload] = await Promise.all([
        fetchMultiAgentWorkflow(id),
        fetchMultiAgentSafety().catch(() => null),
      ]);
      setPlan(planPayload);
      setSafety(safetyPayload);
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(`multi-agent-plan-${id}`, JSON.stringify(planPayload));
      }
    } catch (loadError) {
      setError((loadError as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadPlan(planId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId]);

  const collaborationSummary = useMemo(() => plan?.collaborationNotes ?? [], [plan]);

  if (loading) {
    return (
      <div className="px-4 py-12 text-center text-slate-400">Generating multi-agent workflow…</div>
    );
  }

  if (error || !plan) {
    return (
      <div className="px-4 py-12">
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-6 text-rose-100">
          {error ?? "Multi-agent workflow could not be found."}
        </div>
        <div className="mt-6 text-sm">
          <Link href="/dashboard" className="text-indigo-300 underline-offset-4 hover:underline">
            Return to dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8 px-4 py-8">
      <div className="flex flex-col gap-2">
        <Link href="/agents" className="text-xs uppercase tracking-[0.3em] text-slate-500 hover:text-slate-300">
          ← Back to Agent Console
        </Link>
        <h1 className="text-3xl font-semibold text-slate-50">Multi-Agent Workflow</h1>
        <p className="text-sm text-slate-400">
          Generated {new Date(plan.generatedAt).toLocaleString()} · Source {plan.source}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-6">
          <CombinedDeliverable plan={plan} />
          <SegmentTimeline plan={plan} />
          <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
            <h2 className="text-lg font-semibold text-slate-100">Collaboration Notes</h2>
            <ul className="mt-4 space-y-2 text-sm text-slate-300">
              {collaborationSummary.map((note, index) => (
                <li key={`${plan.planId}-note-${index}`} className="rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-3">
                  {note}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
            <h2 className="text-lg font-semibold text-slate-100">Next Actions</h2>
            <div className="mt-3 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => router.push(`/agents`)}
                className="rounded-full border border-slate-700 bg-slate-800 px-5 py-2 text-xs font-semibold uppercase tracking-wide text-slate-200 hover:bg-slate-700"
              >
                View Agent Runs
              </button>
              <button
                type="button"
                onClick={() => router.push(`/opportunity/${plan.opportunityId}`)}
                className="rounded-full border border-indigo-500/70 bg-indigo-600/70 px-5 py-2 text-xs font-semibold uppercase tracking-wide text-white hover:bg-indigo-500"
              >
                Back to Opportunity
              </button>
            </div>
          </div>
        </div>
        <div className="flex flex-col gap-6">
          <SafetyPanel snapshot={safety} />
          {safety?.anomalyLog && safety.anomalyLog.length > 0 && (
            <div className="rounded-2xl border border-rose-500/30 bg-rose-950/30 p-5 text-sm text-rose-100">
              <h2 className="text-lg font-semibold text-rose-100">Recent Guardrail Alerts</h2>
              <ul className="mt-3 space-y-2 text-xs text-rose-100/80">
                {safety.anomalyLog.map((entry) => (
                  <li key={`${entry.planId}-${entry.generatedAt}`} className="rounded-lg border border-rose-500/40 bg-rose-900/30 px-3 py-2">
                    <div className="text-[11px] uppercase tracking-wide text-rose-300">
                      {new Date(entry.generatedAt).toLocaleString()}
                    </div>
                    <div>{entry.message}</div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-5 text-xs text-slate-300">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-200">Telemetry Snapshot</h2>
            <ul className="mt-3 space-y-2">
              <li className="flex items-center justify-between text-[11px] uppercase tracking-wide text-slate-500">
                <span>Plans Generated</span>
                <span>{safety?.plansGenerated ?? 0}</span>
              </li>
              <li className="flex items-center justify-between text-[11px] uppercase tracking-wide text-slate-500">
                <span>Last Evaluation</span>
                <span>{safety?.lastEvaluationAt ?? "n/a"}</span>
              </li>
              <li className="flex items-center justify-between text-[11px] uppercase tracking-wide text-slate-500">
                <span>Recent Fingerprints</span>
                <span>{safety?.recentPlanFingerprints.length ?? 0}</span>
              </li>
            </ul>
            {safety?.cyclesDetected.length ? (
              <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-900/20 px-3 py-2 text-[11px] text-amber-200">
                Cycle detection flagged in {safety.cyclesDetected.length} recent plan(s).
              </div>
            ) : (
              <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-900/20 px-3 py-2 text-[11px] text-emerald-200">
                No cycles detected across recent plans.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const MultiAgentViewerPage = () => {
  return (
    <Suspense fallback={<div className="px-4 py-12 text-center text-slate-400">Preparing multi-agent viewer…</div>}>
      <MultiAgentViewerContent />
    </Suspense>
  );
};

export default MultiAgentViewerPage;
