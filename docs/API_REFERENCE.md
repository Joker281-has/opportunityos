# OpportunityOS API Reference

Base URL: `https://<render-app>.onrender.com`
Local development: `http://localhost:4000`

All endpoints exchange JSON. Errors return `{ "error": string }` with appropriate HTTP status codes.

## Authentication

- Current implementation uses the Supabase service role key. Future iterations can add user authentication tokens.

## Endpoints

### `GET /health`
Verifies the API is running.

**Response**
```
200 OK
{ "status": "ok" }
```

### `POST /profile/init`
Creates or updates a profile and returns the canonical profile object. The returned `id` must be cached client-side for subsequent requests.

**Request Body**
```
{
  "email": "founder@example.com",
  "name": "Opportunity Founder",
  "skills": ["Product Strategy", "Community"],
  "interests": ["Future of Work", "Creator Economy"],
  "userId": "optional-existing-profile-id"
}
```

**Response**
```
200 OK
{
  "id": "11111111-1111-1111-1111-111111111111",
  "email": "founder@example.com",
  "name": "Opportunity Founder",
  "skills": ["Product Strategy", "Community"],
  "interests": ["Future of Work", "Creator Economy"],
  "createdAt": "2024-01-01T00:00:00.000Z",
  "updatedAt": "2024-01-01T00:00:00.000Z"
}
```

### `GET /opportunities/feed`
Fetches the latest opportunities for a given user. Generates new opportunities if none exist.

**Query Parameters**
- `userId` (string, required)

**Response**
```
200 OK
{
  "opportunities": [
    {
      "id": "22222222-2222-2222-2222-222222222222",
      "userId": "11111111-1111-1111-1111-111111111111",
      "title": "Build a Community-Led Accelerator",
      "description": "Design and launch a lightweight digital accelerator...",
      "category": "Community",
      "difficulty": "medium",
      "estimatedTimeHours": 32,
      "estimatedCost": 1200,
      "vectorEmbedding": null,
      "createdAt": "2024-01-01T00:00:00.000Z",
      "score": 87.4,
      "returnOnEffort": 83.1,
      "fitReport": {
        "skillsMatched": ["Product Strategy"],
        "missingSkills": ["Lifecycle Marketing"],
        "interestAlignmentScore": 0.78
      }
    }
  ]
}
```

Scores are ranked highest-first. The backend applies multi-model routing, schema validation, pgvector similarity boosts, and deterministic fallbacks to guarantee the payload structure.

### `GET /opportunities/:id`
Retrieves an opportunity, its playbook, and ordered steps. If a playbook is missing, it will be generated and persisted before returning.

**Response**
```
200 OK
{
  "opportunity": { ... },
  "playbook": {
    "id": "33333333-3333-3333-3333-333333333333",
    "opportunityId": "22222222-2222-2222-2222-222222222222",
    "title": "Community Accelerator Launch Playbook",
    "summary": "A tactical launch plan...",
    "createdAt": "2024-01-01T00:00:00.000Z"
  },
  "steps": [
    {
      "id": "44444444-4444-4444-4444-444444444444",
      "playbookId": "33333333-3333-3333-3333-333333333333",
      "stepNumber": 1,
      "content": "Interview 5 target members...",
      "createdAt": "2024-01-01T00:00:00.000Z"
    }
  ],
  "score": 87.4,
  "returnOnEffort": 83.1,
  "fitReport": {
    "skillsMatched": ["Product Strategy"],
    "missingSkills": ["Lifecycle Marketing"],
    "interestAlignmentScore": 0.78
  }
}
```

Use the top-level `score`/`returnOnEffort` for UI highlighting, and the `fitReport` fields for the skills gap analysis/interest alignment experiences.

### `GET /opportunities/:id/affiliate`
Returns any affiliate link templates attached to an opportunity. Links are generated automatically during enrichment when matching keywords are detected (software, tools, training, services).

**Response**
```
200 OK
{
  "links": [
    {
      "id": "afl_01",
      "opportunityId": "22222222-2222-2222-2222-222222222222",
      "url": "https://partners.opportunityos.ai/software-suite?oid=...",
      "commissionRate": 25,
      "source": "Software Stack",
      "createdAt": "2024-01-01T00:00:00.000Z"
    }
  ]
}
```

### `GET /billing/products`
Lists the active monetization plans. Responses are deterministic in fallback mode to keep validations predictable.

