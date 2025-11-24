"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import CreatorCard from "../../components/CreatorCard";
import {
  fetchCommunityOpportunities,
  toggleFollowCreator,
  type CommunityOpportunityListing,
  fetchDiscoveryPulse,
  type DiscoveryPulse,
} from "../../lib/api";
import { getStoredUserId } from "../../lib/user";

const FILTERS: Array<{ key: "trending" | "new" | "top-rated"; label: string }> = [
  { key: "trending", label: "Trending" },
  { key: "new", label: "New" },
  { key: "top-rated", label: "Top" },
];

const CommunityPage = () => {
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [filter, setFilter] = useState<"trending" | "new" | "top-rated">("trending");
  const [listings, setListings] = useState<CommunityOpportunityListing[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [updating, setUpdating] = useState<Record<string, boolean>>({});
  const [discoveryPulse, setDiscoveryPulse] = useState<DiscoveryPulse | null>(null);

  useEffect(() => {
    setViewerId(getStoredUserId());
  }, []);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [opportunities, pulse] = await Promise.all([
          fetchCommunityOpportunities({ filter, viewerId: viewerId ?? undefined }),
          fetchDiscoveryPulse().catch((pulseError) => {
            console.warn("Failed to load discovery pulse", pulseError);
            return null;
          }),
        ]);
        setListings(opportunities);
        if (pulse) {
          setDiscoveryPulse(pulse);
        }
      } catch (loadError) {
        setError((loadError as Error).message);
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, [filter, viewerId]);

  const handleToggleFollow = async (creatorId: string) => {
    if (!viewerId) {
      return;
    }

    try {
      setUpdating((prev) => ({ ...prev, [creatorId]: true }));
      const result = await toggleFollowCreator(creatorId, viewerId);
      setListings((prev) =>
        prev.map((listing) =>
          listing.opportunity.userId === creatorId
            ? {
                ...listing,
                followerCount: result.followerCount,
                isFollowing: result.isFollowing,
              }
            : listing
        )
      );
    } catch (toggleError) {
      console.error("Failed to toggle follow", toggleError);
    } finally {
      setUpdating((prev) => ({ ...prev, [creatorId]: false }));
    }
  };

  const headline = useMemo(() => {
    switch (filter) {
      case "new":
        return "Latest Playbooks from the Community";
      case "top-rated":
        return "Top Rated Community Opportunities";
      default:
        return "Trending Community Opportunities";
    }
  }, [filter]);

  const discoverySummary = useMemo(() => {
    if (!discoveryPulse) {
      return null;
    }
    return {
      trendingTags: discoveryPulse.trendingTags.slice(0, 6),
      leaders: discoveryPulse.creatorRank.slice(0, 3),
    };
  }, [discoveryPulse]);

  return (
    <div className="flex flex-col gap-8 px-4 py-8 text-slate-100">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold text-slate-50">Community Marketplace</h1>
        <p className="text-sm text-slate-400">
          Discover opportunities launched by fellow operators. Tap into the collective flywheel and follow top creators.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {FILTERS.map((entry) => (
            <button
              key={entry.key}
              type="button"
              onClick={() => setFilter(entry.key)}
              className={clsx(
                "rounded-full px-4 py-1.5 text-xs font-semibold uppercase tracking-wide",
                filter === entry.key
                  ? "border border-primary-500/70 bg-primary-700/70 text-white"
                  : "border border-slate-700/60 bg-slate-900/50 text-slate-300 hover:bg-slate-900/70"
              )}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </header>

      {discoverySummary && (
        <section className="rounded-2xl border border-indigo-500/40 bg-indigo-950/20 p-6">
          <h2 className="text-sm font-semibold uppercase tracking-[0.25rem] text-indigo-200">Discovery Pulse</h2>
          <p className="mt-2 text-xs text-indigo-100/80">Live snapshot of the community flywheel.</p>
          <div className="mt-4 flex flex-wrap gap-4">
            <div className="flex flex-col gap-2 rounded-xl border border-indigo-500/40 bg-indigo-900/30 p-4 text-xs text-indigo-100">
              <span className="text-[10px] uppercase tracking-wide text-indigo-200/70">Top Creators</span>
              {discoverySummary.leaders.map((leader, index) => (
                <span key={leader.userId} className="flex items-center justify-between gap-3">
                  <span>Creator {index + 1}</span>
                  <span className="text-indigo-300">{leader.score.toFixed(1)}</span>
                </span>
              ))}
              {discoverySummary.leaders.length === 0 && <span className="text-indigo-300/70">Waiting for data…</span>}
            </div>
            <div className="flex flex-wrap gap-2">
              {discoverySummary.trendingTags.map((tag) => (
                <span key={tag} className="rounded-full border border-indigo-400/40 bg-indigo-800/40 px-3 py-1 text-[11px] uppercase tracking-wide text-indigo-200/80">
                  {tag}
                </span>
              ))}
              {discoverySummary.trendingTags.length === 0 && <span className="text-sm text-indigo-200/60">Tags will surface as community activity grows.</span>}
            </div>
          </div>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-xl font-semibold text-slate-50">{headline}</h2>
        {error && <div className="rounded-lg border border-rose-500/50 bg-rose-900/30 p-4 text-sm text-rose-100">{error}</div>}
        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-64 animate-pulse rounded-2xl border border-slate-800/60 bg-slate-900/40" />
            ))}
          </div>
        ) : listings.length === 0 ? (
          <div className="rounded-2xl border border-slate-800/60 bg-slate-900/40 p-6 text-sm text-slate-300">
            No community opportunities yet. Be the first to publish and kick off the flywheel.
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {listings.map((listing) => (
              <div key={listing.opportunity.id} className="flex flex-col gap-4 rounded-2xl border border-slate-800/60 bg-slate-900/40 p-5">
                <CreatorCard
                  name={listing.creator?.name ?? "Community Creator"}
                  headline={listing.creatorProfile?.headline}
                  avatarUrl={listing.creatorProfile?.avatarUrl ?? null}
                  followerCount={listing.followerCount}
                  isFollowing={listing.isFollowing}
                  onToggleFollow={() => handleToggleFollow(listing.opportunity.userId)}
                  disabled={!viewerId}
                  className="border-none bg-transparent p-0"
                />
                <div className="flex items-center justify-between text-xs uppercase tracking-wide text-slate-400">
                  <span className="flex items-center gap-2">
                    <span className="rounded-full border border-amber-400/40 bg-amber-900/30 px-3 py-1 text-amber-200">
                      {(listing.opportunity.averageRating ?? 0).toFixed(1)} ★
                    </span>
                    <span>{listing.opportunity.reviewCount ?? 0} reviews</span>
                  </span>
                  {listing.opportunity.roi !== null && (
                    <span className="rounded-full border border-emerald-400/40 bg-emerald-900/30 px-3 py-1 text-emerald-200">
                      ROI {listing.opportunity.roi?.toFixed(1)}
                    </span>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <h3 className="text-lg font-semibold text-slate-100">{listing.opportunity.title}</h3>
                  <p className="line-clamp-3 text-sm text-slate-400">{listing.opportunity.description}</p>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] uppercase tracking-wide text-slate-400">
                  {listing.opportunity.skills.slice(0, 4).map((skill) => (
                    <span key={skill} className="rounded-full border border-slate-700/60 bg-slate-800/40 px-3 py-1 text-slate-200">
                      {skill}
                    </span>
                  ))}
                  {listing.opportunity.skills.length === 0 && <span className="text-slate-500">Skills pending</span>}
                </div>
                <div className="flex flex-col gap-3 text-sm text-slate-300">
                  <div className="flex items-center justify-between">
                    <span className="text-xs uppercase tracking-wide text-slate-500">Difficulty</span>
                    <span>{listing.opportunity.difficulty ?? "-"}</span>
                  </div>
                  <div className="flex flex-col gap-1 text-xs text-slate-400">
                    {listing.opportunity.steps.slice(0, 3).map((step, index) => (
                      <span key={index} className="line-clamp-1">
                        {index + 1}. {step}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="mt-auto flex items-center justify-between gap-3">
                  <Link
                    href={`/community/${listing.opportunity.id}`}
                    className="rounded-full border border-primary-500/70 bg-primary-700/70 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white hover:bg-primary-600/70"
                  >
                    View Details
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleToggleFollow(listing.opportunity.userId)}
                    disabled={!viewerId || updating[listing.opportunity.userId]}
                    className={clsx(
                      "rounded-full border px-4 py-2 text-xs font-semibold uppercase tracking-wide",
                      listing.isFollowing
                        ? "border-slate-700/60 bg-slate-900/60 text-slate-200"
                        : "border-indigo-500/70 bg-indigo-700/70 text-white",
                      (!viewerId || updating[listing.opportunity.userId]) && "opacity-50 cursor-not-allowed"
                    )}
                  >
                    {updating[listing.opportunity.userId]
                      ? "…"
                      : listing.isFollowing
                      ? "Following"
                      : "Follow Creator"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

export default CommunityPage;
