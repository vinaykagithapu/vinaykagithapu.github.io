---
sidebar_position: 4
slug: metrics-that-matter
title: Metrics That Matter
description: How to choose outcome, behavior, and system metrics for an agent, slice them by cohort, set thresholds and alerts, and avoid the averages that hide failures.
---

# Metrics That Matter

A dashboard with forty charts is not observability. It is a place to avoid looking.

Agent metrics should answer three questions in order: did it work, did it do the right things, and is the machinery healthy. Everything else is detail.

![Three levels of metrics: outcome (task success, escalation rate, repeat contact, time to resolve), behavior (tool selection, read-before-write, citation rate, guardrail blocks), and system (p95 latency, error rate, cost per turn, cache hits). A side panel shows a 92% average hiding 71% for enterprise and 64% for new users.](/img/mlops/metric-hierarchy.svg)

## The three levels

### Outcome metrics

Outcome metrics ask what happened to the customer.

| Metric | Definition | Why it matters |
|---|---|---|
| **Task success** | The request was resolved without human help | The closest thing to "did it work" |
| **Escalation rate** | Turns handed to a human | Too high means low capability; too low can mean overreach |
| **Repeat contact** | Same customer, same issue, within 7 days | A resolved ticket that comes back was not resolved |
| **Time to resolve** | Wall-clock from first message to closure | The customer's experience of speed |
| **Deflection** | Contacts avoided entirely | The business case, with caveats |

Task success needs a definition. "The customer did not complain" is not one. Use a mix of explicit signals (resolved, reopened, refunded), implicit signals (no follow-up, conversation ended cleanly), and sampled human labels.

### Behavior metrics

Behavior metrics ask whether the agent took the right path.

| Metric | Definition |
|---|---|
| **Tool selection accuracy** | Correct tool chosen, measured on the eval set |
| **Argument validity** | First-call schema and business-rule pass rate |
| **Read-before-write** | Fraction of writes preceded by the required reads |
| **Grounded citation rate** | Claims with a current, retrieved source |
| **Guardrail block rate** | Blocks per 1,000 turns, by guardrail |
| **Handoff completeness** | Escalations with a usable summary |
| **Loop rate** | Turns that hit the step limit |

Behavior metrics are leading indicators. They move before task success does, which makes them your early warning system.

### System metrics

System metrics ask whether the machinery is healthy.

| Metric | Definition |
|---|---|
| **Latency** | p50 and p95 per span type, not just end to end |
| **Error rate** | By class: retryable, correctable, terminal, unknown |
| **Cost per turn** | Tokens × price, including retries and cached reads |
| **Token efficiency** | Output tokens per resolved turn |
| **Cache hit rate** | Cached input tokens over total input |
| **Provider availability** | Upstream success rate and rate-limit frequency |

System metrics are necessary and never sufficient. A turn can be fast, cheap, and wrong.

## Lagging, leading, and the gap between them

```text
behavior  ──►  outcome  ──►  business
 (minutes)      (days)        (weeks)
```

A prompt regression shows up in behavior metrics within minutes, in task success within a day, and in retention within a month. If you only alert on the last one, you learn about the regression when it is already expensive.

Wire the chain explicitly:

| Behavior change | Expected outcome effect | Check |
|---|---|---|
| Citation rate drops 10 points | More unsupported claims | Sample 50 answers, score grounding |
| Tool selection accuracy drops | More escalations | Compare escalation rate by intent |
| Read-before-write drops | Unauthorized writes | Alert immediately; this is a hard gate |

## Percentiles, not averages

Latency distributions are long-tailed. A mean hides the turns that ruin someone's day.

```text
p50   1.1 s
p95   6.8 s
p99  22.4 s
mean  1.9 s
```

The mean says "fine". The p95 says "one in twenty customers waits seven seconds". Report p50 and p95 at minimum; p99 for write paths.

The same applies to cost. A mean cost per turn of $0.004 can hide a small set of turns that cost $0.40 because of retries and long contexts. Track the p99 cost and the top spenders by customer.

## Slice before you trust

Every metric should be available by:

- prompt version,
- model and provider,
- customer segment,
- region and language,
- channel,
- tool used,
- conversation length.

A single aggregate number is a hypothesis, not a result.

```text
task_success{segment="all"}        = 0.92
task_success{segment="enterprise"} = 0.71
task_success{segment="new"}        = 0.64
```

The second and third rows are the actual product. The first row is marketing.

## Cost is a product metric

For an agent, cost per turn is not an infrastructure detail. It is a product constraint.

| Cost driver | Control |
|---|---|
| Long context | Retrieve less, rank better, summarize history |
| Retries | Fix the failing tool; cap retries |
| Tool loops | Step limits and stopping conditions |
| Verbose output | Output token budgets |
| Model choice | Route simple turns to a smaller model |
| Cache misses | Stabilize prompt prefixes |

