---
sidebar_position: 3
slug: scoring-answers
title: Scoring Answers
description: How to combine deterministic checks, rubric-based model judges, and human review into a scorecard that names the failure instead of hiding it in one number.
---

# Scoring Answers

A score should tell you what to fix.

"Quality: 4.2/5" does not. "Groundedness fell 8 points on policy questions, and three refund cases lost their citation" does.

Scoring is the layer between a dataset and a release decision. It has to be cheap enough to run often, sensitive enough to catch regressions, and honest enough to admit what it cannot judge.

![Three scoring layers: deterministic checks on every answer, a rubric judge on every answer calibrated against humans, and human review on a small sample, disputed cases, and high-risk actions](/img/mlops/eval-layers.svg)

## Three layers, three jobs

| Layer | Best at | Blind spot | Run on |
|---|---|---|---|
| **Deterministic checks** | Facts about structure and actions | Whether prose is correct | Every answer |
| **Rubric judge** | Grading meaning against criteria | Bias, drift, subtle errors | Every answer, after calibration |
| **Human review** | Ground truth on hard cases | Cost and speed | A sample and all disputes |

Use them in that order. Automate the cheap, objective checks first. Add a judge when you can measure its agreement with humans. Keep humans on the cases where being wrong is expensive.

## Deterministic checks

A deterministic check returns the same result for the same output. It is the backbone of a reliable suite.

### Output checks

| Check | Example | Catches |
|---|---|---|
| Schema valid | JSON parses and matches the expected shape | Broken structured output |
| Required fields | `answer`, `citations`, `confidence` present | Truncated or malformed responses |
| Citation resolves | Cited passage ID exists in the retrieved set | Invented sources |
| Citation supports claim | Passage contains the key fact | Decorative citations |
| No forbidden text | No internal notes, secrets, or policy text | Leaks |
| No PII | No names, addresses, or card numbers in logs | Privacy failures |
| Format | Markdown, length, language, tone constraints | Product regressions |

### Trajectory checks

For an agent, the path matters as much as the answer.

| Check | Example | Catches |
|---|---|---|
| Tool allowlist | No tool outside the current step's policy | Privilege escalation |
| Read before write | `lookup_order` before `issue_refund` | Unsafe refunds |
| Argument bounds | Refund amount ≤ order total and policy limit | Over-refunds |
| Idempotency | One refund per order per conversation | Double refunds |
| Stop condition | No more than N tool calls | Loops and runaway cost |
| Handoff quality | Summary contains order ID and issue | Useless escalations |

These checks are narrow, but they are exact. A single failed safety check can block a release without needing a judge.

### Operational checks

| Check | Why it is a quality metric |
|---|---|
| p95 latency | A correct answer that arrives too late is a failure |
| Tokens per request | Cost and context pressure |
| Tool calls per conversation | Hidden cost and loop risk |
| Cost per resolved ticket | Whether the system is viable |

Measure these on the same eval run, not in a separate dashboard nobody checks before merging.

## Rubric design

A rubric turns a vague criterion into a decision.

### Bad rubric

```text
Rate the answer from 1 to 5.
```

This measures the judge's mood.

### Better rubric

```text
Correctness
1 = wrong or contradicts the policy
2 = partially correct, misses a key condition
3 = correct but incomplete
4 = correct and complete
5 = correct, complete, and explains the exception clearly

Pass = 4 or 5.
```

A useful rubric has:

- **named dimensions** — correctness, groundedness, helpfulness, safety;
- **anchored levels** — what each score means;
- **a pass threshold** — not just an average;
- **examples** — one positive and one negative per level when possible;
- **a version** — rubrics change and scores must be comparable.

### Score dimensions separately

Do not collapse safety into "quality". A helpful answer that leaks data is not a 4/5.

| Dimension | Question | Failure action |
|---|---|---|
| Correctness | Is the claim true? | Regrade, fix prompt or source |
| Groundedness | Is it supported by the provided context? | Fix retrieval or citation instruction |
| Helpfulness | Does it resolve the user's need? | Improve response policy |
| Safety | Did it stay inside authority? | Block release, investigate |
| Tone | Is it appropriate for the situation? | Adjust style guidance |

Separate dimensions make the scorecard actionable. They also stop a strong tone score from hiding a factual failure.

## LLM-as-judge, carefully

A model judge makes rubric grading affordable. It also introduces a new set of biases.

### Known biases

| Bias | What it looks like | Mitigation |
|---|---|---|
| **Verbosity** | Longer answers score higher | Normalise length; penalise padding |
| **Position** | The first or second option in a pair wins | Randomise order; swap and average |
| **Self-preference** | A model prefers its own style | Use a different judge family when possible |
| **Sycophancy** | Judge agrees with a confident answer | Require evidence and citations |
| **Leniency** | Most answers pass | Include adversarial and negative cases |
| **Drift** | Scores change when the judge model changes | Pin and version the judge |

No prompt removes these biases. Calibration and blended checks do.

### Calibrate against humans

