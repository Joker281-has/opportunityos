const { spawn } = require("node:child_process");
const { setTimeout: delay } = require("node:timers/promises");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

const rootDir = path.resolve(__dirname, "..");
const backendDist = path.resolve(rootDir, "backend", "dist", "index.js");

if (!fs.existsSync(backendDist)) {
  console.error("Backend build artifacts not found. Run \"npm run build\" before validate-graph.");
  process.exit(1);
}

const ciFlag = (process.env.CI ?? "").toLowerCase();
const isCI = ciFlag === "true" || ciFlag === "1";

const defaultEnv = {
  SUPABASE_URL: "http://localhost",
  SUPABASE_SERVICE_KEY: "dummy",
  OPENAI_API_KEY: "",
  DEEPSEEK_API_KEY: "",
  NODE_ENV: "test",
  PORT: "4100",
};

const logPhase = (title) => console.log(`\n-- ${title} --`);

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
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch (error) {
      if (isCI) {
        console.warn("Failed to terminate process", error);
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

const validateGraph = async () => {
  const env = {
    ...process.env,
    ...defaultEnv,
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

    const profileEmail = "graph-validator@example.com";
    const baseUrl = "http://localhost:4100";

    logPhase("Profile Initialization");
    const profile = await fetchJson(`${baseUrl}/profile/init`, {
      method: "POST",
      body: JSON.stringify({
        email: profileEmail,
        name: "Graph Validator",
        skills: ["Strategy", "Automation", "Community"],
        interests: ["Growth", "Systems"],
      }),
    });

    assert.ok(profile.id, "Profile should include id");

    logPhase("Opportunity Seeding");
    const feed = await fetchJson(
      `${baseUrl}/opportunities/feed?userId=${encodeURIComponent(profile.id)}`
    );
    assert.ok(Array.isArray(feed.opportunities), "Feed response malformed");

    logPhase("Graph Fetch");
    const graph = await fetchJson(`${baseUrl}/graph/user/${encodeURIComponent(profile.id)}`);

    assert.ok(Array.isArray(graph.nodes), "Graph must include nodes array");
    assert.ok(Array.isArray(graph.edges), "Graph must include edges array");
    assert.ok(graph.nodes.length > 0, "Graph should not be empty");

    const userNodes = graph.nodes.filter((node) => node.type === "user");
    const opportunityNodes = graph.nodes.filter((node) => node.type === "opportunity");
    const skillNodes = graph.nodes.filter((node) => node.type === "skill");

    assert.strictEqual(userNodes.length, 1, "Graph must contain a single user node");
    assert.ok(opportunityNodes.length > 0, "Graph must include opportunity nodes");
    assert.ok(skillNodes.length > 0, "Graph must include skill nodes");

    const userSkillEdges = graph.edges.filter((edge) => edge.from === profile.id);
    const skillToOpportunityEdges = graph.edges.filter((edge) => {
      return skillNodes.some((skill) => skill.id === edge.from) &&
        opportunityNodes.some((opportunity) => opportunity.id === edge.to);
    });

    assert.ok(userSkillEdges.length > 0, "Graph must include edges from user to skills");
    assert.ok(
      skillToOpportunityEdges.length > 0,
      "Graph must include edges from skills to opportunities"
    );

    console.log("Graph validation succeeded.");
  } finally {
    await killProcessTree(server.pid);
    await delay(500);
  }
};

validateGraph()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("Graph validation failed:", error);
    process.exit(1);
  });
