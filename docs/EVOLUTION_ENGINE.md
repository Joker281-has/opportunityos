# Evolution Engine Extensions

## Multi-Agent Touchpoints
- Evolution proposals can now reference multi-agent deliverables via cached fingerprints to understand how schema changes influence orchestration outputs.
- Generated plans expose `combinedDeliverable` timelines that the evolution engine can inspect to recommend new tables or indexes for workflow tracking.

## Safety-Aware Expansion
- Safety telemetry feeds (`/multi-agent/safety`) are ingested alongside evolution metrics so high anomaly rates can pause automated migrations.
- Fingerprints and cycle records give the evolution engine an immutable audit trail before suggesting structural changes.

## Frontend Surfacing
- Opportunity detail CTAs connect schema evolution outcomes directly to operator workflows, ensuring new fields land in collaborative planning surfaces immediately.
- The multi-agent viewer highlights guardrails, giving evolution reviewers a fast feedback loop when automation pushes boundaries.
