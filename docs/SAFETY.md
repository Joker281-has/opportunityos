# Safety Telemetry

## Snapshot Semantics
- `status` toggles between `safe` and `needs_attention` based on cycle detection, anomaly flags, or runaway counters.
- `triggerReason` stores the latest anomaly message promoted to the UI badge.
- `guardrailSummary` documents the enforced controls (segment chunking, step caps, similarity checks).
- `fallbackActive`, `fallbackActivations`, and `fallbackLastTriggeredAt` reveal when synthetic steps were injected because upstream data was sparse.
- `cyclesDetected` lists recent fingerprints where repeated steps crossed segments and required manual review.
- `recentPlanFingerprints` logs the hashed plan composition so regression tooling can track drift without leaking raw steps.

## Guardrail Thresholds
- Segments chunk at a hard size of three focus steps.
- `maxStepCap` is pinned to 18; surpassing it increments `runawayGenerationCounter`.
- Generating more than six segments adds an `Expansion threshold exceeded` anomaly flag.
- Repeated step text across segments triggers cycle detection and promotes a guardrail alert.
- High similarity (half or fewer unique segment labels) is flagged for review.

## Validation Hooks
- `scripts/validate-multiagent.js` asserts plan structure, segment hygiene, and safety snapshot completeness.
- CI now runs `npm run validate:multiagent` alongside existing suites to guard against regression in orchestration safety.
- Fallback counters and anomaly logs are capped (12 entries) to prevent unbounded telemetry growth.
