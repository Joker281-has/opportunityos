const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");
const backendDist = path.resolve(rootDir, "backend", "dist");

process.env.SUPABASE_FORCE_FALLBACK = "true";
process.env.OPENAI_API_KEY = process.env.OPENAI_API_KEY ?? "";

const loadModule = (relativePath) => {
  // eslint-disable-next-line import/no-dynamic-require, global-require
  return require(path.join(backendDist, relativePath));
};

const format = (value) => JSON.stringify(value, null, 2);

const main = async () => {
  const billing = loadModule("services/billing.js");
  const db = loadModule("services/db.js");

  const products = await billing.getAvailableProducts();
  assert.ok(Array.isArray(products), "Products payload should be an array");
  assert.ok(products.length >= 2, "Expected at least two monetization plans");

  const proMonthly = products.find((product) => product.name === "Pro Monthly");
  const proYearly = products.find((product) => product.name === "Pro Yearly");
  assert.ok(proMonthly, `Missing Pro Monthly plan in payload ${format(products)}`);
  assert.strictEqual(proMonthly.priceCents, 1200, "Pro Monthly price mismatch");
  assert.ok(proYearly, "Missing Pro Yearly plan");
  assert.strictEqual(proYearly.priceCents, 10000, "Pro Yearly price mismatch");

  const userId = "bbbbbbbb-1111-2222-3333-444444444444";
  const checkout = await billing.createCheckoutSession(userId, proMonthly.id);
  assert.ok(checkout.url.includes("checkout.opportunityos.local"), "Checkout URL not deterministic");
  assert.ok(checkout.url.includes(userId), "Checkout URL missing user id");
  assert.ok(checkout.url.includes(proMonthly.id), "Checkout URL missing product id");

  const beforeStatus = await billing.getSubscriptionStatus(userId);
  assert.strictEqual(beforeStatus.status, "canceled", "Default subscription status should be canceled");

  await billing.handleCheckoutWebhook({ userId, productId: proMonthly.id });
  const afterStatus = await billing.getSubscriptionStatus(userId);
  assert.strictEqual(afterStatus.status, "active", "Subscription should activate after webhook");
  assert.ok(await billing.isProUser(userId), "isProUser should resolve true for active subscribers");

  await billing.cancelSubscription(userId);
  const canceledStatus = await billing.getSubscriptionStatus(userId);
  assert.strictEqual(canceledStatus.status, "canceled", "Cancellation should mark subscription as canceled");

  const affiliateOpportunityId = "cccccccc-1111-2222-3333-555555555555";
  await db.replaceAffiliateLinks(affiliateOpportunityId, [
    {
      url: "https://partners.opportunityos.ai/software-suite?oid=test",
      commissionRate: 25,
      source: "Software Stack",
    },
  ]);
  const affiliateLinks = await db.getAffiliateLinksByOpportunity(affiliateOpportunityId);
  assert.ok(Array.isArray(affiliateLinks), "Affiliate links should return array");
  assert.strictEqual(affiliateLinks.length, 1, "Affiliate link insertion failed");
  assert.strictEqual(affiliateLinks[0].source, "Software Stack", "Affiliate link source mismatch");

  const paywallPath = path.resolve(rootDir, "frontend", "components", "Paywall.tsx");
  const proFeaturePath = path.resolve(rootDir, "frontend", "components", "ProFeature.tsx");

  const paywallSource = fs.readFileSync(paywallPath, "utf8");
  const proFeatureSource = fs.readFileSync(proFeaturePath, "utf8");

  assert.ok(
    paywallSource.includes("Unlock with OpportunityOS Pro"),
    "Paywall should surface upgrade prompt"
  );
  assert.ok(
    proFeatureSource.includes("Sign in to unlock premium features."),
    "ProFeature fallback missing sign-in message"
  );

  console.log("Monetization validation passed. All monetization checks succeeded.");
};

main().catch((error) => {
  console.error("Monetization validation failed:", error);
  process.exitCode = 1;
});