**Response**
```
200 OK
{
  "products": [
    {
      "id": "eeee1111-2222-3333-4444-555566667777",
      "name": "Pro Monthly",
      "description": "Unlock all premium automations...",
      "priceCents": 1200,
      "interval": "monthly"
    },
    {
      "id": "ffff1111-2222-3333-4444-555566667777",
      "name": "Pro Yearly",
      "description": "Yearly plan with two months free...",
      "priceCents": 10000,
      "interval": "yearly"
    }
  ]
}
```

### `POST /billing/checkout`
Creates a simulated checkout session and returns a deterministic Stripe-style URL.

**Request Body**
```
{
  "userId": "11111111-1111-1111-1111-111111111111",
  "productId": "eeee1111-2222-3333-4444-555566667777"
}
```

**Response**
```
200 OK
{
  "url": "https://checkout.opportunityos.local/checkout?user=...&product=...&session=...",
  "product": { ... }
}
```

### `POST /billing/webhook`
Simulates the Stripe webhook used after successful checkout. Activates the subscription, calculates the renewal date, and logs a revenue event.

**Request Body**
```
{
  "userId": "11111111-1111-1111-1111-111111111111",
  "productId": "eeee1111-2222-3333-4444-555566667777"
}
```

**Response**
```
200 OK
{
  "subscription": {
    "id": "sub_01",
    "userId": "11111111-1111-1111-1111-111111111111",
    "productId": "eeee1111-2222-3333-4444-555566667777",
    "status": "active",
    "renewsAt": "2025-12-01T00:00:00.000Z"
  }
}
```

### `GET /billing/status`
Returns the current subscription status for a user. Used by the frontend paywall before rendering gated features.

**Query Parameters**
- `userId` (string, required)

**Response**
```
200 OK
{
  "status": "active",
  "subscription": {
    "id": "sub_01",
    "productId": "eeee1111-2222-3333-4444-555566667777",
    "status": "active",
    "renewsAt": "2025-12-01T00:00:00.000Z",
    "product": {
      "name": "Pro Monthly",
      "priceCents": 1200,
      "interval": "monthly"
    }
  }
}
```

### `POST /billing/cancel`
Cancels the active subscription and marks future renewals as inactive.

**Request Body**
```
{
  "userId": "11111111-1111-1111-1111-111111111111"
}
```

**Response**
```
200 OK
{
  "subscription": {
    "id": "sub_01",
    "status": "canceled"
  }
}
```

### `POST /opportunities/:id/feedback`
Records qualitative and quantitative feedback for an opportunity’s playbook.

**Request Body**
```
{
  "rating": 5,
  "feedback": "Loved the structured cadence."
}
```

**Response**
```
201 Created
{
  "id": "77777777-7777-7777-7777-777777777777",
  "opportunityId": "22222222-2222-2222-2222-222222222222",
  "rating": 5,
  "feedback": "Loved the structured cadence.",
  "createdAt": "2024-01-01T00:00:00.000Z"
}
```

### `GET /graph/user/:userId`
Builds and returns the opportunity graph for a given user. The graph contains user, skill, and opportunity nodes with weighted edges describing proficiency and importance relationships. Calling this endpoint also ensures the user has a fresh feed, including deterministic generation when AI providers are unavailable.

**Path Parameters**
- `userId` (string, required)

**Response**
```
200 OK
{
  "nodes": [
    { "id": "11111111-1111-1111-1111-111111111111", "type": "user", "label": "Opportunity Founder" },
    { "id": "88888888-8888-8888-8888-888888888888", "type": "skill", "label": "Community Building" },
    {
      "id": "22222222-2222-2222-2222-222222222222",
      "type": "opportunity",
      "label": "Build a Community-Led Accelerator",
      "score": 87.4,
      "returnOnEffort": 83.1
    }
  ],
  "edges": [
    {
      "id": "user-skill-11111111-1111-1111-1111-111111111111-88888888-8888-8888-8888-888888888888",
      "from": "11111111-1111-1111-1111-111111111111",
      "to": "88888888-8888-8888-8888-888888888888",
      "weight": 8,
      "label": "Proficiency 4/5"
    },
    {
      "id": "skill-opportunity-88888888-8888-8888-8888-888888888888-22222222-2222-2222-2222-222222222222",
      "from": "88888888-8888-8888-8888-888888888888",
      "to": "22222222-2222-2222-2222-222222222222",
      "weight": 10,
      "label": "Importance 5/5"
    }
  ]
}
```

Nodes include optional `score`/`returnOnEffort` fields for opportunity ranking overlays. Community surfaces introduce additional node types (`community_opportunity`, `creator`) that mirror marketplace listings and social relationships. Edge weights are normalized to 1–10 for straightforward visualization sizing.

