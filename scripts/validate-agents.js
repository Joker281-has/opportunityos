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
	if (!proc) {
		return;
	}

	if (proc.exitCode !== null || proc.killed) {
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

	throw new Error("Backend failed to become ready for agent validation");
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

const pollAgentJob = async (jobId, label) => {
	const maxAttempts = 20;
	for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
		const detail = await fetchJson(`/agents/jobs/${jobId}`);
		const status = detail.job?.status;
		if (!status) {
			throw new Error(`${label} polling failed: missing status`);
		}

		if (["success", "failed", "canceled"].includes(status)) {
			return detail;
		}

		await sleep(1000);
	}

	throw new Error(`${label} polling timed out`);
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

		log("Initializing profile");
		const uniqueId = randomUUID();
		const profile = await fetchJson("/profile/init", {
			method: "POST",
			body: JSON.stringify({
				email: `agent-${uniqueId}@example.com`,
				name: "Agent Validator",
				skills: ["automation", "ops"],
				interests: ["synthesis", "growth"],
			}),
		});
		const userId = profile?.id;
		assert(userId, "Profile initialization failed");

		log("Fetching opportunity feed");
		const feed = await fetchJson(`/opportunities/feed?userId=${encodeURIComponent(userId)}`);
		assert(Array.isArray(feed.opportunities), "Opportunity feed missing opportunities array");
		assert(feed.opportunities.length > 0, "Opportunity feed returned no opportunities");
		const opportunityId = feed.opportunities[0].id;
		assert(opportunityId, "Opportunity ID missing");

		log("Queueing direct agent job");
		const directJob = await fetchJson("/agents/jobs", {
			method: "POST",
			body: JSON.stringify({ userId, opportunityId }),
		});
		assert(directJob.job?.id, "Direct agent job creation failed");
		const resolvedDirect = await pollAgentJob(directJob.job.id, "direct agent job");
		assert(resolvedDirect.job.status === "success", "Direct agent job did not succeed");
		assert(resolvedDirect.outputs.length >= 3, "Direct agent job missing expected outputs");

		log("Creating community opportunity for promotion test");
		const community = await fetchJson("/community/opportunities", {
			method: "POST",
			body: JSON.stringify({
				userId,
				title: "Agent Validation Opportunity",
				description: "Scripted scenario to validate community promotion into agent workflow.",
				steps: ["Frame execution", "Activate resources", "Launch iteration"],
				skills: ["orchestration", "enablement"],
				roi: 4.1,
				difficulty: 3,
			}),
		});
		const communityId = community?.opportunity?.id;
		assert(communityId, "Community opportunity creation failed");

		log("Queueing community-sourced agent job");
		const communityJob = await fetchJson("/agents/jobs", {
			method: "POST",
			body: JSON.stringify({ userId, communityOpportunityId: communityId }),
		});
		assert(communityJob.job?.id, "Community agent job creation failed");
		const resolvedCommunity = await pollAgentJob(communityJob.job.id, "community agent job");
		assert(resolvedCommunity.job.status === "success", "Community agent job did not succeed");
		assert(
			resolvedCommunity.outputs.some((output) => output.step === "context"),
			"Community agent job missing context output"
		);

		log("Validating agent job history endpoint");
		const history = await fetchJson(`/agents/jobs?userId=${encodeURIComponent(userId)}`);
		assert(Array.isArray(history.jobs), "Agent history response missing jobs array");
		const jobIds = history.jobs.map((entry) => entry.id);
		assert(jobIds.includes(directJob.job.id), "Direct agent job missing from history list");
		assert(jobIds.includes(communityJob.job.id), "Community agent job missing from history list");
		const firstLog = history.jobs[0]?.log;
		assert(typeof firstLog === "string", "Agent history entry missing log field");

		console.log("\nAgent validation completed successfully.\n");
	} finally {
		await stopBackend(backendProcess);
	}
};

main().catch((error) => {
	console.error("Agent validation failed:", error);
	process.exit(1);
});
