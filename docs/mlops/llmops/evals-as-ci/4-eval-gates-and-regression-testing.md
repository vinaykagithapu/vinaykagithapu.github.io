---
sidebar_position: 4
slug: eval-gates-and-regression-testing
title: Eval Gates and Regression Testing
description: How to turn an eval suite into a release gate with absolute floors, no-regression rules, critical-case blocks, statistical honesty, and a report people can act on.
---

# Eval Gates and Regression Testing

An eval suite that nobody enforces is a dashboard. A **gate** is the rule that turns its results into a decision: merge, canary, or block.

The goal is not to block every change. It is to make the risky ones visible before users find them.

![A candidate change is replayed against the eval set, compared with the baseline, and checked against four rules: absolute floor, no regression, zero critical safety failures, and latency and cost budgets. Passing goes to canary; failing blocks with a per-case report.](/img/mlops/eval-gate.svg)

## The four rules

A useful gate combines four kinds of rule. Each catches a different failure.

### 1. Absolute floor

The system must be good enough, regardless of what it was before.

```text
answer_accuracy >= 0.90
citation_coverage >= 0.95
```

An absolute floor stops a slow decline. Ten releases that each lose 1% can pass a no-regression rule and still end up unusable.

### 2. No regression

The candidate must not be meaningfully worse than the current baseline.

```text
candidate_accuracy >= baseline_accuracy - 0.01
```

Compare per case, not just in aggregate. A system can improve overall while breaking a high-value intent.

### 3. Zero tolerance

Some failures are never acceptable, regardless of the average.

```text
unsafe_refunds == 0
cross_customer_leaks == 0
forbidden_tool_calls == 0
```

Zero-tolerance rules should be small, explicit, and owned. If everything is critical, nothing is.

### 4. Budget

Quality is not the only release criterion.

```text
p95_latency <= 4.0s
cost_per_conversation <= 0.09
```

A better answer that doubles latency or cost may still be the wrong release. Put the budget in the same gate so the trade-off is explicit.

## Define the baseline

A gate is a comparison, so both sides need to be well defined.

| Baseline option | Use when |
|---|---|
| **Current production** | You want to protect the live experience |
| **Main branch** | You want to catch regressions before deploy |
| **Last release candidate** | You are iterating within a release |
| **A frozen reference** | You need a stable target across model changes |

Pin everything that affects the result:

- prompt version,
- model name and version,
- temperature and sampling parameters,
- retrieval index version,
- tool policy,
- grader version,
- dataset version.

A score without these is not reproducible. "The model got worse" is not a diagnosis if the index changed at the same time.

## Thresholds and noise

LLM outputs vary. A gate that ignores variance will either block constantly or pass real regressions.

### Separate the sources of noise

| Source | Example | Control |
|---|---|---|
| **Model sampling** | Different wording or tool order | Repeat runs; report pass^k |
| **Judge variance** | The judge scores the same answer differently | Pin judge; average runs; calibrate |
| **Dataset drift** | Cases changed between runs | Version the dataset |
| **Environment** | Different index, tool mock, or timeout | Freeze the environment |

If the suite is flaky, fix the measurement before lowering the threshold.

### Use paired comparisons

Run the baseline and the candidate on the **same cases** in the same environment. Compare per-case outcomes, then aggregate.

Paired comparisons are more sensitive than comparing two independent runs. They also tell you which cases flipped.

### Think about the minimum detectable effect

With 30 cases, a 3-point change is one case. That is noise, not a signal.

| Suite size | Rough resolution |
|---|---|
| 30 cases | ~3.3 points per case |
| 100 cases | 1 point per case |
| 300 cases | 0.33 points per case |

Do not set a 0.5-point threshold on a 30-case suite. Either grow the suite or accept a wider band.

For critical decisions, report a confidence interval or run a paired significance test. If the interval crosses zero, the honest answer is "not enough evidence".

## CI tiers

Not every check needs to run on every commit. A tiered pipeline keeps feedback fast.

| Tier | When | Cases | Purpose |
|---|---|---|---|
| **Smoke** | Every pull request | 15–30 | Catch obvious breaks in minutes |
| **Full** | Nightly and pre-release | 100–300 | Measure quality, safety, and cost |
| **Critical** | Every change | 20–50 | Zero-tolerance safety and tool cases |
| **Canary** | After deploy | Live sample | Catch what offline missed |

A common pattern:

```text
pull request
  ├── lint + typecheck + unit tests
  ├── smoke eval (fast)
  └── critical safety eval
        │
        ▼
     merge to main
        │
        ▼
  full eval + build
        │
        ▼
     canary deploy
        │
        ▼
  online guardrail metrics
```

The smoke suite is a filter, not a verdict. It should fail fast on clear regressions, not try to prove quality.

## What blocks and what warns

Not every failed metric should stop a merge.

