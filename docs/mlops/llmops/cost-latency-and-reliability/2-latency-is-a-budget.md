---
sidebar_position: 2
slug: latency-is-a-budget
title: Latency Is a Budget
description: How to allocate a p95 latency budget across queueing, guards, retrieval, model calls, tools, and network, and how streaming and parallelization change what users actually experience.
---

# Latency Is a Budget

A target of "under eight seconds" is not a design. It is a wish until you divide it.

An agent turn is a sequence of steps, and each step spends part of the budget. If you do not assign the budget, one step will consume it all — usually the second model call nobody measured.

![An 8-second p95 budget split across queueing, input guard, retrieval, model selection, a tool call, the answer model call, output guard, and network. The two model calls take 72% of the budget.](/img/mlops/latency-budget.svg)

## Two different latencies

| Measure | What the user experiences |
|---|---|
| **Total latency** | Time from send to the last token |
| **Time to first token** | Time from send to the first visible sign of work |
| **Time to first useful token** | Time to the first token that answers the question |

A four-second response that starts streaming at 700 ms feels faster than a three-second response that shows nothing for three seconds.

That is why streaming is not a cosmetic feature. It changes the perceived latency without changing the actual one.

```text
silent:    [---------------- 3.0 s ----------------]  answer
streaming: [0.7 s] first token [--- 2.3 s more ---]   answer
```

## Allocate the budget

Start from the p95 target and split it.

| Step | Budget | Share |
|---|---|---|
| Queue and routing | 1,000 ms | 13% |
| Input guard | 120 ms | 2% |
| Retrieval | 450 ms | 6% |
| Model: select tool | 2,300 ms | 29% |
| Tool call | 300 ms | 4% |
| Model: answer | 3,400 ms | 43% |
| Output guard | 80 ms | 1% |
| Network and serialization | 350 ms | 4% |

Two rules for allocation:

1. **Give each step a number.** A span with no budget cannot be judged.
2. **Revisit the split when the architecture changes.** Adding a second model call without re-allocating is how a 4-second agent becomes an 8-second one.

## Model calls dominate

In almost every agent, the model calls are the majority of the budget. That means:

- optimizing the guard saves milliseconds,
- optimizing the context saves seconds.

Context size drives model latency more than any other input you control. Fewer passages, shorter history, and smaller tool results all show up directly in time to first token.

| Change | Typical effect |
|---|---|
| 10 passages → 3 | 20–40% faster first token |
| Full history → summary + last 3 turns | 15–35% faster |
| Large model → routed small model | 40–70% faster on simple turns |
| Prompt cache hit | Large reduction in time to first token |

The numbers vary by provider. The direction does not.

## Parallelize what does not depend

Serial steps add. Independent steps should not.

```text
serial:     retrieve (450) → lookup_order (300) → model (2,300)
parallel:   [retrieve + lookup_order] (480) → model (2,300)
```

The saving is small here, but it compounds when a turn has four or five tool calls. The rule: **only parallelize steps with no data dependency.** A refund cannot run before eligibility is known; a policy lookup and an order lookup often can.

Be careful with writes. Parallel reads are safe; parallel writes are how you get race conditions.

## Timeouts are product decisions

A timeout is not just an infrastructure setting. It defines what the user sees.

| Timeout | What the user gets |
|---|---|
| 2 s | A fast, partial answer or a retry |
| 8 s | The full answer, if it arrives |
| 30 s | An abandoned tab |

Choose per step:

| Step | Timeout | On timeout |
|---|---|---|
| Input guard | 1 s | Fail closed for writes, open for reads |
| Retrieval | 1.5 s | Degrade to cached or no-context answer |
| Model call | 20 s | Retry once, then escalate |
| Read tool | 2 s | Retry once, then answer without it |
| Write tool | 10 s | Reconcile, never blind-retry |

A timeout must always have a defined next step. Otherwise the user waits for a decision nobody made.

## The queue is part of the budget

Under load, time in the queue can exceed time in the model.

| Symptom | Cause |
|---|---|
| p50 fine, p95 terrible | Queueing behind long turns |
| Latency spikes at peak hours | Concurrency limit reached |
| One slow customer slows everyone | No per-tenant fairness |

Fixes:

- separate queues for reads and writes,
- concurrency limits per tenant,
- admission control that rejects or defers work rather than silently queueing,
- a fast path for simple intents that skips the queue.

A queue you cannot see is a latency bug you cannot fix.

## The tail

p95 is the design target; p99 is where incidents live.

```text
p50   1.1 s
p95   6.8 s
p99  22.4 s
```

The p99 is usually caused by:

- a retry after a slow failure,
- a tool with no timeout,
- a long conversation with a huge context,
- a provider rate limit,
- a serialized chain of five tool calls.

Instrument per span so the tail has an owner. "The agent is slow" is not actionable; "the refund tool's p99 is 9 seconds" is.

## Streaming and partial results

Streaming helps only if the first tokens are useful.

| Pattern | Effect |
|---|---|
| Stream the answer as generated | Perceived latency down |
| Stream a status line ("checking your order") | Perceived latency down, honesty up |
| Stream a preamble, then wait 6 s | Perceived latency up |
| Show the tool trace | Trust up, confusion possible |

A status line is often better than streaming the answer: it tells the user what is happening while keeping the final answer coherent.

## Load shedding

When the system is saturated, degrade deliberately.

| Load | Response |
|---|---|
| Normal | Full pipeline |
| High | Skip optional enrichment, shorten context |
| Saturated | Serve cached or scripted answers, queue writes |
| Overloaded | Reject with a clear message and a retry time |

Silent degradation is worse than an explicit one. A user who knows the system is busy can decide what to do.

## Measuring

| Metric | Why |
|---|---|
| Time to first token | What the user feels first |
| Total turn latency | What the user waits for |
| Latency per span | Where the time goes |
| Queue wait | Whether the bottleneck is capacity |
| Timeout rate | How often the budget is exceeded |
| Retry rate | Hidden second turns |

Report p50 and p95 per span, not only end to end. A turn-level average hides the six-second model call inside a fast median.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| One end-to-end number | No owner for the tail | Per-span budgets |
| Optimizing guards | Milliseconds, not seconds | Optimize context |
| No timeouts | Requests hang | Per-step timeouts |
| Blind retry on timeout | Duplicate writes, worse latency | Reconcile first |
| Streaming a preamble | Feels slower | Stream useful content |
| No queue visibility | Unfixable spikes | Instrument wait time |
| Parallel writes | Race conditions | Parallel reads only |
| Silent load shedding | Confused users | Explicit degradation |

## Lab: build a latency budget

1. Pick one core flow, such as an eligible refund.
2. List every step in order.
3. Measure p50 and p95 per step for a week.
4. Set a p95 target for the turn.
5. Allocate a budget per step that sums to the target.
6. Mark which steps can run in parallel.
7. Set a timeout and a fallback for each step.
8. Add time-to-first-token as a metric.
9. Find the step that consumes the most budget and reduce its context.
10. Re-measure and update the allocation.

## Checklist

- [ ] There is a p95 latency target per flow.
- [ ] Every step has a latency budget.
- [ ] Model calls are recognized as the dominant cost in time.
- [ ] Independent reads run in parallel.
- [ ] Writes never run in parallel without a reason.
- [ ] Every step has a timeout and a fallback.
- [ ] Queue wait is measured separately.
- [ ] Time to first token is tracked.
- [ ] The p99 has an owner and a cause.
- [ ] Load shedding is explicit, not silent.

Next: [design the failure paths before you need them](/docs/mlops/llmops/cost-latency-and-reliability/designing-for-reliability).
