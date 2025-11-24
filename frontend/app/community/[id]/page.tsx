"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { clsx } from "clsx";
import CreatorCard from "../../../components/CreatorCard";
import {
  fetchCommunityOpportunityDetail,
  reviewCommunityOpportunity,
  toggleFollowCreator,
  runOpportunityAgent,
  fetchAgentJob,
  runMultiAgentWorkflow,
  type CommunityOpportunityDetail,
  type OpportunityReview,
  type AgentJobDetail,
} from "../../../lib/api";
import { getStoredUserId } from "../../../lib/user";

const CommunityOpportunityDetailPage = () => {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const opportunityId = params?.id ?? "";

  const [viewerId, setViewerId] = useState<string | null>(null);
  const [detail, setDetail] = useState<CommunityOpportunityDetail | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmittingReview, setIsSubmittingReview] = useState<boolean>(false);
  const [rating, setRating] = useState<number>(5);
  const [comment, setComment] = useState<string>("");
  const [followProcessing, setFollowProcessing] = useState<boolean>(false);
  const [agentDetail, setAgentDetail] = useState<AgentJobDetail | null>(null);
  const [agentError, setAgentError] = useState<string | null>(null);
  const [agentRunning, setAgentRunning] = useState<boolean>(false);
  const [multiAgentError, setMultiAgentError] = useState<string | null>(null);
  const [multiAgentLoading, setMultiAgentLoading] = useState<boolean>(false);

  useEffect(() => {
    setViewerId(getStoredUserId());
  }, []);

  useEffect(() => {
    const load = async () => {
      if (!opportunityId) {
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const response = await fetchCommunityOpportunityDetail(opportunityId, getStoredUserId() ?? undefined);
        setDetail(response);
      } catch (loadError) {
        setError((loadError as Error).message);
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, [opportunityId]);

  const reviewHistory = useMemo(() => detail?.reviews ?? [], [detail]);

  const handleFollow = async () => {
    if (!viewerId || !detail) {
      return;
    }
    try {
      setFollowProcessing(true);
      const result = await toggleFollowCreator(detail.opportunity.userId, viewerId);
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              followerCount: result.followerCount,
              isFollowing: result.isFollowing,
            }
          : prev
      );
    } catch (toggleError) {
      console.error("Failed to toggle follow", toggleError);
    } finally {
      setFollowProcessing(false);
    }
  };

  const handleReviewSubmit = async () => {
    if (!viewerId || !detail) {
      return;
    }
    try {
      setIsSubmittingReview(true);
      const result = await reviewCommunityOpportunity(opportunityId, {
        userId: viewerId,
        rating,
        comment,
      });
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              opportunity: result.opportunity ?? prev.opportunity,
              viewerReview: result.review,
              reviews: [result.review, ...prev.reviews.filter((review) => review.id !== result.review.id)],
            }
          : prev
      );
      setComment("");
      router.refresh();
    } catch (submitError) {
      console.error("Failed to submit review", submitError);
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const handleRunAgent = async () => {
    if (!viewerId || !detail) {
      setAgentError("Login required to run the agent");
      return;
    }

    try {
      setAgentRunning(true);
      setAgentError(null);
      const response = await runOpportunityAgent({
        userId: viewerId,
        communityOpportunityId: detail.opportunity.id,
      });
      setAgentDetail(response);
    } catch (runError) {
      setAgentError((runError as Error).message);
    } finally {
      setAgentRunning(false);
    }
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
      const plan = await runMultiAgentWorkflow(detail.opportunity.id, {
        userId: currentUserId,
        community: true,
      });
      sessionStorage.setItem(`multi-agent-plan-${plan.planId}`, JSON.stringify(plan));
      router.push(`/agents/multi?id=${encodeURIComponent(plan.planId)}`);
    } catch (workflowError) {
      setMultiAgentError((workflowError as Error).message);
    } finally {
      setMultiAgentLoading(false);
    }
  };

  useEffect(() => {
    if (!agentDetail) {
      return;
    }

    const { job } = agentDetail;
    if (!job || ["success", "failed", "canceled"].includes(job.status)) {
      return;
    }

    const interval = window.setInterval(async () => {
      try {
        const next = await fetchAgentJob(job.id);
        setAgentDetail(next);
      } catch (pollError) {
        console.error("Agent polling failed", pollError);
      }
    }, 2000);

    return () => {
      window.clearInterval(interval);
    };
  }, [agentDetail]);

  const averageRating = detail?.opportunity.averageRating ?? 0;
  const reviewCount = detail?.opportunity.reviewCount ?? reviewHistory.length;

  if (loading) {
    return <div className="px-4 py-10 text-slate-400">Loading community opportunity...</div>;
  }

  if (error || !detail) {
    return (
      <div className="px-4 py-10">
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/20 p-6 text-rose-100">
          {error ?? "Community opportunity not found."}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 px-4 py-8 text-slate-100">
      <div className="flex flex-col gap-2">
        <Link href="/community" className="text-xs uppercase tracking-[0.3em] text-slate-500 hover:text-slate-300">
          ← Back to Community Marketplace
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold text-slate-50">{detail.opportunity.title}</h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-400">{detail.opportunity.description}</p>
          </div>
          <div className="flex items-center gap-3 text-xs uppercase tracking-wide text-slate-400">
            <span className="rounded-full border border-amber-400/40 bg-amber-900/30 px-3 py-1 text-amber-200">
              {averageRating.toFixed(1)} ★
            </span>
            <span>{reviewCount} reviews</span>
            {detail.opportunity.roi !== null && (
              <span className="rounded-full border border-emerald-400/40 bg-emerald-900/30 px-3 py-1 text-emerald-200">
                ROI {detail.opportunity.roi?.toFixed(1)}
              </span>
            )}
            {detail.opportunity.difficulty !== null && (
              <span className="rounded-full border border-slate-700/60 bg-slate-900/60 px-3 py-1 text-slate-200">
                Difficulty {detail.opportunity.difficulty}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-6">
          <section className="rounded-2xl border border-slate-800/60 bg-slate-900/40 p-6">
            <h2 className="text-lg font-semibold text-slate-50">Execution Steps</h2>
            <ol className="mt-4 flex list-decimal flex-col gap-3 pl-5 text-sm text-slate-300">
              {detail.opportunity.steps.map((step, index) => (
                <li key={index} className="marker:text-primary-400">
                  {step}
                </li>
              ))}
            </ol>
          </section>
          <section className="rounded-2xl border border-slate-800/60 bg-slate-900/40 p-6">
            <h2 className="text-lg font-semibold text-slate-50">Skill & Tag Stack</h2>
            <div className="mt-4 flex flex-wrap gap-2">
              {detail.opportunity.skills.map((skill) => (
                <span
                  key={skill}
                  className="rounded-full border border-slate-700/60 bg-slate-800/40 px-3 py-1 text-xs uppercase tracking-wide text-slate-200"
                >
                  {skill}
                </span>
              ))}
              {detail.opportunity.skills.length === 0 && <span className="text-sm text-slate-500">Skills will populate as the creator adds metadata.</span>}
            </div>
          </section>
          <section className="rounded-2xl border border-slate-800/60 bg-slate-900/40 p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-50">Community Reviews</h2>
              {viewerId && (
                <button
                  type="button"
                  onClick={() => router.push(`#review-form`)}
                  className="rounded-full border border-primary-500/70 bg-primary-700/70 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white"
                >
                  Leave Review
                </button>
              )}
            </div>
            <div className="mt-4 flex flex-col gap-3">
              {reviewHistory.length === 0 && <p className="text-sm text-slate-400">No reviews yet. Share the first insight.</p>}
              {reviewHistory.map((review) => (
                <article key={review.id} className="rounded-xl border border-slate-800/60 bg-slate-900/60 p-4 text-sm text-slate-300">
                  <header className="flex items-center justify-between text-xs uppercase tracking-wide text-slate-500">
                    <span>{review.userId.slice(0, 8)}</span>
                    <span>{(review.rating ?? 0).toFixed(1)} ★</span>
                  </header>
                  {review.comment && <p className="mt-2 text-sm text-slate-300">{review.comment}</p>}
                  <span className="mt-2 block text-[11px] uppercase tracking-wide text-slate-500">
                    {review.createdAt ? new Date(review.createdAt).toLocaleString() : "Recently"}
                  </span>
                </article>
              ))}
            </div>
            {viewerId && (
              <div id="review-form" className="mt-6 rounded-xl border border-slate-800/60 bg-slate-900/60 p-4">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-200">Share Your Review</h3>
                <div className="mt-4 flex flex-col gap-3">
                  <label className="flex flex-col gap-1 text-xs uppercase tracking-wide text-slate-500">
                    Rating
                    <select
                      value={rating}
                      onChange={(event) => setRating(Number.parseInt(event.target.value, 10))}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
                    >
                      {[5, 4, 3, 2, 1].map((value) => (
                        <option key={value} value={value}>
                          {value} Stars
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-xs uppercase tracking-wide text-slate-500">
                    Comment
                    <textarea
                      value={comment}
                      onChange={(event) => setComment(event.target.value)}
                      rows={4}
                      placeholder="What worked? What would you improve?"
                      className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleReviewSubmit}
                    disabled={isSubmittingReview}
                    className={clsx(
                      "self-start rounded-full border border-primary-500/70 bg-primary-700/70 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white",
                      isSubmittingReview && "opacity-50"
                    )}
                  >
                    {isSubmittingReview ? "Submitting…" : "Publish Review"}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
        <aside className="flex flex-col gap-6">
          <div className="rounded-2xl border border-slate-800/60 bg-slate-900/40 p-6">
            <h2 className="text-lg font-semibold text-slate-50">Creator Profile</h2>
            <div className="mt-4">
              <CreatorCard
                name={detail.creator?.name ?? "Community Creator"}
                headline={detail.creatorProfile?.headline}
                avatarUrl={detail.creatorProfile?.avatarUrl ?? null}
                followerCount={detail.followerCount}
                isFollowing={detail.isFollowing}
                onToggleFollow={handleFollow}
                disabled={!viewerId}
              />
            </div>
            <p className="mt-4 text-sm text-slate-400">
              Bio: {detail.creatorProfile?.bio ?? "This creator hasn’t shared a bio yet."}
            </p>
            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={handleFollow}
                disabled={!viewerId || followProcessing}
                className={clsx(
                  "rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-wide",
                  detail.isFollowing
                    ? "border-slate-700/60 bg-slate-900/60 text-slate-200"
                    : "border-primary-500/70 bg-primary-700/70 text-white",
                  (!viewerId || followProcessing) && "opacity-50"
                )}
              >
                {followProcessing ? "…" : detail.isFollowing ? "Following" : "Follow Creator"}
              </button>
              <button
                type="button"
                onClick={() => void handleRunAgent()}
                disabled={!viewerId || agentRunning}
                className={clsx(
                  "rounded-full border border-emerald-500/70 bg-emerald-700/70 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white",
                  (!viewerId || agentRunning) && "opacity-50"
                )}
              >
                {agentRunning ? "Running Agent…" : "Run Opportunity Agent"}
              </button>
              <button
                type="button"
                onClick={() => void handleGenerateMultiAgent()}
                disabled={!viewerId || multiAgentLoading}
                className={clsx(
                  "rounded-full border border-indigo-400/70 bg-indigo-600/70 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white",
                  (!viewerId || multiAgentLoading) && "opacity-50"
                )}
              >
                {multiAgentLoading ? "Generating Multi-Agent…" : "Generate Multi-Agent Workflow"}
              </button>
              {agentError && (
                <p className="text-xs text-red-400">{agentError}</p>
              )}
              {multiAgentError && (
                <p className="text-xs text-rose-300">{multiAgentError}</p>
              )}
              {agentDetail && (
                <div className="rounded-xl border border-slate-800/60 bg-slate-900/40 p-4 text-xs text-slate-200">
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-wide text-slate-400">
                    <span>Status</span>
                    <span>
                      {agentDetail.job.status} · {agentDetail.job.progress}%
                    </span>
                  </div>
                  <div className="mt-2">
                    <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-slate-900/60 p-3 text-[11px] text-slate-300">
                      {agentDetail.job.log || "Waiting for log output…"}
                    </pre>
                  </div>
                  {agentDetail.outputs.length > 0 && (
                    <div className="mt-3 space-y-3">
                      {agentDetail.outputs.map((output) => (
                        <div key={output.id} className="rounded-lg border border-slate-800/60 bg-slate-900/60 p-3">
                          <div className="text-[11px] uppercase tracking-wide text-emerald-400">{output.step}</div>
                          <pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-[11px] text-slate-200">
                            {JSON.stringify(output.output, null, 2)}
                          </pre>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-800/60 bg-slate-900/40 p-6 text-sm text-slate-300">
            <h2 className="text-lg font-semibold text-slate-50">Snapshot</h2>
            <ul className="mt-4 space-y-2">
              <li className="flex items-center justify-between text-xs uppercase tracking-wide text-slate-500">
                <span>Average Rating</span>
                <span>{averageRating.toFixed(1)} ★</span>
              </li>
              <li className="flex items-center justify-between text-xs uppercase tracking-wide text-slate-500">
                <span>Reviews</span>
                <span>{reviewCount}</span>
              </li>
              <li className="flex items-center justify-between text-xs uppercase tracking-wide text-slate-500">
                <span>Followers</span>
                <span>{detail.followerCount}</span>
              </li>
              <li className="flex items-center justify-between text-xs uppercase tracking-wide text-slate-500">
                <span>Steps</span>
                <span>{detail.opportunity.steps.length}</span>
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
};

export default CommunityOpportunityDetailPage;
