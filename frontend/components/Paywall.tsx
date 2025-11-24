"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { fetchProducts, Product, startCheckout } from "../lib/api";

interface PaywallProps {
  userId: string;
  feature: string;
  isPro: boolean;
  children: ReactNode;
}

interface CheckoutState {
  loading: boolean;
  error: string | null;
  success: boolean;
}

const formatPrice = (priceCents: number, interval: Product["interval"]): string => {
  const dollars = (priceCents / 100).toFixed(2);
  switch (interval) {
    case "monthly":
      return `$${dollars}/mo`;
    case "yearly":
      return `$${dollars}/yr`;
    default:
      return `$${dollars}`;
  }
};

const Paywall = ({ userId, feature, isPro, children }: PaywallProps) => {
  const [showModal, setShowModal] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [checkout, setCheckout] = useState<CheckoutState>({ loading: false, error: null, success: false });

  useEffect(() => {
    if (!showModal) {
      return;
    }

    let active = true;
    const load = async () => {
      try {
        setLoadingProducts(true);
        const plans = await fetchProducts();
        if (!active) {
          return;
        }
        setProducts(plans);
      } catch (error) {
        if (!active) {
          return;
        }
        const message = error instanceof Error ? error.message : "Failed to load plans";
        setCheckout((state) => ({ ...state, error: message }));
      } finally {
        if (active) {
          setLoadingProducts(false);
        }
      }
    };

    void load();

    return () => {
      active = false;
    };
  }, [showModal]);

  const proContent = useMemo(() => {
    if (isPro) {
      return <>{children}</>;
    }

    return (
      <div className="relative">
        <div className="blur-sm pointer-events-none select-none opacity-60">{children}</div>
        <div className="absolute inset-0 flex items-center justify-center">
          <button
            type="button"
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
            onClick={() => {
              setCheckout({ loading: false, error: null, success: false });
              setShowModal(true);
            }}
          >
            Unlock with OpportunityOS Pro
          </button>
        </div>
      </div>
    );
  }, [isPro, children]);

  const handleCheckout = async (productId: string) => {
    try {
      setCheckout({ loading: true, error: null, success: false });
      const { url } = await startCheckout(userId, productId);
      setCheckout({ loading: false, error: null, success: true });
      window.location.href = url;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Failed to start checkout";
      setCheckout({ loading: false, error: message, success: false });
    }
  };

  const primaryButtonLabel = checkout.loading ? "Redirecting..." : "Upgrade";

  return (
    <>
      {proContent}
      {!isPro && showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-xl rounded-lg bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">Unlock {feature}</h2>
                <p className="mt-1 text-sm text-gray-600">
                  Access OpportunityOS Pro to enable premium automation, revenue tooling, and growth insights.
                </p>
              </div>
              <button
                type="button"
                className="rounded-md bg-gray-100 px-2 py-1 text-sm text-gray-600 hover:bg-gray-200"
                onClick={() => setShowModal(false)}
              >
                Close
              </button>
            </div>

            <div className="mt-4">
              {checkout.error && (
                <div className="mb-3 rounded-md bg-red-100 px-3 py-2 text-sm text-red-700">
                  {checkout.error}
                </div>
              )}

              {loadingProducts ? (
                <div className="rounded-md border border-dashed border-gray-300 p-4 text-center text-sm text-gray-500">
                  Loading plans...
                </div>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {products.map((product) => (
                    <div key={product.id} className="flex flex-col rounded-md border border-gray-200 p-4 shadow-sm">
                      <div>
                        <h3 className="text-base font-semibold text-gray-900">{product.name}</h3>
                        <p className="mt-1 text-sm text-gray-600">{product.description}</p>
                      </div>
                      <div className="mt-4 text-lg font-bold text-gray-900">
                        {formatPrice(product.priceCents, product.interval)}
                      </div>
                      <button
                        type="button"
                        className="mt-4 rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
                        onClick={() => handleCheckout(product.id)}
                        disabled={checkout.loading}
                      >
                        {primaryButtonLabel}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <p className="mt-4 text-xs text-gray-500">
              Stripe simulation enabled. All upgrade flows are deterministic for testing and demos.
            </p>
          </div>
        </div>
      )}
    </>
  );
};

export default Paywall;
