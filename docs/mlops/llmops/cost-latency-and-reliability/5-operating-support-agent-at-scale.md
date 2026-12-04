---
sidebar_position: 5
slug: operating-support-agent-at-scale
title: Operating support-agent at Scale
description: A capacity and cost plan for support-agent, the four numbers that define its operating envelope, and the monthly review that keeps cost, latency, quality, and reliability in balance.
---

# Operating `support-agent` at Scale

The previous pages optimized one axis at a time. Production requires all of them at once, with a plan you can defend in a budget meeting and an incident review.

This page is that plan.

![Four gauges define the operating envelope: cost per resolved turn at 1.59 cents against a 2 cent ceiling, p95 latency at 6.8 seconds against 8 seconds, resolve rate at 88% against an 85% floor, and unsafe actions at zero. Peak load is 3.2 times median with capacity for 5 times.](/img/mlops/operating-envelope.svg)

## Start from demand

Capacity planning starts with traffic, not with models.

| Input | Value | Source |
|---|---|---|
| Conversations per day | 18,000 | Product analytics |
| Turns per conversation | 2.4 | Trace data |
| Turns per day | 43,200 | Derived |
| Peak factor | 3.2× median | Hourly histogram |
| Peak turns per minute | 96 | Derived |
| Model calls per turn | 1.6 | Span data |
| Peak model calls per minute | 154 | Derived |

Two things to notice:

1. **Peak is not average.** A system sized for the median falls over at 10 a.m. Monday.
2. **Model calls per turn is greater than one.** Retries and multi-step turns mean the model-call rate is the real capacity unit.

## Size the system

| Resource | Peak demand | Headroom | Provisioned |
|---|---|---|---|
| Agent workers | 96 turns/min | 2× | 192 |
| Model concurrency | 154 calls/min | 2× | 308 |
| Vector store QPS | 96 | 2× | 192 |
| Write queue | 12 writes/min | 4× | 48 |
| Database connections | 96 | 1.5× | 144 |

Headroom is not waste. It is the difference between a spike and an incident.

### The write path gets more headroom

Reads degrade gracefully: a slow answer is still an answer. Writes do not. A queued refund can time out, retry, and duplicate.

Give the write path:

- its own queue,
- its own concurrency limit,
- a longer timeout with reconciliation,
- a lower load-shedding threshold.

## Unit economics

| Line | Value |
|---|---|
| Cost per resolved turn | $0.0159 |
| Turns per resolved conversation | 2.4 |
| Agent cost per resolved conversation | $0.038 |
| Human cost per escalated conversation | $4.20 |
| Escalation rate | 12% |
| Blended cost per conversation | $0.038 × 0.88 + $4.20 × 0.12 = $0.538 |

The blended number is what the business feels. It also shows where to invest:

| Lever | Effect on blended cost |
|---|---|
| Resolve rate 88% → 92% | −$0.17 per conversation |
| Cost per turn −20% | −$0.007 per conversation |
| Escalation cost −10% | −$0.05 per conversation |

Improving resolution is worth far more than shaving tokens. That is the argument that keeps quality work funded.

## The four numbers

Everything else is diagnostic. These four define the envelope.

| Metric | Current | Threshold | Action at breach |
|---|---|---|---|
| Cost per resolved turn | $0.0159 | $0.020 | Review routing and context |
| p95 turn latency | 6.8 s | 8.0 s | Find the slow span |
| Resolve rate | 88% | 85% | Freeze prompt changes, investigate |
| Unsafe actions per 1,000 | 0 | 0 | Page, disable writes |

Track the trend, not just the value. A metric that is inside its band but worsening for three weeks is already a problem.

## Cost controls

| Control | Setting |
|---|---|
| Per-conversation token cap | 40,000 input, 2,000 output |
| Per-customer daily spend cap | $0.50 |
| Per-tenant concurrency | 20 turns |
| Retry cap | 1 per logical action |
| Long-context alert | Any turn over 12,000 input tokens |
| Model routing | Simple intents to small model |
| Prompt prefix cache | Stable, first, byte-identical |

Caps are not punishments. They are how one runaway conversation stays a bug instead of an invoice.

## Reliability at scale

