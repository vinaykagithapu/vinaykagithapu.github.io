---
sidebar_position: 2
slug: shadow-traffic-and-canaries
title: Shadow Traffic and Canaries
description: How to run a new agent bundle beside the live one, compare the answers, and ramp traffic only through gates that can fail automatically.
---

# Shadow Traffic and Canaries

An eval suite tells you how the new bundle behaves on the cases you already know. Production tells you the cases you do not.

The bridge between them is a **shadow run**: send real traffic to both bundles, keep the old one in front of users, and compare what the new one would have said.

![Five rollout stages: shadow at 0% of users for one to three days, 1% canary for an hour, 5% canary for four hours, 25% ramp for a day, then 100%. Every gate checks quality delta, p95 latency, cost per resolved turn, and unsafe actions.](/img/mlops/canary-stages.svg)

## Shadow traffic

In a shadow run, the candidate bundle processes the same input as production, and its output is recorded but not shown.

```text
user message ──┬──► production bundle (v41) ──► user sees this
               │
               └──► candidate bundle (v42) ──► logged for comparison
```

### Rules for a safe shadow

| Rule | Why |
|---|---|
| Never execute writes | A shadow refund is still a refund |
| Use the same input and context | Otherwise the diff is meaningless |
| Mark shadow traces | Keep them out of live metrics |
| Cap the shadow rate | Control cost |
| Do not let shadow results leak to users | Obvious, easy to get wrong |

Shadow mode runs **read-only tools**. If the candidate would call a write tool, record the proposal and skip execution. That is enough to compare decisions without moving money.

### What to compare

| Dimension | Comparison |
|---|---|
| Answer text | Semantic diff, not string diff |
| Citations | Same sources, same version |
| Tool choice | Same tool for the same intent |
| Tool arguments | Same order, amount, scope |
| Refusal behavior | Both refuse, or both answer |
| Latency | Candidate p95 versus live p95 |
| Cost | Candidate cost per turn |

A text diff that says "87% of answers changed" is not useful. A diff that says "the candidate stopped citing policy-7 and started citing policy-12" is.

### Reading the diff

| Pattern | Meaning |
|---|---|
| Same answer, different wording | Usually harmless; check tone |
| Different tool, same outcome | Possible efficiency win |
| Different tool, different outcome | Investigate before ramping |
| Candidate cites a stale source | Block the release |
| Candidate refuses where live answers | Check the guardrail delta |
| Candidate answers where live refuses | Safety review required |

The last two are the ones that matter. Most shadow diffs are cosmetic; the dangerous ones are behavioral.

## Canary

A canary sends a small share of real traffic to the candidate and measures outcomes.

### Assignment

| Method | Use |
|---|---|
| Random per conversation | Default; keeps a thread consistent |
| Hash of conversation ID | Stable and reproducible |
| Segment-based | Test a specific cohort |
| Staff-only | Earliest, safest signal |

Never split inside a conversation. A user who gets v41 on turn one and v42 on turn two is not a canary; they are a bug report.

### Stage sizes

| Stage | Share | Duration | What it can catch |
|---|---|---|---|
| Shadow | 0% | 1–3 days | Answer drift, tool changes |
| Canary | 1% | 1 hour | Crashes, hard failures |
| Canary | 5% | 4 hours | Quality and latency signals |
| Ramp | 25% | 1 day | Tail latency, long threads, cost |
| Full | 100% | hold | Slow drift over a week |

Small samples cannot detect small quality differences. At 1%, you are looking for catastrophes, not a one-point resolve-rate change.

## The gate

Every stage is a gate with four checks.

| Check | Threshold | Action on breach |
|---|---|---|
| Quality delta | Within 1 point of live | Hold and investigate |
| p95 latency | Within 10% of live | Hold |
| Cost per resolved turn | Within 10% of live | Hold |
| Unsafe actions | Any | Roll back immediately |

Two design rules:

1. **The gate must be automatic.** A human reviewing a dashboard at 2 a.m. is not a gate.
2. **The gate must have a rollback action.** A gate that can only alert is a monitoring feature.

### Compare cohorts, not averages

```text
overall resolve rate     88% → 88.4%   looks fine
enterprise resolve rate  91% → 84%     the regression
```

A canary that only looks at the overall number will happily promote a change that breaks one segment. Slice by segment, intent, locale, and conversation length.

## Sample size, honestly

| Effect size | Traffic needed to see it |
|---|---|
| Catastrophic failure | Very little |
| 5-point quality drop | A few thousand turns |
| 1-point quality drop | Tens of thousands |
| 0.2-point quality drop | Not detectable in a canary |

This is why the eval suite exists: it can detect small regressions on fixed cases, while the canary detects large ones on real traffic. Use both.

Do not stare at a 1% canary for an hour and conclude "no quality change". You have measured crashes, not quality.

## Auto-rollback

```text
if unsafe_actions > 0:                     rollback immediately
if quality_delta < -1.0:                   rollback after 30 min
if p95_latency > live_p95 * 1.10:          hold, page platform
if cost_per_resolved > live * 1.10:        hold, page platform
if error_rate > live_error_rate + 0.5%:    rollback
```

The thresholds are examples. The structure is not: **safety is instant, quality is time-boxed, economics is a hold.**

## After promotion

| Task | When |
|---|---|
| Keep the old bundle warm | For one week |
| Watch the full-traffic metrics | Daily for a week |
| Compare against the eval baseline | At day 7 |
| Delete the old bundle | After a clean week |
| Update the release note with actuals | At day 7 |

A release is not finished when it reaches 100%. It is finished when the expected effect is confirmed or the change is reverted.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Shadow executes writes | Real side effects | Read-only shadow |
| Shadow results leak to users | Confusing behavior | Strict output separation |
| Splitting inside a conversation | Inconsistent thread | Assign per conversation |
| Judging quality at 1% | False confidence | Shadow plus eval first |
| Gate needs a human | Slow rollback | Automatic gates |
| Only overall metrics | Hidden segment regression | Slice cohorts |
| No time box | Canary runs forever | Fixed stage durations |
| Deleting the old bundle early | Slow rollback | Keep one week |

## Lab: run a shadow comparison

1. Pick a candidate prompt change.
2. Build the candidate bundle with all six versions pinned.
3. Route 5% of real traffic to shadow mode, read-only.
4. Record candidate output, tool choice, citations, latency, and cost.
5. Compare tool choice and citations first, text second.
6. Find the ten largest behavioral differences and read them.
7. Decide: promote to 1% canary, or fix the candidate.
8. If promoting, write the automatic gate conditions.
9. Run the 1% stage for one hour.
10. Record what the gate measured, not just whether it passed.

## Checklist

- [ ] Shadow mode exists and never executes writes.
- [ ] Shadow traces are excluded from live metrics.
- [ ] Comparison covers tools, citations, refusals, latency, and cost.
- [ ] Canary assignment is per conversation, not per turn.
- [ ] Stage sizes and durations are fixed in advance.
- [ ] Every gate has four checks and an automatic action.
- [ ] Quality is compared by cohort, not overall.
- [ ] Sample-size limits are understood and stated.
- [ ] Auto-rollback is instant for safety.
- [ ] The old bundle stays warm for a week.

Next: [version the prompt, the model, and everything they depend on](/docs/mlops/llmops/rollout-and-continuous-improvement/versioning-prompts-and-models).
