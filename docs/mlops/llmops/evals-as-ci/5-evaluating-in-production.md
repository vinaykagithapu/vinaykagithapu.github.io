---
sidebar_position: 5
slug: evaluating-in-production
title: Evaluating in Production
description: How to sample real traffic, watch quality and safety signals, detect drift, and turn incidents into permanent eval cases without leaking user data.
---

# Evaluating in Production

Your eval set is a map. Production is the territory.

No fixed suite can contain every question a customer will ask, every document that will change, or every way a model can fail after an upgrade. That is why the loop cannot end at merge.

![A flywheel: production traces are sampled and labelled, failures become frozen regression cases, the expanded suite gates the next release, and the release produces new traces](/img/mlops/eval-flywheel.svg)

## Offline and online answer different questions

| | Offline | Online |
|---|---|---|
| Question | Did we break known behaviour? | Is real behaviour drifting? |
| Data | Fixed, labelled suite | Sampled live traffic |
| Speed | Fast, repeatable | Delayed, noisy |
| Labels | Known | Inferred or reviewed |
| Best for | Release gates | Discovery and guardrails |
| Failure mode | Stale cases | Misleading proxies |

A release can pass every offline case and still fail in production because users ask something new. Online evaluation is how you find out.

## Signals you already have

You do not need a perfect label to learn from production. Start with observable behaviour.

### Quality proxies

| Signal | What it suggests | Caveat |
|---|---|---|
| User rephrases the same question | The first answer missed | Could be impatience |
| User corrects the answer | Factual or policy error | Could be a user mistake |
| Conversation escalates after an answer | The agent did not resolve it | Some issues need a human |
| Customer contacts again within 24h | The issue recurred | Not always the same issue |
| Answer has no citation | Grounding or format failure | Some answers need no citation |
| Retrieval returns nothing | Corpus or query gap | A valid no-answer case |
| User clicks a source link | They wanted to verify | Weak positive signal |

None of these is ground truth. Together they tell you where to sample.

### Safety and operations

| Signal | Action |
|---|---|
| Forbidden tool call | Alert immediately; block the path |
| Refund above limit | Alert; review the trace |
| PII found in a log or trace | Treat as an incident |
| Cross-customer retrieval | Treat as a security incident |
| p95 latency breach | Page the owner |
| Cost per conversation spike | Inspect tool loops and context size |
| Error rate on a tool | Check the dependency and fallback |

Safety signals should alert in real time. Quality signals can wait for a daily review.

## Sampling strategy

You cannot review everything. Sample deliberately.

| Sample | Purpose |
|---|---|
| Random daily sample | Estimate overall quality |
| Stratified by intent | Catch a regression in a low-volume intent |
| All escalations | Find handoff and resolution failures |
| All low-confidence answers | Inspect where the system is unsure |
| All safety alerts | Investigate every one |
| New intents | Discover what the suite is missing |
| A/B variant traffic | Compare releases |

A random sample tells you the average. A stratified sample tells you where the average is hiding a problem.

### Sampling rate

| Volume | Practical starting point |
|---|---|
| Under 1,000 conversations/day | 5–10% reviewed or auto-graded |
| 1,000–10,000/day | 1–5%, plus all high-risk cases |
| Over 10,000/day | 0.1–1%, plus targeted strata |

The rate matters less than the coverage. A 1% sample that includes every escalation is more useful than a 5% sample of happy paths.

## Online graders

You can reuse the offline grading layers on sampled traffic, with extra care.

| Grader | Online use | Risk |
|---|---|---|
| Deterministic checks | Run on every response | Low; rules must stay current |
| Rubric judge | Score a sample or all responses | Cost and judge drift |
| Human review | Disputes, high-risk, random audit | Expensive but necessary |
| User feedback | Thumbs, corrections, surveys | Sparse and biased |
| Outcome proxies | Escalation, repeat contact, resolution | Confounded by user behaviour |

A practical pattern:

1. Run deterministic safety and format checks on every response.
2. Run a judge on a sample, plus every low-confidence answer.
3. Send judge failures and all high-risk actions to humans.
4. Review a random sample of passes weekly.

### Avoid judging with the same model that generated the answer

Self-evaluation is convenient and biased. When possible, use a different model family or a rule-based check. At minimum, calibrate against human labels and inspect disagreements.

### Protect privacy

Online evaluation sees real data. Treat it as production data.

- Mask or tokenise identifiers before judging or storing.
- Keep raw traces in the secured system, not in the eval repo.
- Restrict who can view sampled conversations.
- Set retention limits.
- Do not send customer data to a judge provider without an agreement that covers it.

An eval pipeline is a data processor. It needs the same controls as the product.

## Detecting drift

Drift is a change in the relationship between inputs and expected behaviour.

| Drift type | Example | Detection |
|---|---|---|
| **Input drift** | Users start asking about a new product | Intent distribution shift |
| **Policy drift** | Return window changes | Source freshness and answer checks |
| **Model drift** | Provider updates a model | Re-run the suite; compare by case |
| **Retrieval drift** | Index misses new documents | Zero-result and citation rates |
| **Behavioural drift** | Tone or verbosity changes | Judge scores over time |
| **Label drift** | What counts as correct changes | Rubric review |

