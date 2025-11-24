const { spawn } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");
const path = require("node:path");
const assert = require("node:assert");

const rootDir = path.resolve(__dirname, "..");
const ciEnv = (process.env.CI ?? "").toLowerCase();
const isCI = ciEnv === "true" || ciEnv === "1";

const logStage = (message) => console.log(`  • ${message}`);
const logPhase = (title) => console.log(`\n-- ${title} --`);

const runStep = async (label, fn) => {
  logStage(label);
  try {
    return await fn();
  } catch (error) {
    const wrapped = new Error(`${label} failed: ${error.message}`);
    wrapped.cause = error;
    throw wrapped;
  }
};

const createWatcher = (proc) => {
  let buffer = "";
  const waiters = new Set();
  let exited = false;
  let exitCode = null;
  let exitError = null;

  const notifyWaiters = () => {
    if (exited) {
      for (const waiter of waiters) {
        if (!waiter.done) {
          waiter.done = true;
          waiter.reject(
            new Error(
              `Process exited with code ${exitCode !== null ? exitCode : "unknown"} before \"${waiter.label}\" was ready`
            )
          );
        }
      }
      waiters.clear();
    }
  };

  const handleChunk = (chunk) => {
    buffer = (buffer + chunk.toString()).slice(-8000);
    const completed = [];
    for (const waiter of waiters) {
      if (!waiter.done && waiter.regex.test(buffer)) {
        waiter.done = true;
        clearTimeout(waiter.timer);
        waiter.resolve();
        completed.push(waiter);
      }
    }
    completed.forEach((waiter) => waiters.delete(waiter));
  };

  proc.stdout.on("data", handleChunk);
  proc.stderr.on("data", handleChunk);
  proc.on("error", (error) => {
    exitError = error;
    exited = true;
    notifyWaiters();
  });
  proc.on("exit", (code) => {
    exitCode = code;
    exited = true;
    notifyWaiters();
  });

  const waitFor = (regex, label, timeoutMs = 45000) => {
    if (regex.test(buffer)) {
      return Promise.resolve();
    }

    if (exited) {
      return Promise.reject(
        exitError ??
          new Error(
            `Process exited with code ${exitCode !== null ? exitCode : "unknown"} before \"${label}\" was ready`
          )
      );
    }

    return new Promise((resolve, reject) => {
      const waiter = {
        regex,
        label,
        resolve: () => {
          waiter.done = true;
          clearTimeout(waiter.timer);
          waiters.delete(waiter);
          resolve();
        },
        reject: (error) => {
          waiter.done = true;
          clearTimeout(waiter.timer);
          waiters.delete(waiter);
          reject(error);
        },
        done: false,
        timer: null,
      };

      waiter.timer = setTimeout(() => {
        waiter.reject(new Error(`Timeout waiting for ${label}`));
      }, timeoutMs);

      waiters.add(waiter);
    });
  };

  const dispose = () => {
    proc.stdout.off("data", handleChunk);
    proc.stderr.off("data", handleChunk);
  };

  return { waitFor, dispose };
};

const killProcessTree = async (pid) => {
  if (!pid) {
    return;
  }

  if (process.platform === "win32") {
    await new Promise((resolve) => {
      const killer = spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
        stdio: "ignore",
      });
      killer.on("exit", () => resolve());
      killer.on("error", () => resolve());
    });
    return;
  }

  try {
    process.kill(-pid, "SIGKILL");
  } catch (error) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      // ignore
    }
  }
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

const fetchStatus = async (url) => {
  const response = await fetch(url);
  if (!response.ok) {
    const payload = await response.text();
    throw new Error(`Unexpected status ${response.status} for ${url}: ${payload}`);
  }
  return response.status;
};

