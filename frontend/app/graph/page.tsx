"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import OpportunityGraph from "../../components/OpportunityGraph";
import ProFeature from "../../components/ProFeature";
import { fetchOpportunityGraph, type OpportunityGraph as OpportunityGraphData } from "../../lib/api";
import { getStoredUserId } from "../../lib/user";

const GraphPage = () => {
  const router = useRouter();
  const [graph, setGraph] = useState<OpportunityGraphData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const userId = getStoredUserId();
    if (!userId) {
      router.push("/login");
      return;
    }

    const load = async () => {
      try {
        const data = await fetchOpportunityGraph(userId);
        setGraph(data);
      } catch (loadError) {
        setError((loadError as Error).message);
      } finally {
        setIsLoading(false);
      }
    };

    load();
  }, [router]);

  if (isLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-slate-400">
        Building your opportunity map...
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

  if (!graph || graph.nodes.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-slate-700 bg-slate-900/20 p-8 text-center text-slate-300">
        <p>Your opportunity graph is still warming up. Generate opportunities from the dashboard to bring it to life.</p>
        <Link
          href="/dashboard"
          className="rounded-full bg-slate-800 px-4 py-2 text-sm font-semibold text-slate-100 hover:bg-slate-700"
        >
          Back to radar
        </Link>
      </div>
    );
  }

  const content = (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold text-slate-50">Opportunity Map</h1>
        <p className="text-sm text-slate-400">
          Explore how your skills connect to the highest leverage opportunities across the platform.
        </p>
      </div>
      <OpportunityGraph graph={graph} />
      <div className="flex justify-end">
        <Link
          href="/dashboard"
          className="rounded-full border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
        >
          Return to dashboard
        </Link>
      </div>
    </div>
  );

  return <ProFeature feature="Opportunity Graph Access">{content}</ProFeature>;
};

export default GraphPage;
