# Multi-Agent Orchestration

## Frontend Integration
- Opportunity detail pages (`/opportunity/[id]` and `/community/[id]`) surface a **Generate Multi-Agent Workflow** call-to-action. Signed-out viewers are redirected to login before orchestration begins.
- The button posts to `/multi-agent/workflows` and stashes the returned plan in `sessionStorage` before navigating to `/agents/multi?id={planId}`.
- `app/agents/multi/page.tsx` renders the viewer experience: combined deliverable, segmentation timeline, collaboration notes, telemetry snapshot, and quick links back to the agent console or originating opportunity.
- The viewer listens to `fetchMultiAgentSafety()` so safety signals appear immediately and remain available across refreshes.

## Combined Deliverable Construction
- Segment synthesis groups sanitized opportunity steps into clusters of three, generating labels, shared insights, and explicit handoffs.
- `combinedDeliverable` composes:
  - `executiveSummary` anchored to opportunity title and difficulty lane.
  - `recommendedTimeline` aligning each segment to a duration floor of six hours.
  - `sharedArtifacts` summarizing per-segment insights for downstream coordination.
- Segments feed `collaborationNotes` so the viewer can map agent-to-agent handoffs without rehydrating backend state.

## Workflow Lifecycle
1. Frontend triggers `runMultiAgentWorkflow(opportunityId, { userId, community? })`.
2. Backend normalises context (core opportunity vs. community listing) and synthesises segments/deliverable.
3. Plan is cached in memory (most recent 10) and fingerprinted for guardrail tracking.
4. Viewer fetches `/multi-agent/workflows/{planId}` to hydrate UI, and polls `/multi-agent/safety` for telemetry.
5. Safety panel elevates anomaly flags, fallback activations, and cycle detection outcomes so operators can respond before scaling automation.
