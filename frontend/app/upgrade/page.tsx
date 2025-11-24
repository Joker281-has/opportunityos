"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchProducts, Product, startCheckout } from "../../lib/api";
import { getStoredUserId } from "../../lib/user";

const UpgradePage = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [processing, setProcessing] = useState<string | null>(null);

  useEffect(() => {
    const storedUser = getStoredUserId();
    setUserId(storedUser);

    const load = async () => {
      try {
        const plans = await fetchProducts();
        setProducts(plans);
      } catch (loadError) {
        setError((loadError as Error).message);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, []);

  const handleUpgrade = async (productId: string) => {
    if (!userId) {
      setError("You need to sign in before upgrading to Pro.");
      return;
    }

    try {
      setProcessing(productId);
      const { url } = await startCheckout(userId, productId);
      window.location.href = url;
    } catch (upgradeError) {
      setError((upgradeError as Error).message);
    } finally {
      setProcessing(null);
    }
  };

  const formatPrice = (product: Product): string => {
    const value = `$${(product.priceCents / 100).toFixed(2)}`;
    if (product.interval === "monthly") {
      return `${value}/month`;
    }
    if (product.interval === "yearly") {
      return `${value}/year`;
    }
    return value;
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-10 py-10">
      <header className="flex flex-col gap-4 text-center">
        <span className="text-xs font-semibold uppercase tracking-[0.4em] text-blue-300">Monetize Your Momentum</span>
        <h1 className="text-3xl font-bold text-slate-50">Upgrade to OpportunityOS Pro</h1>
        <p className="text-sm text-slate-400">
          Unlock advanced automation, market intelligence, and revenue tooling engineered to turn operators into
          owners.
        </p>
      </header>

      {error && (
        <div className="rounded-lg border border-rose-500/50 bg-rose-950/40 p-4 text-sm text-rose-100">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 2 }).map((_, index) => (
            <div key={index} className="h-48 animate-pulse rounded-lg border border-slate-800/60 bg-slate-900/30" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {products.map((product) => (
            <div key={product.id} className="flex flex-col gap-4 rounded-xl border border-slate-800/60 bg-slate-900/40 p-6">
              <div className="flex flex-col gap-2">
                <h2 className="text-xl font-semibold text-slate-50">{product.name}</h2>
                <p className="text-sm text-slate-400">{product.description}</p>
              </div>
              <div className="text-3xl font-bold text-blue-300">{formatPrice(product)}</div>
              <ul className="flex flex-col gap-2 text-sm text-slate-300">
                <li>✅ Premium Opportunity Graph with ROI layers</li>
                <li>✅ Market Intelligence feed with instant monetization hooks</li>
                <li>✅ Automated affiliate attribution and revenue analytics</li>
                <li>✅ Priority access to upcoming playbook drops</li>
              </ul>
              <button
                type="button"
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
                onClick={() => handleUpgrade(product.id)}
                disabled={processing === product.id}
              >
                {processing === product.id ? "Redirecting..." : "Unlock Pro"}
              </button>
            </div>
          ))}
        </div>
      )}

      <footer className="flex flex-col items-center gap-4 text-center text-xs text-slate-500">
        <p>Simulated billing in place — checkouts are deterministic and safe for demos.</p>
        <Link href="/dashboard" className="text-blue-300 underline-offset-4 hover:underline">
          Back to dashboard
        </Link>
      </footer>
    </div>
  );
};

export default UpgradePage;
