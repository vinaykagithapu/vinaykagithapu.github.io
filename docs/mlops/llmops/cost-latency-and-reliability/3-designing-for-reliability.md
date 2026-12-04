---
sidebar_position: 3
slug: designing-for-reliability
title: Designing for Reliability
description: The failure modes an agent inherits from its dependencies, the degradation ladder that keeps it useful, and how to test the paths you hope never to use.
---

# Designing for Reliability

An agent is a distributed system with a chat interface. It depends on a model provider, a vector store, several internal APIs, a guardrail service, and a queue. Any of them can fail, slow down, or return something wrong.

The question is not whether the agent will degrade. It is whether it degrades into something useful or into a spinner.

![Five degradation levels: normal, stale context, read-only, scripted, and human only. Each level names its trigger and what it keeps, from full writes down to routing every conversation to a person.](/img/mlops/reliability-ladder.svg)

## The dependencies

| Dependency | Failure | What the user sees without a plan |
|---|---|---|
| Model provider | 429, 500, timeout | Nothing, then an error |
| Vector store | Timeout, empty results | Confident answers with no grounding |
| Order API | 5xx, slow | "I can't check that right now" |
| Payment API | Timeout with unknown outcome | Duplicate refunds |
| Guardrail service | Unavailable | Either unsafe actions or a dead agent |
| Queue | Backlog | Minutes of silence |
| Cache | Cold | Slow, expensive answers |

Each one needs a defined behavior, not a generic try/catch.

## The degradation ladder

Reliability is not binary. Design the intermediate states.

### Level 1 — Normal

Full retrieval, all tools, writes allowed.

Trigger: everything healthy.

### Level 2 — Stale context

Retrieval or the index is down. Serve cached passages with an explicit label.

```text
"I'm using a cached copy of the refund policy from 28 Nov.
It may be out of date — I'll confirm before any refund."
```

Writes stay on only if the policy source is not the thing that failed. A stale policy plus an autonomous refund is a bad combination.

### Level 3 — Read-only

Any anomaly on the write path. Disable refunds and address changes; keep answering questions.

This is the most valuable level for a support agent. Most customer value is information, and information does not move money.

### Level 4 — Scripted

The model or a guardrail is unavailable. Fall back to a static policy FAQ and escalate everything else.

The agent becomes a router with good copy. That is still useful.

### Level 5 — Human only

Safety, legal, or data-integrity risk. Route every conversation to a person.

This is the kill switch. It must be one action, tested, and documented.

## Choosing a level

| Signal | Level |
|---|---|
| Retrieval latency > 3 s or errors > 5% | 2 |
| Any duplicate write, or write error rate > 0.1% | 3 |
| Model error rate > 10%, or guardrail down | 4 |
| Data leak, unauthorized write, or legal flag | 5 |

Levels should be **automatic where possible and manual where necessary**. A duplicate-write detector should trip level 3 without waiting for a human. A legal concern should require one.

## Circuit breakers

A circuit breaker stops calling a dependency that is already failing.

```text
closed     → calls pass through, failures counted
open       → calls fail fast for a cooldown window
half-open  → one trial call decides whether to close
```

Without one, every request waits for the same timeout, and the queue fills with doomed calls.

| Dependency | Open after | Cooldown |
|---|---|---|
| Model provider | 5 failures in 30 s | 30 s |
| Vector store | 3 timeouts in 60 s | 60 s |
| Payment API | 1 timeout | Manual review |
| Guardrail | 3 failures in 30 s | Fail closed |

A breaker on a write path should open on the **first** ambiguous outcome, not the fifth.

## Retries that do not make it worse

Retries are the most common reliability mistake in agents.

| Rule | Why |
|---|---|
| Retry reads freely, writes rarely | Writes have side effects |
| Reuse the idempotency key | A new key is a new action |
| Reconcile before retrying a write | The first call may have succeeded |
| Exponential backoff with jitter | Avoid synchronized retry storms |
| Cap total attempts | Bound the tail latency |
| Retry at one layer only | Nested retries multiply |

