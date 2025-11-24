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
      throw new Error("Backend process exited before readiness");
    }

    try {
      const response = await fetch(`${BACKEND_URL}/health`);
      if (response.ok) {
        return;
      }
    } catch (error) {
      if (attempt > 10) {
        log(`Waiting for backend readiness (${error.message})`);
      }
    }

    await sleep(1000);
  }

  throw new Error("Backend did not become ready");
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

const validatePlanStructure = (plan) => {
  assert(plan && typeof plan === "object", "Plan payload missing");
  assert(typeof plan.planId === "string" && plan.planId.length > 0, "Plan requires identifier");
  assert(Array.isArray(plan.segments) && plan.segments.length > 0, "Plan requires segments array");
  assert(Array.isArray(plan.collaborationNotes), "Plan requires collaboration notes");
  assert(plan.collaborationNotes.length === plan.segments.length, "Collaboration notes must align to segments");

  const seenIds = new Set();
  plan.segments.forEach((segment, index) => {
    assert(typeof segment.id === "string" && segment.id.length > 0, `Segment ${index} missing id`);
    assert(!seenIds.has(segment.id), `Duplicate segment id ${segment.id}`);
    seenIds.add(segment.id);
    assert(Array.isArray(segment.focusSteps) && segment.focusSteps.length > 0, `Segment ${segment.id} missing focus steps`);
    segment.focusSteps.forEach((step, stepIndex) => {
      assert(typeof step === "string" && step.trim().length > 0, `Segment ${segment.id} step ${stepIndex} is empty`);
    });
    assert(typeof segment.handoff === "string" && segment.handoff.length > 0, `Segment ${segment.id} missing handoff`);
  });

  const deliverable = plan.combinedDeliverable ?? {};
  assert(typeof deliverable.executiveSummary === "string" && deliverable.executiveSummary.length > 0, "Deliverable summary missing");
  assert(Array.isArray(deliverable.recommendedTimeline) && deliverable.recommendedTimeline.length > 0, "Deliverable timeline missing");
  assert(Array.isArray(deliverable.sharedArtifacts) && deliverable.sharedArtifacts.length > 0, "Deliverable artifacts missing");
};

const validateSafetySnapshot = (snapshot) => {
  assert(snapshot && typeof snapshot === "object", "Safety snapshot missing");
  assert(typeof snapshot.status === "string", "Safety snapshot missing status");
  assert(typeof snapshot.guardrailSummary === "string" && snapshot.guardrailSummary.length > 0, "Guardrail summary missing");
  assert(Array.isArray(snapshot.anomalyFlags), "Anomaly flags must be array");
  assert(Array.isArray(snapshot.recentPlanFingerprints), "Recent plan fingerprints missing");
  assert(typeof snapshot.maxStepCap === "number" && snapshot.maxStepCap > 0, "Invalid max step cap");
  assert(typeof snapshot.runawayGenerationCounter === "number", "Runaway counter missing");
  assert(typeof snapshot.fallbackActivations === "number", "Fallback activation counter missing");
};

const main = async () => {
  log(`Using backend ${BACKEND_URL}`);
  const backendProcess = SHOULD_MANAGE_BACKEND ? startBackend() : null;

  try {
    if (SHOULD_MANAGE_BACKEND) {
      log("Waiting for backend readiness");
      await waitForBackend(backendProcess);
    }

    log("Initializing stub profile");
    const profile = await fetchJson("/profile/init", {
      method: "POST",
      body: JSON.stringify({
        email: `multiagent-${randomUUID()}@example.com`,
        name: "Multi-Agent Validator",
        skills: ["automation", "analysis"],
        interests: ["orchestration", "ops"],
      }),
    });
    const userId = profile?.id;
    assert(userId, "Profile initialization failed");

    log("Fetching opportunity seed");
    const feed = await fetchJson(`/opportunities/feed?userId=${encodeURIComponent(userId)}`);
    assert(Array.isArray(feed.opportunities) && feed.opportunities.length > 0, "No opportunities available");
    const opportunityId = feed.opportunities[0]?.id;
    assert(opportunityId, "Opportunity id missing");

    log("Generating multi-agent workflow");
    const plan = await fetchJson("/multi-agent/workflows", {
      method: "POST",
      body: JSON.stringify({ userId, opportunityId }),
    });
    validatePlanStructure(plan);

    log("Fetching plan by identifier");
    const fetched = await fetchJson(`/multi-agent/workflows/${plan.planId}`);
    validatePlanStructure(fetched);

    log("Fetching safety snapshot");
    const safety = await fetchJson("/multi-agent/safety");
    validateSafetySnapshot(safety);
    assert(
      safety.plansGenerated >= 1,
      "Safety snapshot should register the generated plan"
    );
    assert(
      (safety.anomalyLog ?? []).length <= 12,
      "Anomaly log exceeded expected cap"
    );

    log("Multi-agent validation complete");
  } finally {
    await stopBackend(backendProcess);
  }
};

main().catch((error) => {
  console.error("Multi-agent validation failed:", error);
  process.exit(1);
});
