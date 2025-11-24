"use client";

import { useState } from "react";
import { clsx } from "clsx";

interface CreatorCardProps {
  name: string;
  headline?: string | null;
  followerCount: number;
  avatarUrl?: string | null;
  isFollowing: boolean;
  onToggleFollow?: () => Promise<void> | void;
  disabled?: boolean;
  className?: string;
}

const initialsFromName = (name: string): string => {
  const segments = name
    .split(/\s+/)
    .filter((segment) => segment.length > 0)
    .slice(0, 2);
  if (segments.length === 0) {
    return "CC";
  }
  return segments.map((segment) => segment[0]?.toUpperCase()).join("");
};

const CreatorCard = ({
  name,
  headline,
  followerCount,
  avatarUrl,
  isFollowing,
  onToggleFollow,
  disabled,
  className,
}: CreatorCardProps) => {
  const [isProcessing, setIsProcessing] = useState(false);

  const handleToggle = async () => {
    if (disabled || !onToggleFollow || isProcessing) {
      return;
    }
    try {
      setIsProcessing(true);
      await onToggleFollow();
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div
      className={clsx(
        "flex items-center justify-between gap-4 rounded-2xl border border-slate-800/60 bg-slate-900/40 p-4",
        className
      )}
    >
      <div className="flex items-center gap-3">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-800/80 text-sm font-semibold text-slate-100">
          {avatarUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarUrl} alt={name} className="h-full w-full rounded-full object-cover" />
          ) : (
            initialsFromName(name)
          )}
        </div>
        <div className="flex flex-col">
          <span className="text-sm font-semibold text-slate-100">{name}</span>
          {headline && <span className="text-xs text-slate-400">{headline}</span>}
          <span className="text-[11px] uppercase tracking-wide text-slate-500">{followerCount} followers</span>
        </div>
      </div>
      <button
        type="button"
        onClick={handleToggle}
        disabled={disabled || isProcessing || !onToggleFollow}
        className={clsx(
          "rounded-full px-4 py-1.5 text-xs font-semibold uppercase tracking-wide",
          isFollowing
            ? "border border-slate-500/70 bg-slate-800/70 text-slate-100 hover:bg-slate-800/90"
            : "border border-primary-500/70 bg-primary-700/70 text-white hover:bg-primary-600/70",
          (disabled || isProcessing || !onToggleFollow) && "opacity-50 cursor-not-allowed"
        )}
      >
        {isProcessing ? "…" : isFollowing ? "Following" : "Follow"}
      </button>
    </div>
  );
};

export default CreatorCard;