const runValidationScenario = async (label, envOverrides = {}, envRemovals = []) => {
  console.log(`\n=== Running scenario: ${label} ===`);

  const defaultEnv = { ...process.env };
  if (isCI) {
    defaultEnv.SUPABASE_URL = defaultEnv.SUPABASE_URL ?? "http://localhost";
    defaultEnv.SUPABASE_SERVICE_KEY = defaultEnv.SUPABASE_SERVICE_KEY ?? "dummy";
    defaultEnv.OPENAI_API_KEY = defaultEnv.OPENAI_API_KEY ?? "";
    defaultEnv.NEXT_PUBLIC_BACKEND_URL = defaultEnv.NEXT_PUBLIC_BACKEND_URL ?? "http://localhost:4000";
    defaultEnv.PORT = defaultEnv.PORT ?? "4000";
    defaultEnv.NODE_ENV = defaultEnv.NODE_ENV ?? "test";
    defaultEnv.CI = "true";
  }

  const env = { ...defaultEnv, ...envOverrides };
  for (const key of envRemovals) {
    delete env[key];
  }

  if (isCI) {
    env.CI = "true";
  }

  const child = spawn("npm", ["run", "dev"], {
    cwd: rootDir,
    shell: true,
    env,
    stdio: ["inherit", "pipe", "pipe"],
    detached: process.platform !== "win32",
  });

  if (process.platform !== "win32") {
    child.unref();
  }

  const watcher = createWatcher(child);

  try {
    await runStep("Wait for backend readiness", () =>
      watcher.waitFor(/OpportunityOS backend running on port 4000/i, "backend ready")
    );
    await runStep("Wait for frontend readiness", () =>
      watcher.waitFor(/Local:\s+http:\/\/localhost:3000/i, "frontend ready")
    );

    await delay(1000);

    logPhase("Login Route");
    await runStep("GET /login", () => fetchStatus("http://localhost:3000/login"));

    logPhase("Onboarding Route");
    await runStep("GET /onboarding", () => fetchStatus("http://localhost:3000/onboarding"));

    const profile = await runStep("POST /profile/init", async () => {
      const payload = await fetchJson("http://localhost:4000/profile/init", {
        method: "POST",
        body: JSON.stringify({
          email: "validation@example.com",
          name: "Validation Runner",
          skills: ["Product Strategy", "Community"],
          interests: ["Future of Work", "Learning"],
        }),
      });
      assert.ok(payload.id, "Profile id should be present");
      return payload;
    });

    logPhase("AI Routing & Ranking Feed");
    const feed = await runStep("GET /opportunities/feed", async () => {
      const payload = await fetchJson(
        `http://localhost:4000/opportunities/feed?userId=${encodeURIComponent(profile.id)}`
      );
      assert.ok(Array.isArray(payload.opportunities), "Feed should return opportunities array");
      assert.ok(payload.opportunities.length > 0, "Feed should contain at least one opportunity");
      payload.opportunities.forEach((opportunity, index) => {
        assert.strictEqual(
          typeof opportunity.score,
          "number",
          `Opportunity ${index} missing numeric score`
        );
        assert.ok(
          Number.isFinite(opportunity.score),
          `Opportunity ${index} score must be finite`
        );
        assert.strictEqual(
          typeof opportunity.returnOnEffort,
          "number",
          `Opportunity ${index} missing numeric returnOnEffort`
        );
        assert.ok(
          Number.isFinite(opportunity.returnOnEffort),
          `Opportunity ${index} returnOnEffort must be finite`
        );
        assert.ok(opportunity.fitReport, `Opportunity ${index} missing fitReport`);
        assert.ok(
          Array.isArray(opportunity.fitReport.skillsMatched),
          `Opportunity ${index} fitReport.skillsMatched must be array`
        );
        assert.ok(
          Array.isArray(opportunity.fitReport.missingSkills),
          `Opportunity ${index} fitReport.missingSkills must be array`
        );
        assert.strictEqual(
          typeof opportunity.fitReport.interestAlignmentScore,
          "number",
          `Opportunity ${index} fitReport.interestAlignmentScore must be number`
        );
      });
      return payload;
    });

    const primaryOpportunity = feed.opportunities[0];
    assert.ok(primaryOpportunity.id, "Opportunity requires id");
    assert.ok(primaryOpportunity.title, "Opportunity requires title");
    assert.ok(primaryOpportunity.description, "Opportunity requires description");
    assert.ok(primaryOpportunity.score > 0, "Primary opportunity should expose score > 0");
    assert.ok(
      primaryOpportunity.returnOnEffort >= 0,
      "Primary opportunity should expose non-negative returnOnEffort"
    );
    assert.ok(primaryOpportunity.fitReport, "Primary opportunity fitReport missing");

    logPhase("Opportunity Detail API");
    await runStep(`GET /opportunities/${primaryOpportunity.id}`, async () => {
      const payload = await fetchJson(`http://localhost:4000/opportunities/${primaryOpportunity.id}`);
      assert.ok(payload.playbook, "Opportunity detail requires playbook");
      assert.ok(Array.isArray(payload.steps), "Opportunity detail requires steps array");
      assert.ok(payload.steps.length > 0, "Opportunity detail requires at least one step");
      assert.strictEqual(typeof payload.score, "number", "Opportunity detail score missing");
      assert.strictEqual(
        typeof payload.returnOnEffort,
        "number",
        "Opportunity detail returnOnEffort missing"
      );
      assert.ok(payload.fitReport, "Opportunity detail fitReport missing");
      assert.ok(
        Array.isArray(payload.fitReport.skillsMatched),
        "Detail fitReport.skillsMatched must be array"
      );
      assert.ok(
        Array.isArray(payload.fitReport.missingSkills),
        "Detail fitReport.missingSkills must be array"
      );
      assert.strictEqual(
        typeof payload.fitReport.interestAlignmentScore,
        "number",
        "Detail fitReport.interestAlignmentScore must be number"
      );
      return payload;
    });

    logPhase("Feedback Loop");
    await runStep(`POST /opportunities/${primaryOpportunity.id}/feedback`, async () => {
      const payload = await fetchJson(
        `http://localhost:4000/opportunities/${primaryOpportunity.id}/feedback`,
        {
          method: "POST",
          body: JSON.stringify({ rating: 5, feedback: "Automated validation" }),
        }
      );
      assert.strictEqual(payload.rating, 5, "Feedback rating should round-trip");
      return payload;
    });

    logPhase("Dashboard Route");
    await runStep("GET /dashboard", () => fetchStatus("http://localhost:3000/dashboard"));

    logPhase("Opportunity Detail Route");
    await runStep(
      `GET /opportunity/${primaryOpportunity.id}`,
      () => fetchStatus(`http://localhost:3000/opportunity/${primaryOpportunity.id}`)
    );

    console.log(`Scenario "${label}" passed.`);
  } finally {
    watcher.dispose();
    await killProcessTree(child.pid);
    await delay(500);
  }
};

const main = async () => {
  await runValidationScenario("openai-key-stub", { OPENAI_API_KEY: "demo-local-key" });
  await runValidationScenario("openai-missing", {}, ["OPENAI_API_KEY"]);
};

main()
  .then(() => {
    console.log("\nAll validation scenarios succeeded.\n");
    process.exit(0);
  })
  .catch((error) => {
    console.error("Validation failed:", error);
    process.exit(1);
  });