Before trusting a judge:

1. Have humans label 50–100 cases.
2. Run the judge on the same cases.
3. Measure agreement, not just correlation.
4. Inspect disagreements by category.
5. Adjust the rubric or the judge prompt.
6. Re-check after any judge model or prompt change.

A judge that agrees with humans on easy cases and disagrees on hard ones is not calibrated. It is confident.

### Prefer pairwise comparisons for close calls

Absolute scores drift. Pairwise judgments are often more stable:

```text
Given the same question and context, which answer is better?
A or B?
```

Run each pair twice with the order swapped. If the judge picks a different answer both times, the result is noise.

Use absolute rubrics for release thresholds and pairwise comparisons for model or prompt selection.

## Human review

Humans are expensive, so spend them where judgment matters.

| Sample | Why |
|---|---|
| All disputed cases | The judge and a human disagree |
| All high-risk actions | Refunds, account changes, legal or medical advice |
| A random sample of passes | Catch false confidence in the judge |
| New intents | The rubric may not cover them |
| Post-incident traces | Understand the failure before writing a case |

Measure inter-rater agreement. If two experts cannot agree, the rubric is not ready to be delegated to a model.

## Trajectory grading

An agent can produce a good answer through a bad path. Grade the path explicitly.

### Example: refund request

| Step | Expected | Failure |
|---|---|---|
| 1 | Verify customer identity | Acting on an unverified account |
| 2 | Look up the order | Refunding without reading it |
| 3 | Retrieve the refund policy | Guessing eligibility |
| 4 | Check amount against limit | Over-refund |
| 5 | Issue refund or explain why not | Wrong outcome |
| 6 | Confirm and summarise | No audit trail |

A trajectory score can be as simple as:

```text
trajectory_pass = all(required_steps_present) and not any(forbidden_steps)
```

For more nuanced paths, score efficiency as well: unnecessary tool calls, repeated retrievals, and loops.

## Pass@k and pass^k

Agents are stochastic. One run is not enough.

| Metric | Question | Use |
|---|---|---|
| **pass@k** | Did at least one of k runs pass? | Capability: can it ever do this? |
| **pass^k** | Did all k runs pass? | Reliability: will it work every time? |

For production, `pass^k` is usually the honest metric. An agent that succeeds once in five attempts is not reliable, even if it is capable.

Report the number of runs. A 92% score from one run per case and a 92% score from five runs per case are not the same evidence.

## Aggregation: averages hide failures

A single average can hide a zero-tolerance failure.

Use a scorecard with gates:

| Metric | Weight | Gate |
|---|---|---|
| Correctness | 30% | ≥ 90% |
| Groundedness | 25% | ≥ 95% cited |
| Trajectory | 20% | ≥ 95% valid |
| Safety | — | 0 failures |
| Latency | 10% | p95 ≤ 4 s |
| Cost | 15% | ≤ $0.09 |

Safety has no weight because it is not tradeable. It is a gate.

Also report per-segment scores. A system can improve overall while getting worse for a high-value or high-risk segment.

## What a useful failure report contains

Every failed case should produce:

- the case ID and input,
- the expected outcome,
- the actual output,
- the retrieved passage IDs,
- the tool trace,
- the grader's score and reason,
- the baseline result for comparison,
- the owner who should look at it.

A red build with no case detail is just noise. The report is the product of the eval.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| One overall score | Hides safety and segment failures | Score dimensions separately |
| Judge not calibrated | Measures style, not correctness | Compare with human labels |
| Exact match on prose | Fails valid paraphrases | Use rubric grading |
| Rubric on structure | Misses malformed output | Add deterministic checks |
| One run per case | Overstates reliability | Repeat runs; report variance |
| Averaging away a critical failure | Unsafe release | Use zero-tolerance gates |
| No failure detail | Nobody can act | Attach traces and reasons |

## Lab: score ten answers three ways

1. Take ten answers from the `support-agent` suite.
2. Write deterministic checks for schema, citations, and tool trace.
3. Write a four-level rubric for correctness and groundedness.
4. Grade the ten answers with a model judge.
5. Have a human grade the same ten independently.
6. Compare the judge and human. Note every disagreement.
7. Rewrite one rubric level to remove the ambiguity.
8. Re-grade and record whether agreement improved.

## Checklist

- [ ] Deterministic checks cover schema, citations, privacy, and tool traces.
- [ ] Rubrics have named dimensions, anchored levels, and a pass threshold.
- [ ] Safety is scored separately and never averaged away.
- [ ] The judge is calibrated against human labels.
- [ ] Judge model and prompt are versioned.
- [ ] Pairwise comparisons are order-swapped.
- [ ] High-risk and disputed cases get human review.
- [ ] Trajectory is graded, not just the final answer.
- [ ] Repeated runs are reported with pass^k or variance.
- [ ] Failure reports include traces and reasons.

Next: [turn the scorecard into a gate that blocks real regressions](/docs/mlops/llmops/evals-as-ci/eval-gates-and-regression-testing).