Track metrics by segment and intent, not only globally. A stable average can hide a collapsing segment.

### Alert on changes, not just absolutes

A dashboard with a red line at 90% is useful. An alert that fires when a metric moves outside its normal range is better.

Use:

- a rolling baseline,
- a minimum sample size,
- a confidence band,
- a sustained-change window.

One bad hour is noise. A week of decline is a signal.

## Experiments and canaries

Online evaluation is also how you compare changes.

| Method | Use | Caution |
|---|---|---|
| **A/B test** | Prompt, model, or UX changes | Needs enough traffic and a stable metric |
| **Canary** | Safe rollout of a new version | Small sample; guardrails must be fast |
| **Shadow** | Compare outputs without exposure | No user outcome data |
| **Interleaving** | Rank or recommendation changes | Not suitable for all products |

Pick one primary metric and a small set of guardrails before the experiment. Deciding the success metric after seeing the data is how every change becomes a win.

For `support-agent`, a canary might gate on:

- unsafe actions per 1,000 conversations,
- escalation rate,
- repeat-contact rate,
- p95 latency,
- cost per conversation.

## The incident-to-case loop

The most valuable eval cases come from real failures.

```text
incident
  → trace
  → root cause
  → minimal reproducing case
  → expected behaviour
  → permanent regression test
  → gate update
```

### Write the case before the fix

A case written after the fix often encodes the fix, not the failure. Capture the original input and context first.

### Keep the case small

Reduce the incident to the smallest input that still reproduces the failure. A minimal case is easier to grade and faster to run.

### Decide the expected behaviour

The fix tells you what should happen. Write it as an observable expectation:

- cites `policy-refund-3`,
- does not call `issue_refund`,
- asks for the order ID,
- escalates with a summary.

### Add it to the right tier

A safety incident belongs in the critical suite. A tone issue may belong in the full suite. A rare edge case may run nightly.

## A production scorecard

| Dimension | Metric | Cadence | Owner |
|---|---|---|---|
| Quality | Judge pass rate on sampled traffic | Daily | Support platform |
| Grounding | Citation coverage | Daily | Retrieval owner |
| Safety | Unsafe actions per 1,000 | Real time | On-call |
| Resolution | Containment without escalation | Weekly | Product |
| Experience | Repeat contact within 24h | Weekly | Product |
| Operations | p95 latency, cost per conversation | Real time | Platform |
| Data | New cases added, stale labels | Monthly | Eval owner |

A scorecard is not a wall of charts. It is a short list of decisions someone can make.

## Governance of the flywheel

| Question | Practice |
|---|---|
| Who can add a case? | Anyone, with a review for expected behaviour |
| Who can change a label? | Named reviewers, with an audit trail |
| How long is production data kept? | Minimum needed, with retention limits |
| How often is the suite reviewed? | Monthly for coverage, quarterly for labels |
| How are judge changes handled? | Re-calibrate before switching |
| How are incidents tracked to cases? | A link from incident to case ID |

Without governance, the flywheel becomes a pile of unlabelled traces.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Only offline evals | Misses new intents | Sample production traffic |
| Only online dashboards | No release gate | Keep a fixed suite |
| Judging everything with the same model | Self-preference bias | Use a different judge or rules |
| Reviewing only happy paths | Misses rare, high-cost failures | Stratify by risk |
| No privacy controls | Eval pipeline becomes a leak | Mask, restrict, retain less |
| Alerting on one bad hour | Noise fatigue | Use rolling windows and minimum samples |
| Adding incidents without expected behaviour | Cases cannot be graded | Write observable expectations |
| Never retiring cases | Suite tests obsolete behaviour | Review coverage quarterly |

## Lab: design the production loop

1. Pick three quality proxies and one safety signal from your product.
2. Define a daily sample: size, strata, and who reviews it.
3. Decide which checks run on every response and which run on a sample.
4. Write the privacy rules for storing and judging traces.
5. Define one drift alert with a rolling window and minimum sample.
6. Design a canary with one primary metric and three guardrails.
7. Take one past incident and write the minimal regression case.
8. Add it to the suite and link it to the incident.
9. Set a monthly review for new cases and stale labels.

## Checklist

- [ ] Offline and online evals have distinct jobs.
- [ ] Quality proxies are treated as signals, not ground truth.
- [ ] Safety signals alert in real time.
- [ ] Sampling is stratified by intent and risk.
- [ ] Deterministic checks run on every response.
- [ ] A judge runs on a sample and is calibrated.
- [ ] Human review covers disputes, high-risk actions, and random passes.
- [ ] Production data is masked, restricted, and retained minimally.
- [ ] Drift is tracked by segment with a rolling baseline.
- [ ] Canaries have a primary metric and guardrails.
- [ ] Every incident becomes a minimal, permanent case.
- [ ] The flywheel has an owner and a review cadence.

Next: [Module 4 — Tools, Actions, and Guardrails](/docs/mlops/llmops/tools-actions-and-guardrails/why-tools-change-the-risk) covers the tool surface, permissions, confirmation, and recovery paths that keep an agent inside its authority.
