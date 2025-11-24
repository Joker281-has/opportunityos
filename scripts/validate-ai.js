const { spawn } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

const rootDir = path.resolve(__dirname, "..");
const backendDist = path.resolve(rootDir, "backend", "dist", "index.js");

if (!fs.existsSync(backendDist)) {
  console.error("Backend build artifacts not found. Run \"npm run build\" before validate-ai.");
  process.exit(1);
}

const ciFlag = (process.env.CI ?? "").toLowerCase();
const isCI = ciFlag === "true" || ciFlag === "1";

const defaultEnv = {
  SUPABASE_URL: "http://localhost",
  SUPABASE_SERVICE_KEY: "dummy",
  OPENAI_API_KEY: "",
  DEEPSEEK_API_KEY: "",
  PORT: "4100",
  NODE_ENV: "test",
};

const logPhase = (title) => console.log(`\n-- ${title} --`);

const killProcessTree = async (pid) => {
  if (!pid) {
    return;
  }

  if (process.platform === "win32") {
    await new Promise((resolve) => {
      const killer = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore" });
      killer.on("exit", () => resolve());
      killer.on("error", () => resolve());
    });
    return;
  }

  try {
    process.kill(-pid, "SIGTERM");
  } catch (error) {
    try {
      process.kill(pid, "SIGTERM");
    } catch (innerError) {
      if (isCI) {
        console.warn("Failed to terminate process", innerError);
      }
    }
  }
};

const waitForLog = (proc, regex, timeoutMs = 20000) => {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const onData = (chunk) => {
      buffer = (buffer + chunk.toString()).slice(-5000);
      if (regex.test(buffer)) {
        cleanup();
        resolve();
      }
    };

    const onError = (error) => {
      cleanup();
      reject(error);
    };

    const onExit = (code) => {
      cleanup();
      reject(new Error(`Process exited with code ${code} before readiness`));
    };

    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`Timeout waiting for log ${regex}`));
    }, timeoutMs);

    const cleanup = () => {
      clearTimeout(timer);
      proc.stdout.off("data", onData);
      proc.stderr.off("data", onData);
      proc.off("error", onError);
      proc.off("exit", onExit);
    };

    proc.stdout.on("data", onData);
    proc.stderr.on("data", onData);
    proc.on("error", onError);
    proc.on("exit", onExit);
  });
};

const fetchJson = async (url, options = {}) => {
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

const runScenario = async (label, envOverrides = {}) => {
  console.log(`\n=== Scenario: ${label} ===`);

  const env = {
    ...process.env,
    ...defaultEnv,
    ...envOverrides,
  };

  if (isCI) {
    env.CI = "true";
  }

  const server = spawn("node", [backendDist], {
    cwd: rootDir,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
  });

  if (process.platform !== "win32") {
    server.unref();
  }

  try {
    await waitForLog(server, /OpportunityOS backend running on port 4100/i);

    logPhase("Profile Initialization");
    const profile = await fetchJson("http://localhost:4100/profile/init", {
      method: "POST",
      body: JSON.stringify({
        email: `${label}@example.com`,
        name: `AI Router ${label}`,
        skills: ["Strategy", "Design", "Operations"],
        interests: ["Automation", "Growth", "Learning"],
      }),
    });
    assert.ok(profile.id, "Profile should include id");

    logPhase("AI Routing & Ranking Feed");
    const feed = await fetchJson(
      `http://localhost:4100/opportunities/feed?userId=${encodeURIComponent(profile.id)}`
    );
    assert.ok(Array.isArray(feed.opportunities), "Feed should include opportunities array");
    assert.ok(feed.opportunities.length > 0, "Feed should not be empty");

    feed.opportunities.forEach((opportunity, index) => {
      assert.strictEqual(typeof opportunity.score, "number", `Opportunity ${index} missing score`);
      assert.ok(!Number.isNaN(opportunity.score), "Score must be numeric");
      assert.strictEqual(typeof opportunity.returnOnEffort, "number", "returnOnEffort missing");
      assert.ok(opportunity.fitReport, "fitReport missing");
      assert.ok(Array.isArray(opportunity.fitReport.skillsMatched), "skillsMatched must be array");
      assert.ok(Array.isArray(opportunity.fitReport.missingSkills), "missingSkills must be array");
      assert.strictEqual(
        typeof opportunity.fitReport.interestAlignmentScore,
        "number",
        "interestAlignmentScore must be number"
      );
    });

    const primary = feed.opportunities[0];
    assert.ok(primary.score > 0, "Primary opportunity should have score > 0");
    assert.ok(primary.returnOnEffort >= 0, "Primary opportunity returnOnEffort must be non-negative");

    logPhase("Opportunity Detail");
    const detail = await fetchJson(`http://localhost:4100/opportunities/${primary.id}`);
    assert.strictEqual(typeof detail.score, "number", "Detail score missing");
    assert.strictEqual(typeof detail.returnOnEffort, "number", "Detail returnOnEffort missing");
    assert.ok(detail.fitReport, "Detail fitReport missing");
    assert.ok(Array.isArray(detail.fitReport.skillsMatched), "Detail skillsMatched must be array");
    assert.ok(Array.isArray(detail.fitReport.missingSkills), "Detail missingSkills must be array");
    assert.strictEqual(
      typeof detail.fitReport.interestAlignmentScore,
      "number",
      "Detail interestAlignmentScore must be number"
    );
    assert.ok(detail.playbook, "Detail playbook missing");
    assert.strictEqual(typeof detail.playbook.summary, "string", "Detail playbook summary missing");
    assert.ok(Array.isArray(detail.steps), "Detail steps missing");
    assert.ok(detail.steps.length > 0, "Detail steps should not be empty");
    assert.ok(detail.opportunity, "Detail opportunity missing");
    assert.strictEqual(typeof detail.opportunity.id, "string", "Nested opportunity id missing");
    assert.strictEqual(typeof detail.opportunity.title, "string", "Nested opportunity title missing");

    console.log(`Scenario "${label}" passed with ${feed.opportunities.length} opportunities.`);
  } finally {
    await killProcessTree(server.pid);
    await delay(500);
  }
};

const main = async () => {
  await runScenario("deterministic-fallback", {
    OPENAI_API_KEY: "",
    DEEPSEEK_API_KEY: "",
  });

  await runScenario("stubbed-providers", {
    OPENAI_API_KEY: "demo-key",
    DEEPSEEK_API_KEY: "demo-key",
  });
};

main()
  .then(() => {
    console.log("\nAI routing validation succeeded.\n");
    process.exit(0);
  })
  .catch((error) => {
    console.error("AI routing validation failed:", error);
    process.exit(1);
  });