### `GET /market/recent`
Provides the market intelligence pulse used by the dashboard revenue engine. Results include the most recent opportunities, tag/source counts, and 24-hour ingestion totals.

**Response**
```
200 OK
{
  "recent": [
    {
      "opportunity": {
        "id": "op_01",
        "title": "Automate Your Creator Stack",
        "category": "Automation",
        "difficulty": "medium",
        "estimatedTimeHours": 10,
        "estimatedCost": 500
      },
      "meta": {
        "source": "Software Stack",
        "tags": ["automation", "software"],
        "popularity": 92,
        "roiScore": 18
      }
    }
  ],
  "last24hCount": 5,
  "tagCounts": {
    "automation": 3,
    "training": 2
  },
  "sourceCounts": {
    "Software Stack": 3,
    "Reddit": 2
  }
}
```

### `POST /market/ingest`
Triggers the market intelligence ingestion worker. Returns the number of new opportunities created during the run.

**Response**
```
200 OK
{ "created": 4 }
```

### `POST /community/opportunities`
Creates a community opportunity owned by the authenticated user. The backend enriches the payload with embeddings, derived skills, ROI heuristics, and review/follower aggregates.

**Request Body**
```
{
  "userId": "11111111-1111-1111-1111-111111111111",
  "title": "Launch an Accountability Circle",
  "description": "Teach members how to run peer accountability cohorts with weekly playbooks.",
  "steps": ["Define target customer", "Design weekly ritual", "Recruit champions"],
  "skills": ["community", "facilitation"],
  "roi": 4.5,
  "difficulty": 3
}
```

**Response**
```
201 Created
{
  "opportunity": {
    "id": "c1111111-2222-3333-4444-555555555555",
    "userId": "11111111-1111-1111-1111-111111111111",
    "title": "Launch an Accountability Circle",
    "description": "Teach members how to run peer accountability cohorts with weekly playbooks.",
    "steps": ["Define target customer", "Design weekly ritual", "Recruit champions"],
    "skills": ["community", "facilitation"],
    "roi": 4.5,
    "difficulty": 3,
    "averageRating": null,
    "reviewCount": 0,
    "createdAt": "2024-01-01T00:00:00.000Z"
  }
}
```

### `GET /community/opportunities`
Lists community opportunities with optional filters (`trending`, `new`, `top-rated`). The response embeds creator metadata, follower counts, follow state, and rating aggregates.

**Query Parameters**
- `filter` (optional) — defaults to `trending`
- `viewerId` (optional) — enriches follow state when provided

**Response**
```
200 OK
{
  "opportunities": [
    {
      "opportunity": {
        "id": "c1111111-2222-3333-4444-555555555555",
        "userId": "11111111-1111-1111-1111-111111111111",
        "title": "Launch an Accountability Circle",
        "description": "Teach members how to run peer accountability cohorts with weekly playbooks.",
        "steps": ["Define target customer", "Design weekly ritual", "Recruit champions"],
        "skills": ["community", "facilitation"],
        "roi": 4.5,
        "difficulty": 3,
        "averageRating": 4.8,
        "reviewCount": 12,
        "createdAt": "2024-01-01T00:00:00.000Z"
      },
      "creator": {
        "id": "11111111-1111-1111-1111-111111111111",
        "name": "Community Creator"
      },
      "creatorProfile": {
        "userId": "11111111-1111-1111-1111-111111111111",
        "headline": "Accountability Architect",
        "avatarUrl": null
      },
      "followerCount": 128,
      "isFollowing": true
    }
  ]
}
```

### `GET /community/opportunities/:id`
Returns a community opportunity detail payload including steps, skills, creator metadata, follower counts, review history, and the viewer’s existing review/follow state.

**Query Parameters**
- `viewerId` (optional)

**Response**
```
200 OK
{
  "opportunity": { ... },
  "creator": { ... },
  "creatorProfile": { ... },
  "followerCount": 128,
  "isFollowing": true,
  "reviews": [{ "id": "r1", "userId": "...", "rating": 5, "comment": "Incredible playbook" }],
  "viewerReview": null
}
```

### `POST /community/opportunities/:id/review`
Creates or updates the calling user’s review. The endpoint enforces one review per user per opportunity.

**Request Body**
```
{
  "userId": "11111111-1111-1111-1111-111111111111",
  "rating": 5,
  "comment": "Incredible playbook"
}
```

**Response**
```
201 Created
{
  "review": {
    "id": "r1",
    "userId": "11111111-1111-1111-1111-111111111111",
    "opportunityId": "c1111111-2222-3333-4444-555555555555",
    "rating": 5,
    "comment": "Incredible playbook"
  },
  "opportunity": {
    "id": "c1111111-2222-3333-4444-555555555555",
    "averageRating": 4.9,
    "reviewCount": 13
  }
}
```

