#!/usr/bin/env node

const { randomUUID } = require("node:crypto");
const { spawn } = require("node:child_process");
const path = require("node:path");

const BACKEND_URL = (process.env.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:4000").replace(/\/$/, "");
const BACKEND_DIR = path.resolve(__dirname, "..", "backend");
const SHOULD_MANAGE_BACKEND = /localhost|127\.0\.0\.1/.test(BACKEND_URL);

const log = (message) => {
  process.stdout.write(`  • ${message}\n`);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const startBackend = () => {
  const command = process.platform === "win32" ? "cmd.exe" : "npm";
  const args = process.platform === "win32" ? ["/c", "npm", "run", "dev"] : ["run", "dev"];
  const child = spawn(command, args, {
    cwd: BACKEND_DIR,
    env: {
      ...process.env,
      PORT: process.env.PORT ?? "4000",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const forward = (chunk) => {
    if (process.env.DEBUG_VALIDATION) {
      process.stdout.write(chunk.toString());
    }
  };

  child.stdout.on("data", forward);
  child.stderr.on("data", forward);

  return child;
};

const stopBackend = async (proc) => {
  if (!proc || proc.exitCode !== null || proc.killed) {
    return;
  }

  if (process.platform === "win32") {
    await new Promise((resolve) => {
      const killer = spawn("taskkill", ["/pid", String(proc.pid), "/T", "/F"], {
        stdio: "ignore",
      });
      killer.on("exit", resolve);
      killer.on("error", resolve);
    });
  } else {
    proc.kill("SIGTERM");
    await new Promise((resolve) => proc.once("exit", resolve));
  }
};

const waitForBackend = async (proc) => {
  const maxAttempts = 40;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    if (proc?.exitCode !== null) {
      throw new Error("Backend process exited before becoming ready");
    }

    try {
      const response = await fetch(`${BACKEND_URL}/health`);
      if (response.ok) {
        return;
      }
    } catch (error) {
      if (attempt > 10) {
        log(`Waiting for backend (${error.message})`);
      }
    }

    await sleep(1000);
  }

  throw new Error("Backend failed to become ready for community validation");
};

const fetchJson = async (path, options = {}) => {
  const url = `${BACKEND_URL}${path.startsWith("/") ? path : `/${path}`}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });

  if (!response.ok) {
    const payload = await response.text();
    throw new Error(`Request to ${url} failed: ${response.status} ${payload}`);
  }

  return response.json();
};

const assert = (condition, message) => {
  if (!condition) {
    throw new Error(message);
  }
};

const main = async () => {
  log(`Using backend ${BACKEND_URL}`);
  const backendProcess = SHOULD_MANAGE_BACKEND ? startBackend() : null;

  try {
    if (SHOULD_MANAGE_BACKEND) {
      log("Waiting for backend readiness");
      await waitForBackend(backendProcess);
    } else {
      log("Skipping local backend management (non-local backend URL)");
    }

    const viewerId = randomUUID();
    const creatorId = randomUUID();

    log("Initializing viewer profile");
    await fetchJson("/profile/init", {
      method: "POST",
      body: JSON.stringify({
        userId: viewerId,
        email: `community-${viewerId}@example.com`,
        name: "Community Validator",
        skills: ["community", "ops"],
        interests: ["strategy", "design"],
      }),
    });

    log("Initializing creator profile");
    await fetchJson("/profile/init", {
      method: "POST",
      body: JSON.stringify({
        userId: creatorId,
        email: `community-creator-${creatorId}@example.com`,
        name: "Community Creator",
        skills: ["storytelling", "ops"],
        interests: ["launch", "growth"],
      }),
    });

    log("Creating community opportunity");
    const createPayload = await fetchJson("/community/opportunities", {
      method: "POST",
      body: JSON.stringify({
        userId: creatorId,
        title: "Validation Marketplace Opportunity",
        description: "Automated scenario to validate community marketplace operations.",
        steps: ["Draft", "Launch", "Assess"],
        skills: ["validation", "automation"],
        roi: 4.2,
        difficulty: 3,
      }),
    });
    assert(createPayload.opportunity?.id, "Opportunity creation failed");
    const opportunityId = createPayload.opportunity.id;

    log("Listing community opportunities");
    const listingPayload = await fetchJson(`/community/opportunities?filter=trending&viewerId=${viewerId}`);
    assert(Array.isArray(listingPayload.opportunities), "Community listings missing opportunities array");
    assert(listingPayload.opportunities.length > 0, "Community listing returned no opportunities");
    const createdListing = listingPayload.opportunities.find((entry) => entry.opportunity.id === opportunityId);
    assert(createdListing, "Created opportunity not returned in listings");

    log("Posting review");
    const reviewPayload = await fetchJson(`/community/opportunities/${opportunityId}/review`, {
      method: "POST",
      body: JSON.stringify({ userId: viewerId, rating: 5, comment: "Automation review" }),
    });
    assert(reviewPayload.review?.id, "Review insertion failed");

    log("Toggling follow state");
    const followPayload = await fetchJson(`/community/follow/${creatorId}`, {
      method: "POST",
      body: JSON.stringify({ followerId: viewerId }),
    });
    assert(typeof followPayload.isFollowing === "boolean", "Follow toggle missing isFollowing flag");
    assert(followPayload.isFollowing === true, "Expected follow state to be true after toggle");

    log("Fetching social feed");
    const socialPayload = await fetchJson(`/community/social?viewerId=${viewerId}`);
    assert(Array.isArray(socialPayload.activity), "Social feed missing activity array");
    assert(Array.isArray(socialPayload.newCommunity), "Social feed missing newCommunity array");

    log("Validating deterministic fallback behavior");
    const fallbackListing = await fetchJson("/community/opportunities?filter=new");
    assert(Array.isArray(fallbackListing.opportunities), "Fallback community listing failed");

    console.log("\nCommunity validation completed successfully.\n");
  } finally {
    await stopBackend(backendProcess);
  }
};

main().catch((error) => {
  console.error("Community validation failed:", error);
  process.exit(1);
});