| Concern | Mechanism |
|---|---|
| Provider outage | Circuit breaker, fallback model, scripted level |
| Rate limits | Queue with backpressure, per-tenant fairness |
| Vector store failure | Cached passages with a staleness label |
| Write ambiguity | Reconcile before retry, unique constraint |
| Guardrail outage | Fail closed for writes, open for reads |
| Traffic spike | Explicit load shedding, cached answers |

Test one of these every month. The drill is cheaper than the incident.

## On-call

An agent on-call rotation needs different skills than a web service.

| Alert | First question | Owner |
|---|---|---|
| Duplicate write | Which action ID? | Payments + agent |
| Resolve rate drop | Which intent or segment? | Agent quality |
| p95 latency spike | Which span? | Platform |
| Cost spike | Which trace? | Platform |
| Guardrail block spike | False positive or attack? | Safety |
| Provider errors | Failover or wait? | Platform |

The first question is always **which trace**, which is why Module 5 comes before this one.

### Runbooks must be executable

A runbook that says "investigate" is not a runbook. Each step should name a query, a flag, or a command.

```text
1. Query duplicate action IDs for the last hour.
2. If count > 0: set writes.enabled=false for refunds.
3. Pull the trace for the first duplicate.
4. Check whether the retry reused the idempotency key.
5. Reconcile each action against the provider.
6. Open an incident; attach the evidence packet.
```

## The monthly review

One meeting, one page.

| Section | Question |
|---|---|
| Volume | Are turns and conversations growing as expected? |
| Unit economics | Cost per resolved turn and blended cost per conversation? |
| Quality | Resolve rate, repeat contact, eval pass rate? |
| Latency | p50, p95, p99, and the slowest span? |
| Reliability | Incidents, near misses, drills run? |
| Safety | Blocks, false positives, any unsafe action? |
| Top cost traces | What did the ten most expensive turns have in common? |
| Decisions | One thing to change, one thing to stop, one thing to measure |

The output is a decision, not a report. A review that ends without a change is a status meeting.

## When traffic doubles

The naive response is to buy more capacity. Check these first:

| Check | Why |
|---|---|
| Is the cache still hitting? | A prompt change may have invalidated it |
| Did the router drift? | More complex requests may be arriving |
| Is the write queue the bottleneck? | Reads can scale, writes need care |
| Are retries up? | A flaky dependency inflates both cost and latency |
| Is one tenant dominating? | Bulkheads may need tightening |

Scale after you have removed the waste. Doubling spend on a leaky pipeline doubles the leak.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Sizing for median traffic | Monday outages | Plan for peak × headroom |
| One queue for reads and writes | Write starvation | Separate queues |
| No per-tenant limits | One tenant starves all | Bulkheads |
| Optimizing tokens over resolution | Blended cost rises | Invest in resolve rate |
| No cost caps | Runaway invoice | Per-conversation and daily caps |
| Alerts without queries | Slow triage | Executable runbooks |
| Review without decisions | Drift | One change per review |
| Scaling before fixing waste | Expensive leak | Check cache, routing, retries |

## Lab: write the operating plan

1. Compute turns per day and peak turns per minute from your own data.
2. Compute model calls per turn.
3. Size workers, model concurrency, and the write queue with headroom.
4. Compute cost per resolved turn and blended cost per conversation.
5. Set the four envelope numbers and their thresholds.
6. Set per-conversation and per-customer caps.
7. Write one executable runbook for duplicate writes.
8. Schedule one reliability drill this month.
9. Build the one-page monthly review.
10. Book the review and name the owner.

## Checklist

- [ ] Capacity is sized on peak traffic with headroom.
- [ ] Model calls per turn is a known number.
- [ ] The write path has its own queue and limits.
- [ ] Cost per resolved turn and blended cost are both tracked.
- [ ] Four envelope metrics have thresholds and owners.
- [ ] Per-conversation and per-customer caps exist.
- [ ] Every failure mode has a tested fallback.
- [ ] On-call runbooks contain queries and flags, not adjectives.
- [ ] A monthly review produces decisions.
- [ ] Scaling happens after waste removal.

Next: [Module 7 — Rollout and Continuous Improvement](/docs/mlops/llmops/rollout-and-continuous-improvement/shipping-agent-changes) covers versioned release bundles, shadow traffic, canaries, rollback, and the loop that turns every incident into a permanent test.
