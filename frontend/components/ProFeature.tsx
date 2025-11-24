"use client";

import { useEffect, useState, type ReactNode } from "react";
import Paywall from "./Paywall";
import { fetchSubscriptionStatus } from "../lib/api";
import { getStoredUserId } from "../lib/user";

interface ProFeatureProps {
  feature?: string;
  userId?: string | null;
  isPro?: boolean;
  children: ReactNode;
}

const ProFeature = ({ feature = "Pro Feature", userId: userIdProp = null, isPro: isProProp, children }: ProFeatureProps) => {
  const [userId, setUserId] = useState<string | null>(userIdProp);
  const [isPro, setIsPro] = useState<boolean>(isProProp ?? false);
  const [loading, setLoading] = useState<boolean>(isProProp === undefined);

  useEffect(() => {
    if (isProProp !== undefined) {
      setIsPro(isProProp);
      setLoading(false);
    }
  }, [isProProp]);

  useEffect(() => {
    if (userIdProp) {
      setUserId(userIdProp);
    }
  }, [userIdProp]);

  useEffect(() => {
    if (isProProp !== undefined) {
      return;
    }

    const stored = userIdProp ?? getStoredUserId();
    if (!stored) {
      setUserId(null);
      setIsPro(false);
      setLoading(false);
      return;
    }

    setUserId(stored);
    let cancelled = false;

    const load = async () => {
      try {
        const status = await fetchSubscriptionStatus(stored);
        if (!cancelled) {
          setIsPro(status.status === "active");
        }
      } catch (error) {
        console.warn("Failed to determine subscription status", error);
        if (!cancelled) {
          setIsPro(false);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [userIdProp, isProProp]);

  if (loading) {
    return <div className="rounded-lg border border-dashed border-slate-700/60 p-6 text-center text-sm text-slate-400">Checking subscription access...</div>;
  }

  if (!userId) {
    return (
      <div className="rounded-lg border border-slate-700/60 bg-slate-900/40 p-6 text-center text-sm text-slate-300">
        Sign in to unlock premium features.
      </div>
    );
  }

  return (
    <Paywall userId={userId} feature={feature} isPro={isPro}>
      {children}
    </Paywall>
  );
};

export default ProFeature;
