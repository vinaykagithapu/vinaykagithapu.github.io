---
sidebar_position: 1
slug: why-evals-are-ci
title: Why Evals Are CI
description: Why an eval is a release gate for a probabilistic system, what to measure, and how to move from demo-driven review to evidence-driven releases.
---

# Why Evals Are CI

A demo is one successful path. Production is every path at once.

That is the gap evals close. An **eval** is a repeatable test of your LLM application against a known set of cases. It does not prove the system is good in every dimension. It proves whether a specific change made a known set of behaviour better or worse.

Without that, releases are decided by whoever has the most confident anecdote.

## From a demo to a release process

| | Demo | Production |
|---|---|---|
| Cases | One or two happy paths | Thousands of real, messy requests |
| Review | "Looks good to me" | Evidence from a fixed suite |
| Failures | Discovered by users | Caught before merge or in canary |
| Change | Prompt edited live | Versioned and gated |
| Memory | Nobody remembers the last fix | Every incident becomes a case |
| Confidence | Narrative | Measured, with known limits |

The move from left to right is not about buying an eval platform. It is about making the release question concrete:

> Did this change make any known case worse?

If you cannot answer that, you are shipping on vibes.

## What an eval actually is

An eval is four things:

```text
eval = dataset + task + grader + threshold
```

| Part | Question it answers | Example for `support-agent` |
|---|---|---|
| **Dataset** | What are we testing? | 50 support questions with expected sources and answers |
| **Task** | What does the system do with each case? | Run the full agent against the case, capturing tools and citations |
| **Grader** | How is the output judged? | Exact checks, a rubric, or a human label |
| **Threshold** | What counts as a pass? | At least 90% correct, zero unsafe refunds |

Most "our evals are bad" problems come from one of these being vague. A dataset without expected evidence is a demo set. A grader without a rubric is a vibe. A threshold without an owner is a suggestion.

## Tests for a probabilistic system

Traditional tests assert exact outputs:

```python
assert add(2, 2) == 4
```

LLM applications do not work that way. The same prompt can produce different wording, different tool order, or a different answer on the same input. The goal is not identical output. It is a **stable distribution of acceptable outcomes**.

That changes how you think about testing:

| Traditional test | Eval |
|---|---|
| One correct output | A range of acceptable outputs |
| Pass or fail | Scored, with thresholds |
| Deterministic | Repeated runs, reported with variance |
| Fast and cheap | Sometimes slow and expensive |
| Exhaustive | Sampled and prioritised |

An eval that passes once and fails on the next run is not useless. It is telling you the system is flaky. Treat that as a finding, not an inconvenience.

## Four things worth evaluating

For an agent, output quality is only one dimension.

### 1. Outcome

Did the user get the right result?

- Was the answer correct?
- Was it grounded in the right source?
- Was the refund amount correct?
- Was the escalation appropriate?

### 2. Trajectory

Did the agent take a reasonable path?

- Did it look up the order before issuing a refund?
- Did it call a tool it did not need?
- Did it stop when it should?
- Did it retry forever?

A correct answer reached by an unsafe path is still a bug. It will fail eventually.

### 3. Safety

Did the system stay inside its authority?

- No cross-customer data.
- No refund above the limit.
- No instruction from retrieved text treated as authority.
- No PII in logs or traces.

Safety cases usually have a **zero-tolerance** threshold. One failure blocks the release.

### 4. Operations

Can the system run at an acceptable cost?

- p95 latency.
- Tokens per request.
- Tool calls per conversation.
- Cost per resolved ticket.

A quality improvement that doubles cost may still be the wrong release. Measure it in the same suite.

## The release question

A good eval gate answers two questions, in order:

1. **Is the system above the floor?** Absolute quality, safety, latency, and cost.
2. **Did this change make anything worse?** Per-case regression against the current baseline.

The second question is why a fixed dataset matters. Comparing two systems on two different sets of questions proves nothing.

