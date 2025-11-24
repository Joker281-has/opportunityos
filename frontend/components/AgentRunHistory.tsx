"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { clsx } from "clsx";
import {
  fetchAgentJob,
  fetchAgentJobs,
  type AgentJobDetail,
  type AgentJobSummary,
} from "../lib/api";

const FINAL_STATUSES = new Set<AgentJobSummary["status"]>(["success", "failed", "canceled"]);

const statusLabel = (status: AgentJobSummary["status"]): string => {
  switch (status) {
    case "success":
      return "Completed";
    case "failed":
      return "Failed";
    case "running":
      return "Running";
    case "queued":
      return "Queued";
    case "canceled":
      return "Canceled";
    default:
      return status;
  }
};

const statusTone = (status: AgentJobSummary["status"]): string => {
  switch (status) {
    case "success":
      return "text-emerald-300";
    case "failed":
      return "text-rose-300";
    case "running":
      return "text-amber-300";
    case "queued":
      return "text-slate-300";
    case "canceled":
      return "text-slate-400";
    default:
      return "text-slate-300";
  }
};

const formatTimestamp = (timestamp?: string): string => {
  if (!timestamp) {
    return "Recently";
  }
  try {
    const date = new Date(timestamp);
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  } catch (error) {
    return timestamp;
  }
};

const latestLogLine = (log: string | null | undefined): string => {
  if (!log) {
    return "Awaiting execution log";
  }
  const segments = log.split("\n");
  return segments[segments.length - 1] || segments[0] || "Awaiting execution log";
};

interface AgentRunHistoryProps {
  userId: string | null;
}