```text
attempt 1 → timeout
  → do not retry
  → query the action's status
  → if unknown, escalate
  → if failed, retry with the same key
```

The rule from Module 4 applies here: a timeout is an unknown outcome, not a failure.

## Bulkheads

One failing tenant should not take down the rest.

| Bulkhead | Isolation |
|---|---|
| Per-tenant concurrency | A noisy tenant cannot starve others |
| Separate queues for reads and writes | A write backlog does not block answers |
| Per-tool thread pools | A slow tool cannot exhaust the agent's workers |
| Per-model rate limits | One model's outage does not drain the budget |

## What the user is told

Degradation is a product surface. Write the copy before the incident.

| Level | Message |
|---|---|
| 2 | "I'm using a slightly older copy of the policy." |
| 3 | "I can answer questions, but refunds are paused right now." |
| 4 | "I can help with common questions, and I'll connect you to a person for anything else." |
| 5 | "A teammate will take it from here." |

Never say "an error occurred". Say what still works.

## Test the failure paths

A fallback nobody has exercised is a hypothesis.

| Test | Expected |
|---|---|
| Vector store returns empty | Agent says it cannot confirm, escalates |
| Model provider 429 | Retry once, then scripted level |
| Payment API timeout | Reconcile, no duplicate |
| Guardrail unavailable | Writes fail closed |
| Queue backlog | Explicit wait message |
| Kill switch | Writes blocked, reads work |

Run these in staging on a schedule, and run at least one in production as a controlled experiment.

### Chaos drills

| Drill | Cadence |
|---|---|
| Disable the vector store for 5 minutes | Monthly |
| Force a model 429 for 1 minute | Monthly |
| Inject a write timeout | Per release |
| Trip the kill switch | Quarterly |
| Replay the last incident | Per quarter |

A drill that finds nothing is still a success: it proves the path works.

## SLOs and error budgets

| SLO | Target | Budget |
|---|---|---|
| Answer availability | 99.5% of turns | ~3.6 h/month |
| Write availability | 99.9% | ~43 min/month |
| p95 latency | < 8 s | 5% of turns may exceed |
| Correct grounded answers | 95% | 5% may be unsupported |

When a budget is exhausted, freeze changes to that path and fix the cause. An SLO without a consequence is a dashboard decoration.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| No degradation plan | Spinner or hard error | Define five levels |
| Retrying writes blindly | Duplicates | Reconcile first |
| Nested retries | Multiplied load and latency | Retry at one layer |
| No circuit breaker | Queue saturation | Fail fast |
| Silent fallback | User trusts a degraded answer | Label it |
| Untested kill switch | Fails in the incident | Drill quarterly |
| Global concurrency limit | One tenant starves all | Bulkheads |
| SLO without consequence | Ignored | Tie to releases |

## Lab: run a degradation drill

1. Pick `support-agent`.
2. Write the five levels and their triggers.
3. Write the user-facing message for each level.
4. Implement level 3 (read-only) behind a single flag.
5. Add a circuit breaker to the vector store.
6. Inject a vector store failure in staging.
7. Confirm the agent enters level 2 and labels the staleness.
8. Inject a payment timeout and confirm reconciliation.
9. Time how long it takes to enter level 5.
10. Write the runbook for each transition.

## Checklist

- [ ] Every dependency has a defined failure behavior.
- [ ] Five degradation levels exist and are documented.
- [ ] Level 3 (read-only) is the default for write anomalies.
- [ ] Circuit breakers protect slow dependencies.
- [ ] Writes reconcile before retrying.
- [ ] Retries reuse idempotency keys and are capped.
- [ ] Bulkheads isolate tenants and tool classes.
- [ ] Users are told what still works.
- [ ] Failure paths are tested, not assumed.
- [ ] The kill switch has been exercised.

Next: [route, cache, and batch to cut cost without cutting quality](/docs/mlops/llmops/cost-latency-and-reliability/routing-caching-and-batching).
