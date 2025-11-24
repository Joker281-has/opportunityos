"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import PlaybookStep from "../../../components/PlaybookStep";
import ProFeature from "../../../components/ProFeature";
import {
  fetchOpportunityDetail,
  submitOpportunityFeedback,
  OpportunityDetail,
  fetchAffiliateLinks,
  AffiliateLink,
  runMultiAgentWorkflow,
} from "../../../lib/api";
import { getStoredUserId } from "../../../lib/user";

interface OpportunityPageProps {
  params: {
    id: string;
  };
}

const OpportunityPage = ({ params }: OpportunityPageProps) => {
  const router = useRouter();
  const [detail, setDetail] = useState<OpportunityDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rating, setRating] = useState(5);
  const [feedback, setFeedback] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [affiliateLinks, setAffiliateLinks] = useState<AffiliateLink[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [multiAgentLoading, setMultiAgentLoading] = useState(false);
  const [multiAgentError, setMultiAgentError] = useState<string | null>(null);

  useEffect(() => {
    const userId = getStoredUserId();
    if (!userId) {
      router.push("/login");
      return;
    }

    setUserId(userId);

    const load = async () => {
      try {
        const data = await fetchOpportunityDetail(params.id);
        setDetail(data);
      } catch (loadError) {
        setError((loadError as Error).message);
      } finally {
        setIsLoading(false);
      }
    };

    load();
  }, [params.id, router]);

  useEffect(() => {
    if (!detail) {
      setAffiliateLinks([]);
      return;
    }

    let cancelled = false;

    const load = async () => {
      try {
        const links = await fetchAffiliateLinks(detail.opportunity.id);
        if (!cancelled) {
          setAffiliateLinks(links);
        }
      } catch (affiliateError) {
        console.warn("Failed to fetch affiliate links", affiliateError);
        if (!cancelled) {
          setAffiliateLinks([]);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [detail]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!detail) {
      return;
    }

    try {
      setIsSubmitting(true);
      setFeedbackMessage(null);
      await submitOpportunityFeedback(detail.opportunity.id, { rating, feedback });
      setFeedbackMessage("Feedback saved. Thank you!");
      setFeedback("");
    } catch (submissionError) {
      setFeedbackMessage((submissionError as Error).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDownloadPlaybook = () => {
    if (!detail) {
      return;
    }

    const payload = {
      opportunity: detail.opportunity,
      playbook: detail.playbook,
      steps: detail.steps,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);

    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${detail.opportunity.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-playbook.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const handleGenerateMultiAgent = async () => {
    if (!detail) {
      return;
    }

    const currentUserId = getStoredUserId();
    if (!currentUserId) {
      router.push("/login");
      return;
    }

    try {
      setMultiAgentLoading(true);
      setMultiAgentError(null);
      const plan = await runMultiAgentWorkflow(detail.opportunity.id, { userId: currentUserId, community: false });
      if (plan.planId) {
        sessionStorage.setItem(`multi-agent-plan-${plan.planId}`, JSON.stringify(plan));
        router.push(`/agents/multi?id=${encodeURIComponent(plan.planId)}`);
      }
    } catch (workflowError) {
      setMultiAgentError((workflowError as Error).message);
    } finally {
      setMultiAgentLoading(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400">
        Loading opportunity...
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="rounded-2xl border border-rose-700/50 bg-rose-950/40 p-6 text-rose-200">
        {error ?? "Opportunity not found."}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <span className="text-xs uppercase tracking-[0.35em] text-slate-400">
          {detail.opportunity.category}
        </span>
        <h1 className="text-3xl font-semibold text-slate-50">{detail.opportunity.title}</h1>
        <p className="text-sm text-slate-300">{detail.opportunity.description}</p>
        <div className="flex gap-6 text-xs text-slate-400">
          <span>Difficulty: {detail.opportunity.difficulty.toUpperCase()}</span>
          <span>Estimate: {detail.opportunity.estimatedTimeHours} hrs</span>
          {detail.opportunity.estimatedCost !== null && (
            <span>Budget: ${detail.opportunity.estimatedCost}</span>
          )}
        </div>
        <div className="flex flex-wrap gap-3 text-sm">
          <span className="rounded-full border border-primary-500/40 bg-primary-600/20 px-4 py-1 text-primary-200">
            Score {detail.score.toFixed(1)}
          </span>
          <span className="rounded-full border border-emerald-500/40 bg-emerald-600/20 px-4 py-1 text-emerald-200">
            Return on Effort {detail.returnOnEffort.toFixed(1)}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
        <h2 className="text-lg font-semibold text-slate-100">Opportunity Fit Report</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-3">
            <div>
              <span className="text-xs uppercase tracking-wide text-slate-400">Interest Alignment</span>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-primary-500"
                  style={{ width: `${Math.min(100, Math.max(0, Math.round(detail.fitReport.interestAlignmentScore * 100)))}%` }}
                />
              </div>
              <span className="mt-1 inline-block text-xs text-slate-500">
                {Math.round(detail.fitReport.interestAlignmentScore * 100)}% alignment with your stated interests
              </span>
            </div>
            <div>
              <span className="text-xs uppercase tracking-wide text-slate-400">Skills Matched</span>
              <div className="mt-2 flex flex-wrap gap-2">
                {detail.fitReport.skillsMatched.length === 0 && (
                  <span className="rounded-full border border-slate-700 bg-slate-800/70 px-3 py-1 text-xs text-slate-300">
                    No direct matches detected yet
                  </span>
                )}
                {detail.fitReport.skillsMatched.map((skill) => (
                  <span
                    key={skill}
                    className="rounded-full border border-emerald-400/40 bg-emerald-900/20 px-3 py-1 text-xs text-emerald-200"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-3">
            <span className="text-xs uppercase tracking-wide text-slate-400">Skills Gap Analysis</span>
            <div className="flex flex-wrap gap-2">
              {detail.fitReport.missingSkills.length === 0 && (
                <span className="rounded-full border border-emerald-400/40 bg-emerald-900/20 px-3 py-1 text-xs text-emerald-200">
                  No gaps detected — you are ready to execute
                </span>
              )}
              {detail.fitReport.missingSkills.map((skill) => (
                <span
                  key={skill}
                  className="rounded-full border border-rose-500/40 bg-rose-900/20 px-3 py-1 text-xs text-rose-200"
                >
                  {skill}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <h2 className="text-lg font-semibold text-slate-100">Playbook Overview</h2>
        <p className="text-sm text-slate-400">{detail.playbook.summary}</p>
        <div className="flex flex-col gap-4">
          {detail.steps.map((step) => (
            <div key={step.id}>
              <PlaybookStep step={step} />
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-indigo-500/40 bg-indigo-900/20 p-6">
        <div className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold text-indigo-100">Generate Multi-Agent Workflow</h2>
          <p className="text-sm text-indigo-100/80">
            Spin up collaborative agent segments, shared deliverables, and handoff timelines tailored to this opportunity.
          </p>
        </div>
        {multiAgentError && (
          <p className="mt-3 text-xs text-rose-300">{multiAgentError}</p>
        )}
        <button
          type="button"
          onClick={handleGenerateMultiAgent}
          disabled={multiAgentLoading}
          className="mt-4 inline-flex items-center justify-center rounded-full border border-indigo-400/60 bg-indigo-500/70 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {multiAgentLoading ? "Generating…" : "Generate Multi-Agent Workflow"}
        </button>
      </div>

        <div className="rounded-2xl border border-amber-500/30 bg-amber-900/20 p-6">
          <h2 className="text-lg font-semibold text-amber-100">Affiliate Ready Plays</h2>
          <p className="mt-1 text-sm text-amber-100/80">
            Plug these partner offers directly into your activation plan to capture revenue alongside execution.
          </p>
          <ul className="mt-4 space-y-3 text-sm text-amber-50">
            {affiliateLinks.length === 0 && (
              <li className="rounded-md border border-amber-500/30 bg-amber-900/30 px-4 py-3 text-amber-100/70">
                No affiliate hooks yet. Run the market ingestion to auto-wire monetized assets.
              </li>
            )}
            {affiliateLinks.map((link) => (
              <li
                key={link.id}
                className="flex flex-col gap-1 rounded-md border border-amber-500/40 bg-amber-900/40 px-4 py-3"
              >
                <span className="text-sm font-semibold text-amber-100">{link.source}</span>
                <span className="text-xs text-amber-100/70">Commission {link.commissionRate.toFixed(2)}%</span>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-amber-200 underline-offset-4 hover:underline"
                >
                  {link.url}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <ProFeature feature="Downloadable Playbooks" userId={userId}>
          <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/40 p-6">
            <div>
              <h2 className="text-lg font-semibold text-slate-100">Download Playbook</h2>
              <p className="text-sm text-slate-400">
                Export the full playbook and step-by-step execution plan for your personal vault.
              </p>
            </div>
            <button
              type="button"
              className="self-start rounded-full bg-slate-100 px-5 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-200"
              onClick={handleDownloadPlaybook}
            >
              Download JSON
            </button>
          </div>
        </ProFeature>

      <form
        className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900/30 p-6"
        onSubmit={handleSubmit}
      >
        <h3 className="text-lg font-semibold text-slate-100">Feedback Loop</h3>
        <div className="flex flex-col gap-2 text-sm">
          <label className="text-xs uppercase tracking-wide text-slate-400">
            Rating
          </label>
          <select
            className="w-32 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-sm text-slate-100"
            value={rating}
            onChange={(event: ChangeEvent<HTMLSelectElement>) =>
              setRating(Number(event.target.value))}
          >
            {[1, 2, 3, 4, 5].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2 text-sm">
          <label className="text-xs uppercase tracking-wide text-slate-400">
            Feedback
          </label>
          <textarea
            className="h-28 rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-sm text-slate-100 focus:border-primary-500 focus:outline-none"
            placeholder="What worked well? What needs iteration?"
            value={feedback}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) =>
              setFeedback(event.target.value)}
          />
        </div>
        {feedbackMessage && (
          <p className="text-xs text-slate-400">{feedbackMessage}</p>
        )}
        <button
          type="submit"
          className="self-start rounded-full bg-primary-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-primary-500 disabled:cursor-not-allowed disabled:bg-slate-700"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Saving..." : "Submit Feedback"}
        </button>
      </form>
    </div>
  );
};

export default OpportunityPage;