Track cost per **resolved** turn, not per turn. A cheap turn that fails and gets retried three times is expensive.

```text
cost_per_resolved_turn =
  total_cost / turns_with_outcome("resolved")
```

This one ratio changes behavior. It rewards resolution, not volume.

## Thresholds and alerts

A metric without a threshold is trivia. Set thresholds from a baseline, not from ambition.

| Metric | Baseline | Warn | Page |
|---|---|---|---|
| Task success | 91% | < 88% | < 85% |
| Escalation rate | 14% | > 20% | > 28% |
| Read-before-write | 100% | any drop | any drop |
| Duplicate writes | 0 | > 0 | > 0 |
| p95 turn latency | 6.5 s | > 9 s | > 14 s |
| Cost per resolved turn | $0.006 | > $0.009 | > $0.015 |
| Guardrail service errors | 0 | > 0.1% | > 1% |

Two rules:

1. **Hard gates page.** Anything that can move money or leak data alerts on the first occurrence.
2. **Soft metrics warn.** Quality drift gets a ticket, not a 3 a.m. call.

### Alert on rates, not counts

A count alert fires more often as traffic grows. A rate alert stays meaningful.

```text
bad:  duplicate_refunds > 0
good: duplicate_refunds / refunds_attempted > 0
```

Both are useful: page on any duplicate, but track the rate for trend.

### Every alert needs an owner and a runbook

An alert without an owner is noise. An alert without a runbook is a puzzle at the worst possible time.

## Dashboards that get used

Build three, not thirty.

### 1. The service dashboard

One screen: task success, escalation rate, p95 latency, error rate, cost per resolved turn, and the current deploy version. This is what you look at when someone says "the agent is broken."

### 2. The quality dashboard

Citation rate, tool selection accuracy, guardrail blocks by type, eval pass rate by suite, and the last five regressions. This is what you look at before a release.

### 3. The incident dashboard

Live traces for errors, the top failing tools, duplicate-write alerts, and the kill-switch state. This is what you look at during an incident.

If a chart does not change a decision, remove it.

## Goodhart's law applies immediately

> When a measure becomes a target, it ceases to be a good measure.

| Metric as target | Perverse incentive |
|---|---|
| Deflection rate | Refuse to help; escalate nothing |
| Average handle time | Rush the customer |
| Tool calls per turn | Call tools to look busy |
| Citation rate | Cite everything, including irrelevant passages |
| Escalation rate down | Overreach into unauthorized actions |

Pair every efficiency metric with a quality guard:

| Efficiency | Guard |
|---|---|
| Deflection | Repeat contact rate |
| Handle time | Task success |
| Escalation down | Unsafe action rate |
| Tool usage up | Cost per resolved turn |

## SLOs for an agent

An SLO is a target with a consequence. For `support-agent`:

| SLO | Target | Consequence when breached |
|---|---|---|
| Correct, grounded answers | 95% of sampled turns | Freeze prompt changes |
| No unauthorized writes | 100% | Disable writes, incident |
| p95 turn latency | < 8 s | Investigate provider or retrieval |
| Escalation with summary | 95% | Fix handoff template |

Error budgets make the trade-off explicit. If you have spent 80% of the month's quality budget in a week, you stop shipping prompt changes and fix the cause.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Only system metrics | Fast, cheap, wrong | Add behavior and outcome |
| Averages only | Hidden tail and cohorts | p50/p95 and segments |
| Counting instead of rating | Alerts scale with traffic | Use rates |
| No baseline | Arbitrary thresholds | Measure for two weeks first |
| Too many dashboards | Nobody looks | Three focused views |
| Efficiency without guard | Goodhart | Pair every target |
| Cost per turn | Rewards cheap failure | Cost per resolved turn |
| Alerts without owners | Ignored pages | Owner plus runbook |

## Lab: build the three-level dashboard

1. Pick five outcome metrics for `support-agent`.
2. Pick five behavior metrics.
3. Pick five system metrics.
4. Define each one precisely enough that two engineers compute the same number.
5. Set a warn and page threshold from last week's baseline.
6. Add one cohort slice to every outcome metric.
7. Add cost per resolved turn.
8. Pair each efficiency metric with a quality guard.
9. Delete one chart that has never changed a decision.
10. Write the runbook for the highest-severity alert.

## Checklist

- [ ] Outcome, behavior, and system metrics all exist.
- [ ] Task success has a written definition.
- [ ] Behavior metrics are tracked as leading indicators.
- [ ] Latency and cost report percentiles, not means.
- [ ] Every metric can be sliced by version and segment.
- [ ] Cost is measured per resolved turn.
- [ ] Hard gates page on first occurrence.
- [ ] Alerts have owners and runbooks.
- [ ] Every efficiency target has a quality guard.
- [ ] Three dashboards exist and are actually used.

Next: [walk through a real incident from alert to regression test](/docs/mlops/llmops/observability-and-tracing/debugging-a-support-agent-incident).
