"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import CreatorCard from "../../components/CreatorCard";
import {
  fetchSocialFeedSnapshot,
  toggleFollowCreator,
  type SocialFeedSnapshot,
} from "../../lib/api";
import { getStoredUserId } from "../../lib/user";

const SocialPage = () => {
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<SocialFeedSnapshot | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setViewerId(getStoredUserId());
  }, []);

  useEffect(() => {
    const load = async () => {
      if (!viewerId) {
        setLoading(false);
        setSnapshot(null);
        return;
      }

      setLoading(true);
      setError(null);
      try {
        const data = await fetchSocialFeedSnapshot(viewerId);
        setSnapshot(data);
      } catch (loadError) {
        setError((loadError as Error).message);
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, [viewerId]);

  const refresh = async () => {
    if (!viewerId) {
      return;
    }
    try {
      const data = await fetchSocialFeedSnapshot(viewerId);
      setSnapshot(data);
    } catch (refreshError) {
      console.error("Failed to refresh social feed", refreshError);
    }
  };

  const handleToggleFollow = async (targetUserId: string) => {
    if (!viewerId) {
      return;
    }
    try {
      setProcessing((prev) => ({ ...prev, [targetUserId]: true }));
      await toggleFollowCreator(targetUserId, viewerId);
      await refresh();
    } catch (toggleError) {
      console.error("Failed to toggle follow", toggleError);
    } finally {
      setProcessing((prev) => ({ ...prev, [targetUserId]: false }));
    }
  };

  if (!viewerId) {
    return (
      <div className="px-4 py-10 text-slate-300">
        <div className="rounded-2xl border border-slate-800/60 bg-slate-900/40 p-6">
          Sign in to activate the social graph and follow community creators.
        </div>
      </div>
    );
  }

  if (loading) {
    return <div className="px-4 py-10 text-slate-400">Loading your social graph…</div>;
  }

  if (error || !snapshot) {
    return (
      <div className="px-4 py-10">
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/20 p-6 text-rose-100">
          {error ?? "Unable to load social feed."}
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-6 px-4 py-8 text-slate-100 lg:grid-cols-[1.2fr_1fr]">
      <div className="flex flex-col gap-6">
        <section className="rounded-2xl border border-slate-800/60 bg-slate-900/40 p-6">
          <header className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-50">People You Follow</h2>
            <span className="text-xs uppercase tracking-wide text-slate-500">{snapshot.followingCreators.length}</span>
          </header>
          <div className="mt-4 flex flex-col gap-4">
            {snapshot.followingCreators.length === 0 && (
              <p className="text-sm text-slate-400">Follow creators to build your social flywheel.</p>
            )}
            {snapshot.followingCreators.map((creator) => (
              <CreatorCard
                key={creator.userId}
                name={creator.profile?.name ?? "Community Creator"}
                headline={creator.ext?.headline}
                avatarUrl={creator.ext?.avatarUrl ?? null}
                followerCount={creator.followerCount}
                isFollowing
                disabled={processing[creator.userId]}
                onToggleFollow={() => handleToggleFollow(creator.userId)}
              />
            ))}
          </div>
        </section>
        <section className="rounded-2xl border border-slate-800/60 bg-slate-900/40 p-6">
          <header className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-50">Recommended Creators</h2>
            <span className="text-xs uppercase tracking-wide text-slate-500">{snapshot.recommendedCreators.length}</span>
          </header>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {snapshot.recommendedCreators.length === 0 && (
              <p className="text-sm text-slate-400">You are already following the top creators. Check back soon for more recommendations.</p>
            )}
            {snapshot.recommendedCreators.map((listing) => (
              <div key={listing.opportunity.id} className="flex flex-col gap-3 rounded-xl border border-slate-800/60 bg-slate-900/40 p-4">
                <CreatorCard
                  name={listing.creator?.name ?? "Community Creator"}
                  headline={listing.creatorProfile?.headline}
                  avatarUrl={listing.creatorProfile?.avatarUrl ?? null}
                  followerCount={listing.followerCount}
                  isFollowing={listing.isFollowing}
                  disabled={processing[listing.opportunity.userId]}
                  onToggleFollow={() => handleToggleFollow(listing.opportunity.userId)}
                  className="border-none bg-transparent p-0"
                />
                <p className="text-xs text-slate-400 line-clamp-3">{listing.opportunity.description}</p>
                <Link
                  href={`/community/${listing.opportunity.id}`}
                  className="text-xs font-semibold uppercase tracking-wide text-primary-300 hover:text-primary-200"
                >
                  View Opportunity →
                </Link>
              </div>
            ))}
          </div>
        </section>
        <section className="rounded-2xl border border-slate-800/60 bg-slate-900/40 p-6">
          <h2 className="text-lg font-semibold text-slate-50">Top Contributors</h2>
          <div className="mt-4 grid gap-3">
            {snapshot.topContributors.map((contributor) => (
              <div
                key={contributor.userId}
                className="flex items-center justify-between rounded-xl border border-slate-800/60 bg-slate-900/40 px-4 py-3 text-xs uppercase tracking-wide text-slate-400"
              >
                <div className="flex flex-col text-slate-200">
                  <span>Creator {contributor.userId.slice(0, 6)}</span>
                  <span className="text-[11px] text-slate-500">{contributor.opportunityCount} opportunities</span>
                </div>
                <span className="text-slate-300">{contributor.followerCount} followers</span>
              </div>
            ))}
            {snapshot.topContributors.length === 0 && <p className="text-sm text-slate-400">Community metrics will populate as opportunities are published.</p>}
          </div>
        </section>
      </div>

      <div className="flex flex-col gap-6">
        <section className="rounded-2xl border border-slate-800/60 bg-slate-900/40 p-6">
          <h2 className="text-lg font-semibold text-slate-50">Activity Feed</h2>
          <ul className="mt-4 space-y-3 text-sm text-slate-300">
            {snapshot.activity.length === 0 && <li className="text-slate-500">Community activity will appear here.
            </li>}
            {snapshot.activity.map((event) => (
              <li key={event.id} className="rounded-xl border border-slate-800/60 bg-slate-900/50 p-4">
                <div className="flex items-center justify-between text-xs uppercase tracking-wide text-slate-500">
                  <span>{event.type === "review" ? "Review" : "Opportunity"}</span>
                  <span>{new Date(event.timestamp).toLocaleString()}</span>
                </div>
                <p className="mt-2 text-sm text-slate-200">{event.message}</p>
                {event.opportunityId && (
                  <Link
                    href={`/community/${event.opportunityId}`}
                    className="mt-2 inline-block text-xs font-semibold uppercase tracking-wide text-primary-300 hover:text-primary-200"
                  >
                    View Opportunity →
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </section>
        <section className="rounded-2xl border border-slate-800/60 bg-slate-900/40 p-6">
          <h2 className="text-lg font-semibold text-slate-50">New Community Opportunities</h2>
          <div className="mt-4 flex flex-col gap-3">
            {snapshot.newCommunity.map((listing) => (
              <Link
                key={listing.opportunity.id}
                href={`/community/${listing.opportunity.id}`}
                className="rounded-xl border border-slate-800/60 bg-slate-900/50 p-4 text-sm text-slate-300 hover:border-primary-500/60 hover:text-primary-100"
              >
                <span className="block text-xs uppercase tracking-wide text-slate-500">
                  {listing.creator?.name ?? "Community Creator"}
                </span>
                <span className="text-slate-100">{listing.opportunity.title}</span>
              </Link>
            ))}
            {snapshot.newCommunity.length === 0 && <p className="text-sm text-slate-400">The community hasn’t launched new opportunities yet.</p>}
          </div>
        </section>
        <section className="rounded-2xl border border-slate-800/60 bg-slate-900/40 p-6">
          <h2 className="text-lg font-semibold text-slate-50">High Rated Reviews</h2>
          <div className="mt-4 flex flex-col gap-3 text-sm text-slate-300">
            {snapshot.highRatedReviews.map((review) => (
              <div key={review.id} className="rounded-xl border border-slate-800/60 bg-slate-900/50 p-4">
                <div className="flex items-center justify-between text-xs uppercase tracking-wide text-slate-500">
                  <span>{review.userId.slice(0, 6)}</span>
                  <span>{review.rating} ★</span>
                </div>
                {review.comment && <p className="mt-2 text-sm text-slate-200">{review.comment}</p>}
                <Link
                  href={`/community/${review.opportunityId}`}
                  className="mt-2 inline-block text-xs font-semibold uppercase tracking-wide text-primary-300 hover:text-primary-200"
                >
                  View Opportunity →
                </Link>
              </div>
            ))}
            {snapshot.highRatedReviews.length === 0 && <p className="text-sm text-slate-400">Top reviews will surface here shortly.</p>}
          </div>
        </section>
        <section className="rounded-2xl border border-slate-800/60 bg-slate-900/40 p-6">
          <h2 className="text-lg font-semibold text-slate-50">From Creators You Follow</h2>
          <div className="mt-4 flex flex-col gap-3">
            {snapshot.fromFollowing.map((listing) => (
              <Link
                key={listing.opportunity.id}
                href={`/community/${listing.opportunity.id}`}
                className="rounded-xl border border-slate-800/60 bg-slate-900/50 p-4 text-sm text-slate-300 hover:border-primary-500/60 hover:text-primary-100"
              >
                <span className="block text-xs uppercase tracking-wide text-slate-500">
                  {listing.creator?.name ?? "Creator"}
                </span>
                <span className="text-slate-100">{listing.opportunity.title}</span>
              </Link>
            ))}
            {snapshot.fromFollowing.length === 0 && <p className="text-sm text-slate-400">Follow creators to receive personalized drops.</p>}
          </div>
        </section>
      </div>
    </div>
  );
};

export default SocialPage;