### `POST /community/follow/:userId`
Toggles the follower relationship for the authenticated viewer and the target creator.

**Request Body**
```
{
  "followerId": "11111111-1111-1111-1111-111111111111"
}
```

**Response**
```
200 OK
{
  "isFollowing": true,
  "followerCount": 129
}
```

### `GET /community/social`
Returns a social feed snapshot anchored on the viewer’s follow graph.

**Query Parameters**
- `viewerId` (string, required)

**Response**
```
200 OK
{
  "followingCreators": [{ "userId": "...", "profile": { ... }, "followerCount": 128 }],
  "recommendedCreators": [{ ... }],
  "topContributors": [{ "userId": "...", "followerCount": 320, "opportunityCount": 4 }],
  "activity": [{ "id": "review-r1", "type": "review", "message": "New review (5★) from ..." }],
  "newCommunity": [{ ... }],
  "highRatedReviews": [{ "id": "r1", "rating": 5, "comment": "Incredible playbook" }],
  "fromFollowing": [{ ... }]
}
```

### `POST /agents/jobs`
Queues an opportunity agent run. Provide either a first-party `opportunityId` or a `communityOpportunityId`, along with the caller’s `userId`.

**Request Body**
```
{
  "userId": "11111111-1111-1111-1111-111111111111",
  "opportunityId": "opportunity-id-123",
  "communityOpportunityId": "optional-community-id-456"
}
```

**Response**
```
201 Created
{
  "job": {
    "id": "job-id-123",
    "userId": "11111111-1111-1111-1111-111111111111",
    "opportunityId": "opportunity-id-123",
    "status": "queued",
    "progress": 0,
    "log": "[2024-01-01T00:00:00.000Z] Job created"
  },
  "outputs": []
}
```

### `GET /agents/jobs`
Lists agent jobs for the specified user.

**Query Parameters**
- `userId` — required user identifier

**Response**
```
200 OK
{
  "jobs": [
    {
      "id": "job-id-123",
      "userId": "11111111-1111-1111-1111-111111111111",
      "opportunityId": "opportunity-id-123",
      "status": "success",
      "progress": 100,
      "log": "[2024-01-01T00:00:00.000Z] Job created\n[2024-01-01T00:00:05.000Z] Agent run completed successfully"
    }
  ]
}
```

### `GET /agents/jobs/:id`
Returns job metadata and structured outputs.

**Response**
```
200 OK
{
  "job": {
    "id": "job-id-123",
    "status": "success",
    "progress": 100,
    "log": "[2024-01-01T00:00:05.000Z] Agent run completed successfully"
  },
  "outputs": [
    {
      "id": "output-1",
      "step": "context",
      "output": {
        "title": "Launch an Accountability Circle",
        "steps": [{ "number": 1, "content": "Frame execution" }]
      }
    }
  ]
}
```

### `POST /agents/jobs/:id/cancel`
Cancels a queued or running job. Completed jobs remain unchanged.

**Response**
```
200 OK
{
  "job": {
    "id": "job-id-123",
    "status": "canceled",
    "progress": 100,
    "log": "[2024-01-01T00:00:05.000Z] Job canceled by user"
  }
}
```

### `GET /discovery/pulse`
Summarizes the marketplace flywheel for dashboards and discovery widgets.

**Response**
```
200 OK
{
  "creatorRank": [{ "userId": "...", "score": 128.4, "followers": 320 }],
  "hotOpportunities": [{ "opportunityId": "c1111111-2222-3333-4444-555555555555", "score": 92.5 }],
  "networkInfluence": [{ "userId": "...", "influence": 540 }],
  "socialSimilarity": [{ "sourceUserId": "...", "targetUserId": "...", "similarity": 0.63 }],
  "trendingTags": ["community", "automation", "accountability"]
}
```

## Error Codes

| Status | Description |
| --- | --- |
| 400 | Missing or invalid parameters |
| 404 | Resource not found |
| 500 | Unexpected server error |

Errors always include an `error` field describing the failure.

## Embeddings & Similarity Search

- Every opportunity persists a 1,536-dimension vector embedding. When AI providers are unavailable, a deterministic embedding stub prevents null data.
- A pgvector IVFFlat index (`opportunities_vector_idx`) powers the Supabase RPC `search_opportunities_by_embedding(query, target_user, limit)` which returns the nearest opportunities ordered by `<->` distance.
- The backend consumes this RPC to boost feed ranking; clients can call the RPC directly for related-opportunity features if needed.