const AgentRunHistory = ({ userId }: AgentRunHistoryProps) => {
  const [jobs, setJobs] = useState<AgentJobSummary[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<AgentJobDetail | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);

  const loadJobs = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!userId) {
        setJobs([]);
        setSelectedJobId(null);
        setSelectedDetail(null);
        setLoading(false);
        return;
      }

      if (options?.silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setError(null);
      }

      try {
        const response = await fetchAgentJobs(userId);
        const sorted = response
          .slice()
          .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
        setJobs(sorted);

        setSelectedJobId((current) => {
          if (current && sorted.some((job) => job.id === current)) {
            return current;
          }
          return sorted.length > 0 ? sorted[0].id : null;
        });
      } catch (loadError) {
        if (!options?.silent) {
          setError((loadError as Error).message);
        }
      } finally {
        if (options?.silent) {
          setRefreshing(false);
        } else {
          setLoading(false);
        }
      }
    },
    [userId]
  );

  const loadJobDetail = useCallback(
    async (jobId: string, options?: { silent?: boolean }) => {
      if (!jobId) {
        setSelectedDetail(null);
        return;
      }

      if (options?.silent) {
        setDetailError(null);
      } else {
        setDetailLoading(true);
        setDetailError(null);
      }

      try {
        const detail = await fetchAgentJob(jobId);
        setSelectedDetail(detail);
      } catch (detailLoadError) {
        if (!options?.silent) {
          setDetailError((detailLoadError as Error).message);
        }
      } finally {
        if (!options?.silent) {
          setDetailLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  useEffect(() => {
    if (!selectedJobId) {
      setSelectedDetail(null);
      return;
    }
    void loadJobDetail(selectedJobId);
  }, [selectedJobId, loadJobDetail]);

  useEffect(() => {
    if (!userId) {
      return;
    }
    const hasActiveJob = jobs.some((job) => !FINAL_STATUSES.has(job.status));
    if (!hasActiveJob) {
      return;
    }

    const interval = window.setInterval(() => {
      void loadJobs({ silent: true });
      if (selectedJobId) {
        void loadJobDetail(selectedJobId, { silent: true });
      }
    }, 3000);

    return () => {
      window.clearInterval(interval);
    };
  }, [userId, jobs, selectedJobId, loadJobs, loadJobDetail]);

  const selectedJob = useMemo(() => jobs.find((job) => job.id === selectedJobId) ?? null, [jobs, selectedJobId]);

  const contextSummary = useMemo(() => {
    if (!selectedDetail) {
      return null;
    }
    const contextOutput = selectedDetail.outputs.find((output) => output.step === "context");
    if (!contextOutput) {
      return null;
    }
    const payload = contextOutput.output ?? {};
    const title = typeof payload.title === "string" ? payload.title : null;
    const description = typeof payload.description === "string" ? payload.description : null;
    const difficulty = typeof payload.difficulty === "string" ? payload.difficulty : null;
    const estimatedTimeHours = typeof payload.estimatedTimeHours === "number" ? payload.estimatedTimeHours : null;

    return {
      title,
      description,
      difficulty,
      estimatedTimeHours,
    };
  }, [selectedDetail]);

  const renderJobsList = () => {
    if (loading) {
      return <div className="mt-6 text-sm text-slate-400">Loading agent history…</div>;
    }

    if (error) {
      return (
        <div className="mt-6 rounded-xl border border-rose-600/40 bg-rose-950/40 p-4 text-sm text-rose-200">
          {error}
        </div>
      );
    }

    if (!userId) {
      return <div className="mt-6 text-sm text-slate-500">Log in to view your agent run history.</div>;
    }

    if (jobs.length === 0) {
      return <div className="mt-6 text-sm text-slate-400">No agent runs yet. Queue an opportunity to see telemetry.</div>;
    }

    return (
      <ul className="mt-4 flex flex-col gap-2">
        {jobs.slice(0, 12).map((job) => {
          const rawProgress = typeof job.progress === "number" && Number.isFinite(job.progress) ? job.progress : 0;
          const progressPercent = Math.max(5, Math.min(rawProgress, 100));

          return (
            <li key={job.id}>
            <button
              type="button"
              onClick={() => setSelectedJobId(job.id)}
              className={clsx(
                "w-full rounded-xl border border-slate-800/60 bg-slate-900/40 p-4 text-left transition",
                selectedJobId === job.id ? "border-primary-500/70 bg-primary-900/20" : "hover:border-slate-700/70 hover:bg-slate-900/60"
              )}
            >
              <div className="flex items-center justify-between text-xs uppercase tracking-wide text-slate-400">
                <span>{formatTimestamp(job.createdAt)}</span>
                <span className={clsx("font-semibold", statusTone(job.status))}>{statusLabel(job.status)}</span>
              </div>
              <div className="mt-2 text-sm text-slate-200">
                Run {job.id.slice(0, 8)} · Opportunity {job.opportunityId.slice(0, 8)}
              </div>
              <div className="mt-1 text-xs text-slate-500">{latestLogLine(job.log)}</div>
              {job.status === "running" && (
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/60">
                  <div
                    className="h-full rounded-full bg-primary-400"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
              )}
            </button>
            </li>
          );
        })}
      </ul>
    );
  };

  const renderDetail = () => {
    if (!selectedJobId) {
      return <div className="text-sm text-slate-400">Select a run to inspect step outputs.</div>;
    }

    if (detailLoading && !selectedDetail) {
      return <div className="text-sm text-slate-400">Loading run detail…</div>;
    }

    if (detailError) {
      return (
        <div className="rounded-xl border border-rose-600/40 bg-rose-950/30 p-4 text-sm text-rose-200">
          {detailError}
        </div>
      );
    }

    if (!selectedDetail || !selectedJob) {
      return <div className="text-sm text-slate-400">Run detail unavailable.</div>;
    }

    return (
      <div className="flex flex-col gap-4">
        <div className="rounded-xl border border-slate-800/60 bg-slate-900/40 p-4 text-xs text-slate-300">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] uppercase tracking-wide text-slate-400">
            <span>ID {selectedJob.id}</span>
            <span>{formatTimestamp(selectedJob.updatedAt ?? selectedJob.createdAt)}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-sm text-slate-200">
            <span className={clsx("font-semibold", statusTone(selectedJob.status))}>{statusLabel(selectedJob.status)}</span>
            <span>Progress {Math.round(selectedJob.progress ?? 0)}%</span>
          </div>
          {contextSummary && (
            <div className="mt-3 space-y-2 text-sm">
              {contextSummary.title && <div className="font-semibold text-slate-100">{contextSummary.title}</div>}
              {contextSummary.description && <p className="text-slate-300">{contextSummary.description}</p>}
              <div className="flex flex-wrap gap-3 text-xs uppercase tracking-wide text-slate-500">
                {contextSummary.difficulty && (
                  <span className="rounded-full border border-slate-700/60 bg-slate-800/40 px-3 py-1">
                    Difficulty {contextSummary.difficulty}
                  </span>
                )}
                {typeof contextSummary.estimatedTimeHours === "number" && (
                  <span className="rounded-full border border-slate-700/60 bg-slate-800/40 px-3 py-1">
                    Est. {contextSummary.estimatedTimeHours}h
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-[0.25rem] text-slate-400">Execution Log</h3>
          <pre className="mt-2 max-h-52 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-slate-800/60 bg-slate-900/40 p-4 text-[11px] text-slate-200">
            {selectedDetail.job.log || "Log pending"}
          </pre>
        </div>
        {selectedDetail.outputs.length > 0 && (
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-[0.25rem] text-slate-400">Agent Outputs</h3>
            {selectedDetail.outputs.map((output) => (
              <div key={output.id} className="rounded-xl border border-slate-800/60 bg-slate-900/40 p-4">
                <div className="text-[11px] uppercase tracking-wide text-primary-300">{output.step}</div>
                <pre className="mt-2 max-h-52 overflow-y-auto whitespace-pre-wrap break-words text-[11px] text-slate-200">
                  {JSON.stringify(output.output, null, 2)}
                </pre>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="rounded-2xl border border-slate-800/60 bg-slate-900/40 p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-50">Agent Run History</h2>
          <p className="text-xs text-slate-400">Latest autonomous run telemetry across your opportunity agents.</p>
        </div>
        <button
          type="button"
          onClick={() => void loadJobs()}
          disabled={loading || refreshing || !userId}
          className={clsx(
            "rounded-full border border-slate-700/60 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-200",
            (loading || refreshing || !userId) && "opacity-50"
          )}
        >
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.1fr_1.5fr]">
        <div>{renderJobsList()}</div>
        <div className="rounded-2xl border border-slate-800/60 bg-slate-950/40 p-6 text-sm text-slate-200">
          {renderDetail()}
        </div>
      </div>
    </section>
  );
};

export default AgentRunHistory;