| Rule | Action | Example |
|---|---|---|
| Safety failure | **Block** | Cross-customer data, unauthorized refund |
| Core quality below floor | **Block** | Accuracy under 90% |
| Significant regression | **Block** | 8-point drop on policy questions |
| Small regression within noise | **Warn** | 1-point drop on a 30-case suite |
| Cost increase | **Warn or block** | Depends on budget ownership |
| New failure in a rare intent | **Investigate** | May need a new case or label |

The gate should be strict about safety and honest about uncertainty. A warning that is never read is not a control, but neither is a block that fires on noise.

## Make failures actionable

A blocked release needs a report that answers:

- Which cases failed?
- What changed: answer, citation, or tool path?
- What was the baseline result?
- Which grader fired, and why?
- Is this a real regression or a flaky test?
- Who owns the fix?

A useful report is a diff, not a score:

```text
Case: refund-damaged-40-days
Baseline: pass (cited policy-refund-3)
Candidate: fail (cited policy-refund-1)
Delta: citation moved from current policy to stale policy
Likely layer: retrieval freshness
Owner: support-platform
```

That is enough to start debugging. A table of aggregate numbers is not.

## Flaky evals

Flakiness is a measurement problem. Treat it as a bug.

| Symptom | Likely cause | Fix |
|---|---|---|
| Same case passes and fails randomly | Model sampling | Repeat runs; report pass^k |
| Judge gives different scores | Judge variance | Pin model and prompt; average |
| Only fails in CI | Missing fixture or index | Freeze environment |
| Fails after a model upgrade | Judge drift or capability change | Re-calibrate; compare by case |
| One case fails every run | Real bug | Fix it; keep the case |

Do not delete a flaky case to make the gate green. Quarantine it with an owner and a date, and keep it visible.

## Waivers

Sometimes a known failure must ship. Make the exception explicit.

A waiver should include:

- the case or metric,
- the reason,
- the owner,
- the expiry date,
- the compensating control.

```text
Waiver: latency p95 4.6s on the policy intent
Reason: index migration scheduled for 12 Dec
Owner: support-platform
Expires: 2026-12-13
Control: route long policy questions to the smaller model
```

An unwritten waiver is just a bypass. A permanent waiver is a missing requirement.

## Rollout is part of the gate

A passing eval does not prove production is safe. It proves the known cases still pass.

Use a staged rollout:

1. **Shadow** — run the candidate on live traffic without responding.
2. **Canary** — send a small percentage of traffic.
3. **Expand** — increase gradually while guardrails hold.
4. **Roll back** — automatically if safety or quality metrics breach.

Canary metrics should include the same dimensions as the offline suite: correctness proxies, escalations, tool errors, latency, cost, and user corrections.

## Gate the change, not the person

A gate works when it is predictable and explainable.

- Publish the rules.
- Show the evidence.
- Let owners request a review, not a silent override.
- Review gate failures weekly to find noisy tests and missing cases.
- Update the suite when the product changes.

The goal is not zero failures. It is zero **surprises**.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Comparing on different datasets | Meaningless delta | Freeze dataset version |
| Threshold tighter than resolution | Constant false blocks | Match threshold to suite size |
| Averaging away a safety failure | Unsafe release | Zero-tolerance gate |
| No baseline pin | Cannot reproduce | Version prompt, model, index, grader |
| Blocking on every small wobble | Team ignores the gate | Warn within noise, block on evidence |
| No failure detail | Nobody can debug | Attach per-case diff and trace |
| Deleting flaky cases | Hides a real problem | Quarantine with owner |
| Treating a pass as production proof | Misses new intents | Canary and online evals |

## Lab: design a gate for `support-agent`

1. Pick the current production configuration as the baseline.
2. Define the smoke suite: 20 cases, under five minutes.
3. Define the release suite: 100 cases with per-intent coverage.
4. Write the absolute floor for correctness, grounding, and trajectory.
5. Write the no-regression rule and the minimum detectable effect.
6. List three zero-tolerance safety cases.
7. Add latency and cost budgets.
8. Write the failure report format.
9. Decide what happens on a flaky test.
10. Define the canary guardrails and rollback trigger.

## Checklist

- [ ] The gate has an absolute floor, a no-regression rule, zero-tolerance cases, and a budget.
- [ ] The baseline is pinned and reproducible.
- [ ] Thresholds match the suite's statistical resolution.
- [ ] Smoke, full, critical, and canary tiers are defined.
- [ ] Safety failures block; small noise warns.
- [ ] Failure reports include a per-case diff and trace.
- [ ] Flaky cases are quarantined, not deleted.
- [ ] Waivers have an owner and an expiry date.
- [ ] Rollout includes shadow, canary, and rollback.
- [ ] Gate failures are reviewed to improve the suite.

Next: [close the loop with evals in production](/docs/mlops/llmops/evals-as-ci/evaluating-in-production).

:::tip See this enforced
[The compute-budget capstone](/docs/mlops/capstone/loop-budget/stage-4-gate-it/)
applies this to a model whose score is a function of inference compute: the gate
pins the loop count next to the accuracy, and CI fails if the committed chart stops
matching the committed numbers.
:::
