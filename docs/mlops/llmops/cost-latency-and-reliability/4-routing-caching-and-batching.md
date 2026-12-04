---
sidebar_position: 4
slug: routing-caching-and-batching
title: Routing, Caching, and Batching
description: How to route requests by difficulty and risk, cache the right things with the right invalidation, and batch the work that does not need to be interactive.
---

# Routing, Caching, and Batching

The cheapest model call is the one you do not make.

Three techniques remove calls without removing capability: route each request to the smallest model that can handle it, cache answers and prefixes that are safe to reuse, and batch work that does not need to happen in the request path.

![A request is classified by intent, difficulty, and risk, then routed to a cache hit, a small model, a large model, or a human gate. A prompt prefix cache keeps the stable system prompt and tool definitions cheap to resend.](/img/mlops/routing-and-caching.svg)

## Routing

A router decides which path a request takes. It is a model call itself, so it has to earn its cost.

| Route | When | Cost |
|---|---|---|
| Cache hit | Same or equivalent request, fresh answer | Near zero |
| Small model | Status, tracking, FAQ, simple policy | Low |
| Large model | Disputes, multi-step, ambiguous policy | High |
| Human gate | Writes, identity, policy edge | Highest, but bounded |

### Route by difficulty, not by confidence

A model's self-reported confidence is poorly calibrated. Route on observable features:

| Feature | Signal |
|---|---|
| Intent class | Status and FAQ are usually simple |
| Number of tools likely needed | More tools, more reasoning |
| Conversation length | Long threads need more context |
| Presence of a dispute or emotion | Route up |
| Required action | Writes always route up or gate |
| Retrieved passage disagreement | Route up |

### The router is a cost too

If the router is a frontier model call on every request, you have added a turn to save a turn.

Cheaper options:

- a small classifier model,
- a rules table on intent and action,
- an embedding nearest-neighbor lookup against labeled examples,
- a cached classification per conversation.

Measure router accuracy like any other component. A router that sends 30% of simple requests to the large model is not saving much.

### Keep a shadow path

Route 5% of small-model traffic to the large model and compare. If quality is equal, widen the small-model lane. If it is worse, you have found the boundary with data instead of opinion.

## Caching

There are three different caches, and they fail in different ways.

### 1. Prompt prefix cache

The provider caches a stable prefix of the prompt — usually the system message and tool definitions.

| Requirement | Detail |
|---|---|
| Stable | Byte-identical across requests |
| First | At the start of the prompt |
| Large enough | Above the provider's minimum |
| Not secret-bearing | Do not put user data in a shared prefix |

Common cache killers:

```text
"Today is 2026-12-03T10:14:02Z."   ← changes every request
"Customer: Priya"                  ← per-user prefix
```

Move volatile values after the stable block.

### 2. Exact response cache

Cache the final answer keyed by a normalized request.

```text
key = hash(intent, normalized_question, policy_version, locale)
```

Use it for genuinely static questions: "what is your return window?" Not for "where is my order?"

### 3. Semantic cache

Return a stored answer when a new question is close enough in embedding space.

This is the most dangerous cache. "How long is the return window?" and "can I return after 90 days?" are semantically close and have different answers.

| Guard | Why |
|---|---|
| High similarity threshold | Avoid near-miss reuse |
| Same intent class | Prevent topic bleed |
| Same locale and segment | Policy differs by region |
| Freshness check | Stale answers are worse than slow ones |
| Never for personalized data | A cached answer can leak another user's facts |

Start with exact caching. Add semantic caching only with an eval set that measures wrong-answer reuse.

## What never to cache

| Data | Why |
|---|---|
| Order status, balances, stock | Changes by the second |
| Personalized answers | Cross-user leak |
| Anything behind authorization | Scope is per-session |
| Refund confirmations | Financial state |
| Policy answers past their version | Stale guidance |

A cache is a correctness decision, not only a performance one.

## Invalidation

A cache without invalidation is a slow bug.

| Cached item | Invalidated by |
|---|---|
| Policy answer | Policy document version change |
| Prompt prefix | Any edit to the system prompt or tools |
| Product FAQ | Catalog update |
| Semantic answer | Source document update |
| Embedding | Model or chunking change |

Tie the cache key to the version of the thing it depends on. `policy_version` in the key is cheaper than a purge job.

## Batching

Batching trades latency for throughput. Use it only where latency does not matter.

| Workload | Batch? |
|---|---|
| Live customer turns | No |
| Nightly eval suite | Yes |
| Embedding a document corpus | Yes |
| Re-scoring last week's traces | Yes |
| Sending notification emails | Yes, with a delay budget |
| Fraud checks before a refund | No |

Batching patterns:

| Pattern | Use |
|---|---|
| **Micro-batch** | Group requests within a 50–200 ms window |
| **Offline job** | Evals, backfills, re-embedding |
| **Queue with delay** | Notifications, digests |
| **Parallel fan-out** | Independent tool calls in one turn |

### Batching changes failure behavior

A failed batch retries the whole batch. Make batch items idempotent, and record per-item status so one bad item does not fail a thousand good ones.

## Measure the trade

Every optimization needs a before and after on both axes.

| Change | Cost | Latency | Quality |
|---|---|---|---|
| Route simple intents to small model | −45% | −50% | Measure |
| Stable prompt prefix | −25% | −20% | None |
| Exact answer cache | −10% | −80% on hits | None if key is right |
| Semantic cache | −15% | −80% on hits | Risk of wrong reuse |
| History summarization | −20% | −15% | Possible context loss |
| Fewer passages | −15% | −25% | Possible grounding loss |

If a change improves cost and latency but you have not measured quality, you have not finished the change.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Router is a frontier call | No net saving | Small classifier or rules |
| Timestamp in prefix | Cache never hits | Move to suffix |
| Semantic cache with no eval | Confident wrong answers | Threshold plus eval set |
| Caching personalized data | Cross-user leak | Cache only static content |
| No invalidation | Stale answers | Version in the key |
| Batching live turns | Added latency | Batch only offline work |
| Optimizing without quality check | Silent regression | Measure all three axes |
| Routing by self-confidence | Miscalibrated | Route on features |

## Lab: add one route and one cache

1. Pick the five most common intents in `support-agent`.
2. Label each as simple, complex, or risky.
3. Build a rules-based router for the simple ones.
4. Run the eval suite through the small model on those intents.
5. Compare quality, cost, and latency with the large model.
6. Add an exact response cache for one static FAQ.
7. Include `policy_version` in the cache key.
8. Change the policy version and confirm the cache misses.
9. Move one volatile field out of the system prompt.
10. Record the before and after for cost, latency, and quality.

## Checklist

- [ ] Routing is based on features, not self-reported confidence.
- [ ] The router costs less than it saves.
- [ ] A shadow path compares small and large models.
- [ ] The prompt prefix is stable, first, and byte-identical.
- [ ] Volatile values live after the stable prefix.
- [ ] Exact caching is keyed by content and version.
- [ ] Semantic caching has a threshold and an eval set.
- [ ] Personalized and live-state answers are never cached.
- [ ] Cache invalidation is tied to source versions.
- [ ] Batching is used only where latency does not matter.

Next: [put cost, latency, and reliability together in one operating plan](/docs/mlops/llmops/cost-latency-and-reliability/operating-support-agent-at-scale).
