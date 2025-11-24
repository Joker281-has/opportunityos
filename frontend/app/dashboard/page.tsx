"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { clsx } from "clsx";
import OpportunityCard from "../../components/OpportunityCard";
import RadarFeed from "../../components/RadarFeed";
import ProFeature from "../../components/ProFeature";
import AgentRunHistory from "../../components/AgentRunHistory";
import {
  fetchOpportunityFeed,
  fetchOpportunityGraph,
  fetchSubscriptionStatus,
  fetchMarketPulse,
  fetchAffiliateLinks,
  fetchDiscoveryPulse,
  Opportunity,
  type OpportunityGraph,
  type SubscriptionSummary,
  type MarketPulseSummary,
  type AffiliateLink,
  type DiscoveryPulse,
} from "../../lib/api";
import { getStoredUserId } from "../../lib/user";

const DashboardPage = () => {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [graph, setGraph] = useState<OpportunityGraph | null>(null);
  const [subscription, setSubscription] = useState<SubscriptionSummary | null>(null);
  const [isPro, setIsPro] = useState<boolean>(false);
  const [marketPulse, setMarketPulse] = useState<MarketPulseSummary | null>(null);
  const [affiliateLinks, setAffiliateLinks] = useState<Record<string, AffiliateLink[]>>({});
  const [revenueLoading, setRevenueLoading] = useState<boolean>(true);
  const [revenueError, setRevenueError] = useState<string | null>(null);
  const [discoveryPulse, setDiscoveryPulse] = useState<DiscoveryPulse | null>(null);

  useEffect(() => {
    const storedUserId = getStoredUserId();
    if (!storedUserId) {
      router.push("/login");
      return;
    }

    setUserId(storedUserId);

    let cancelled = false;

    const loadAffiliateLinksFor = async (items: Opportunity[]): Promise<Record<string, AffiliateLink[]>> => {
      const targeted = items.slice(0, 6);
      const entries = await Promise.all(
        targeted.map(async (opportunity) => {
          try {
            const links = await fetchAffiliateLinks(opportunity.id);
            return [opportunity.id, links] as const;
          } catch (affiliateError) {
            console.warn("Failed to fetch affiliate links", affiliateError);
            return [opportunity.id, []] as const;
          }
        })
      );

      return entries.reduce<Record<string, AffiliateLink[]>>((accumulator, [id, links]) => {
        accumulator[id] = [...links];
        return accumulator;
      }, {});
    };

    const load = async () => {
      setIsLoading(true);
      setRevenueLoading(true);
      setRevenueError(null);

      try {
        const [feedData, subscriptionData] = await Promise.all([
          fetchOpportunityFeed(storedUserId),
          fetchSubscriptionStatus(storedUserId),
        ]);

        if (cancelled) {
          return;
        }

        const sorted = [...feedData].sort((a, b) => b.score - a.score);
        setOpportunities(sorted);
        setSubscription(subscriptionData);
        setIsPro(subscriptionData.status === "active");

        try {
          const [graphData, marketData, affiliateData, pulseData] = await Promise.all([
            fetchOpportunityGraph(storedUserId).catch((error) => {
              console.warn("Failed to load opportunity graph", error);
              return null;
            }),
            fetchMarketPulse().catch((error) => {
              console.warn("Failed to load market pulse", error);
              setRevenueError((error as Error).message);
              return null;
            }),
            loadAffiliateLinksFor(sorted).catch((error) => {
              console.warn("Failed to load affiliate data", error);
              setRevenueError((error as Error).message);
              return {};
            }),
            fetchDiscoveryPulse().catch((error) => {
              console.warn("Failed to load discovery pulse", error);
              return null;
            }),
          ]);

          if (cancelled) {
            return;
          }

          if (graphData) {
            setGraph(graphData);
          }
          if (marketData) {
            setMarketPulse(marketData);
          }
          setAffiliateLinks(affiliateData);
          if (pulseData) {
            setDiscoveryPulse(pulseData);
          }
        } finally {
          if (!cancelled) {
            setRevenueLoading(false);
          }
        }
      } catch (loadError) {
        if (!cancelled) {
          setError((loadError as Error).message);
          setRevenueLoading(false);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [router]);

  const leadOpportunity = opportunities[0] ?? null;

  const leadInterestPercent = useMemo(() => {
    if (!leadOpportunity) {
      return 0;
    }
    return Math.round(leadOpportunity.fitReport.interestAlignmentScore * 100);
  }, [leadOpportunity]);

  const graphInsight = useMemo(() => {
    if (!graph || !userId) {
      return null;
    }

    const skillNodes = graph.nodes.filter((node) => node.type === "skill");
    const opportunityNodes = graph.nodes.filter((node) => node.type === "opportunity");
    const skillIds = new Set(skillNodes.map((node) => node.id));
    const opportunityIds = new Set(opportunityNodes.map((node) => node.id));

    const userSkillEdges = graph.edges.filter((edge) => edge.from === userId && skillIds.has(edge.to));
    const skillToOpportunityEdges = graph.edges.filter(
      (edge) => skillIds.has(edge.from) && opportunityIds.has(edge.to)
    );

    const leveragedSkillIds = new Set<string>();
    skillToOpportunityEdges.forEach((edge) => {
      if (userSkillEdges.some((userEdge) => userEdge.to === edge.from)) {
        leveragedSkillIds.add(edge.from);
      }
    });

    const userSkillIds = new Set(userSkillEdges.map((edge) => edge.to));
    const underutilizedSkills = Array.from(userSkillIds).filter((skillId) => !leveragedSkillIds.has(skillId)).length;

    const topOpportunities = opportunityNodes
      .slice()
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, 3)
      .map((node) => ({
        id: node.id,
        label: node.label,
        score: node.score ?? 0,
      }));

    return {
      leveragedSkills: leveragedSkillIds.size,
      underutilizedSkills,
      topOpportunities,
    };
  }, [graph, userId]);

  const revenueSummary = useMemo(() => {
    const affiliatePairs = opportunities.flatMap((opportunity) => {
      const links = affiliateLinks[opportunity.id] ?? [];
      return links.map((link) => ({ opportunity, link }));
    });

    const sortedByCommission = affiliatePairs
      .slice()
      .sort((a, b) => b.link.commissionRate - a.link.commissionRate);

    const topCommission = sortedByCommission.slice(0, 3);
    const estimatedMonthly = topCommission.reduce((total, entry) => total + entry.link.commissionRate * 12, 0);
    const affiliateOpportunityCount = Object.values(affiliateLinks).filter((links) => links.length > 0).length;

    const topTag = marketPulse
      ? Object.entries(marketPulse.tagCounts)
          .sort((a, b) => b[1] - a[1])
          .map(([tag]) => tag)[0] ?? null
      : null;

    return {
      affiliateOpportunityCount,
      estimatedMonthly: Math.round(estimatedMonthly),
      topCommission,
      topTag,
    };
  }, [opportunities, affiliateLinks, marketPulse]);

  const discoverySummary = useMemo(() => {
    if (!discoveryPulse) {
      return null;
    }

    return {
      topCreators: discoveryPulse.creatorRank.slice(0, 3),
      hotOpportunities: discoveryPulse.hotOpportunities.slice(0, 3),
      trendingTags: discoveryPulse.trendingTags.slice(0, 6),
    };
  }, [discoveryPulse]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-slate-400">
        Loading your opportunity radar...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-700/50 bg-rose-950/40 p-6 text-rose-200">
        {error}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold text-slate-50">Opportunity Radar</h1>
        <p className="text-sm text-slate-400">
          Generated for your unique skill stack. Dive into a playbook to start executing.
        </p>
        {subscription?.subscription?.product && (
          <span className="text-xs uppercase tracking-[0.3em] text-slate-500">
            Current Plan · {subscription.subscription.product.name}
          </span>
        )}
      </div>
      <ProFeature feature="Advanced ROI Analytics" userId={userId} isPro={isPro}>
        <RadarFeed opportunities={opportunities} graphInsight={graphInsight} />
      </ProFeature>
      {leadOpportunity && (
        <ProFeature feature="Skill Gap Forecasting" userId={userId} isPro={isPro}>
          <div className="rounded-2xl border border-primary-700/50 bg-primary-900/20 p-6">
            <h2 className="text-sm font-semibold uppercase tracking-[0.25rem] text-primary-200">
              Why this opportunity was recommended
            </h2>
            <div className="mt-4 flex flex-col gap-4 text-sm text-primary-50/90">
              <p>
                <span className="font-semibold text-primary-100">{leadOpportunity.title}</span> rises to the top with a
                score of {leadOpportunity.score.toFixed(1)} and a return on effort of {leadOpportunity.returnOnEffort.toFixed(1)}.
              </p>
              <div className="flex flex-wrap gap-2 text-xs uppercase tracking-wide text-primary-100/70">
                {leadOpportunity.fitReport.skillsMatched.slice(0, 4).map((skill) => (
                  <span key={skill} className="rounded-full border border-primary-400/40 bg-primary-700/30 px-3 py-1">
                    {skill}
                  </span>
                ))}
                {leadOpportunity.fitReport.skillsMatched.length === 0 && (
                  <span className="rounded-full border border-primary-400/40 bg-primary-700/30 px-3 py-1">
                    No direct skill matches yet
                  </span>
                )}
              </div>
              <div className="text-xs text-primary-100/70">
                <span className="text-[10px] uppercase tracking-wide text-primary-200/70">Interest Alignment</span>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-primary-950/50">
                  <div
                    className="h-full rounded-full bg-primary-400"
                    style={{ width: `${Math.min(100, Math.max(0, leadInterestPercent))}%` }}
                  />
                </div>
                <span className="mt-1 inline-block text-[10px] uppercase tracking-wide text-primary-200/70">
                  {leadInterestPercent}% alignment with your stated interests
                </span>
              </div>
              <div className="text-xs text-primary-100/70">
                <span className="text-[10px] uppercase tracking-wide text-primary-200/70">Growth Areas</span>
                <div className="mt-1 flex flex-wrap gap-2">
                  {leadOpportunity.fitReport.missingSkills.slice(0, 4).map((skill) => (
                    <span key={skill} className="rounded-full border border-rose-400/30 bg-rose-900/30 px-3 py-1 text-rose-100/90">
                      {skill}
                    </span>
                  ))}
                  {leadOpportunity.fitReport.missingSkills.length === 0 && (
                    <span className="rounded-full border border-emerald-400/40 bg-emerald-900/30 px-3 py-1 text-emerald-100/90">
                      No gaps detected
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </ProFeature>
      )}
      <ProFeature feature="Market Intelligence Feed" userId={userId} isPro={isPro}>
        <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-6">
          <div className="flex flex-col gap-1">
            <h2 className="text-sm font-semibold uppercase tracking-[0.25rem] text-amber-200">💰 Revenue Engine</h2>
            <p className="text-xs text-amber-100/80">Affiliate monetization and market signals tuned for operators.</p>
          </div>
          {revenueLoading ? (
            <div className="mt-6 grid gap-4 md:grid-cols-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <div key={index} className="h-24 animate-pulse rounded-xl border border-dashed border-amber-500/40 bg-amber-900/20" />
              ))}
            </div>
          ) : revenueError ? (
            <div className="mt-4 rounded-lg border border-amber-500/50 bg-amber-900/40 p-4 text-sm text-amber-100">
              {revenueError}
            </div>
          ) : (
            <>
              <div className="mt-6 grid gap-4 md:grid-cols-3">
                <div className="flex flex-col gap-1 rounded-xl border border-amber-500/40 bg-amber-900/20 p-4">
                  <span className="text-[10px] uppercase tracking-wide text-amber-200/70">Affiliate Opportunities</span>
                  <span className="text-3xl font-semibold text-amber-200">{revenueSummary.affiliateOpportunityCount}</span>
                  <p className="text-xs text-amber-100/70">Opportunities already wired with commission-ready links.</p>
                </div>
                <div className="flex flex-col gap-1 rounded-xl border border-amber-500/40 bg-amber-900/20 p-4">
                  <span className="text-[10px] uppercase tracking-wide text-amber-200/70">Your Estimated Monthly Earnings</span>
                  <span className="text-3xl font-semibold text-emerald-200">
                    ${revenueSummary.estimatedMonthly.toLocaleString()}
                  </span>
                  <p className="text-xs text-amber-100/70">Projected recurring revenue based on today&apos;s top payouts.</p>
                </div>
                <div className="flex flex-col gap-1 rounded-xl border border-amber-500/40 bg-amber-900/20 p-4">
                  <span className="text-[10px] uppercase tracking-wide text-amber-200/70">Trending Market Signal</span>
                  <span className="text-3xl font-semibold text-amber-200">
                    {revenueSummary.topTag ? revenueSummary.topTag : "Pending"}
                  </span>
                  <p className="text-xs text-amber-100/70">Top tag across the last 24 hours of market ingestion.</p>
                </div>
              </div>
              <div className="mt-6 rounded-xl border border-amber-500/40 bg-amber-900/20 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-[0.2rem] text-amber-200">
                  Opportunities with Highest Commission Rate
                </h3>
                <ul className="mt-3 space-y-2 text-sm text-amber-50">
                  {revenueSummary.topCommission.length === 0 && (
                    <li className="text-amber-100/70">Ingest new market intel to surface top commission plays.</li>
                  )}
                  {revenueSummary.topCommission.map(({ opportunity, link }) => (
                    <li key={`${opportunity.id}-${link.id ?? link.url}`} className="flex items-center justify-between gap-3">
                      <span className="truncate">{opportunity.title}</span>
                      <span className="text-amber-200">{link.source} · {link.commissionRate.toFixed(2)}%</span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </div>
      </ProFeature>
      <AgentRunHistory userId={userId} />
      {discoverySummary && (
        <div className="rounded-2xl border border-indigo-500/40 bg-indigo-950/20 p-6">
          <div className="flex flex-col gap-1">
            <h2 className="text-sm font-semibold uppercase tracking-[0.25rem] text-indigo-200">🌐 Discovery Pulse</h2>
            <p className="text-xs text-indigo-100/80">Live community momentum across creators, opportunities, and tags.</p>
          </div>
          <div className="mt-6 grid gap-4 md:grid-cols-3">
            <div className="flex flex-col gap-2 rounded-xl border border-indigo-500/40 bg-indigo-900/30 p-4">
              <span className="text-[10px] uppercase tracking-wide text-indigo-200/70">Top Creators</span>
              <ul className="space-y-1 text-xs text-indigo-50">
                {discoverySummary.topCreators.map((entry, index) => (
                  <li key={entry.userId} className="flex items-center justify-between gap-2">
                    <span className="truncate">Creator {index + 1}</span>
                    <span className="text-indigo-200">Score {entry.score.toFixed(1)}</span>
                  </li>
                ))}
                {discoverySummary.topCreators.length === 0 && (
                  <li className="text-indigo-200/60">Community leaders will appear here soon.</li>
                )}
              </ul>
            </div>
            <div className="flex flex-col gap-2 rounded-xl border border-indigo-500/40 bg-indigo-900/30 p-4">
              <span className="text-[10px] uppercase tracking-wide text-indigo-200/70">Hot Opportunities</span>
              <ul className="space-y-1 text-xs text-indigo-50">
                {discoverySummary.hotOpportunities.map((entry, index) => (
                  <li key={entry.opportunityId} className="flex items-center justify-between gap-2">
                    <span className="truncate">Signal {index + 1}</span>
                    <span className="text-indigo-200">{entry.score.toFixed(1)}</span>
                  </li>
                ))}
                {discoverySummary.hotOpportunities.length === 0 && (
                  <li className="text-indigo-200/60">Community opportunities will surface here once published.</li>
                )}
              </ul>
            </div>
            <div className="flex flex-col gap-2 rounded-xl border border-indigo-500/40 bg-indigo-900/30 p-4">
              <span className="text-[10px] uppercase tracking-wide text-indigo-200/70">Trending Tags</span>
              <div className="flex flex-wrap gap-2">
                {discoverySummary.trendingTags.map((tag) => (
                  <span key={tag} className="rounded-full border border-indigo-400/40 bg-indigo-800/40 px-3 py-1 text-[11px] uppercase tracking-wide text-indigo-200/80">
                    {tag}
                  </span>
                ))}
                {discoverySummary.trendingTags.length === 0 && (
                  <span className="text-xs text-indigo-200/60">Tags appear once the community starts publishing.</span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      <div className="grid gap-6 md:grid-cols-2">
        {opportunities.map((opportunity, index) => (
          <div
            key={opportunity.id}
            className={clsx(
              "relative",
              index === 0 && "border border-primary-600/60 rounded-2xl p-0.5",
              index > 0 && index < 3 && "border border-slate-800/80 rounded-2xl p-0.5"
            )}
          >
            {index === 0 && (
              <span className="absolute left-4 top-4 inline-flex items-center rounded-full bg-primary-600 px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-white">
                Top Pick
              </span>
            )}
            <OpportunityCard opportunity={opportunity} />
          </div>
        ))}
      </div>
    </div>
  );
};

export default DashboardPage;