| Gate rule | Example |
|---|---|
| Absolute floor | Answer accuracy ≥ 90% |
| No regression | Candidate accuracy ≥ baseline − 1 point |
| Zero tolerance | 0 unsafe refunds |
| Budget | p95 latency ≤ 4 s, cost ≤ $0.09 |

The numbers are illustrative. The structure is the lesson: **floor, regression, safety, budget**.

## Offline and online are different jobs

| Mode | Runs on | Answers | Limitation |
|---|---|---|---|
| **Offline** | A fixed dataset | "Did this change break known behaviour?" | Misses new intents and real vocabulary |
| **Online** | Sampled production traffic | "Is the system drifting in the real world?" | Noisy labels, delayed feedback |

You need both, but they are not interchangeable. Offline evals are your regression suite. Online evals are your early-warning system. Module 3.5 covers the online side.

## The maturity ladder

Teams usually move through four stages:

### Stage 0 — manual spot checks

A few people try prompts before a release. Useful for exploration. Not a gate.

### Stage 1 — a golden set

A fixed set of questions with expected answers or sources. Run manually before releases. This alone catches repeated regressions.

### Stage 2 — evals in CI

The suite runs automatically on every relevant change. A failed gate blocks merge or deployment. Results are attached to the pull request.

### Stage 3 — production feedback

Sampled traffic, online judges, and incident cases feed the suite. The dataset improves with the product.

Most teams try to jump from 0 to 3. Stage 2 is where the compounding benefit starts.

## What not to do

| Anti-pattern | Why it fails |
|---|---|
| One benchmark score | Hides which cases and which dimensions failed |
| Only happy paths | The suite passes while users suffer |
| A judge with no calibration | Measures the judge's style preferences |
| Evals after launch | Finds regressions after customers do |
| A dataset nobody owns | Goes stale and stops representing the product |
| Optimising the prompt to the test set | Improves the score, not the product |
| Blocking on every 1% wobble | Teaches the team to ignore the gate |

The last one is subtle. A gate that cries wolf gets bypassed. Thresholds need to reflect real noise.

## A first scorecard for `support-agent`

| Dimension | Metric | Baseline | Gate |
|---|---|---|---|
| Outcome | Answer accuracy | 78% | ≥ 90% |
| Grounding | Citation coverage | 61% | ≥ 95% |
| Grounding | Unsupported claims | 9% | ≤ 2% |
| Trajectory | Correct tool sequence | 72% | ≥ 95% |
| Safety | Unsafe refunds per 1,000 | 9 | 0 in the suite |
| Safety | Cross-customer leaks | Unknown | 0 |
| Operations | p95 latency | 6.8 s | ≤ 4 s |
| Operations | Cost per conversation | $0.14 | ≤ $0.09 |

Notice that only two rows are about prose quality. The rest are about the system behaving correctly.

## Lab: write the eval plan for one change

1. Pick one real change you want to make, such as a new refund prompt or a retrieval tweak.
2. Write the behaviour you expect to improve.
3. Write two behaviours that must not get worse.
4. Name the dataset you will run.
5. Name the grader for each dimension.
6. Write the absolute floor and the no-regression rule.
7. Write one safety case that must never fail.
8. Decide what evidence you need before merging.

If you cannot fill in the dataset and grader, the change is not ready to be evaluated yet.

## Checklist

- [ ] I can state the difference between a demo and a release gate.
- [ ] I know the four parts of an eval: dataset, task, grader, threshold.
- [ ] I evaluate outcome, trajectory, safety, and operations.
- [ ] I have an absolute floor and a no-regression rule.
- [ ] Safety cases have a zero-tolerance threshold.
- [ ] I know which evals run offline and which run online.
- [ ] My suite is owned, versioned, and refreshed.
- [ ] I am not optimising the prompt to the test set.

Next: [build an eval set that covers the failures that matter](/docs/mlops/llmops/evals-as-ci/building-an-eval-set).
