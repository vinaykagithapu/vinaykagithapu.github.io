---
sidebar_position: 4
slug: the-llmops-loop
title: The LLMOps Loop
description: Measure, evaluate, improve, and release — the four-stage loop that replaces launch-day confidence with continuous evidence.
---

# The LLMOps Loop

A launch is a date. Operation is a rhythm.

The rhythm that works for LLM applications has four stages: **measure**, **evaluate**, **improve**, and **release**. Each turn produces evidence, and the evidence decides the next change.

![A circular loop with measure at the top, evaluate on the right, improve at the bottom, and release on the left; production traffic feeds measure and user feedback returns to the loop](/img/mlops/llmops-loop.svg)

## Stage 1: Measure

Measurement starts with a trace. One trace should answer:

- What did the user ask?
- What did the system retrieve, and from where?
- Which tools were called, with what arguments and results?
- Which model and prompt version produced the answer?
- How many tokens, how much latency, and what did it cost?
- What did the user do next — accept, retry, edit, escalate, or leave?

Traces are the raw material for every other stage. Without them, evaluation is guesswork and incidents cannot be reconstructed.

Three measurement layers matter:

| Layer | Question | Examples |
|---|---|---|
| **System** | Did the request complete efficiently? | Latency, errors, tokens, cost, tool failures |
| **Quality** | Was the output acceptable? | Eval scores, judge decisions, citation coverage |
| **Product** | Did the user succeed? | Containment, escalation, retry, abandonment, edits |

Collect all three, but do not drown in them. Start with one trace per request and three aggregate numbers: **quality, latency, and cost per successful task**.

## Stage 2: Evaluate

An evaluation compares outputs against a standard. The standard can be a human label, a deterministic check, or another model acting as a judge.

Two modes, used together:

| Mode | When it runs | What it catches |
|---|---|---|
| **Offline** | Before release, on a fixed dataset | Regressions, known failures, edge cases |
| **Online** | In production, on live traffic | Drift, new user behaviour, unknown failures |

Offline evals give you a repeatable score. Online evals give you a warning system.

A useful eval set has three parts:

1. **A golden set** — inputs with expected behaviour, reviewed by a human.
2. **A regression set** — every past incident, frozen as a test.
3. **A sample of reality** — recent production inputs, cleaned of sensitive data.

Evaluate at the level that matters. If the product answers questions, score answer correctness. If it performs tasks, score task completion and side-effect safety. A generic "helpfulness" score hides the failures you care about.

## Stage 3: Improve

When the evidence points to a weakness, change the smallest part that explains it.

A practical order, from cheapest to most expensive:

| Lever | Try when | Watch out for |
|---|---|---|
| **Prompt** | Instructions are unclear, missing, or contradictory | Silent regressions in other cases |
| **Context** | The right facts are missing or buried | Cost and distraction from too much text |
| **Tools** | The model chooses badly or lacks a capability | New side effects and permissions |
| **Model** | Reasoning or format is consistently insufficient | Cost, latency, and behavioural drift |
| **Fine-tuning** | A stable task needs style or format the prompt cannot achieve | Data effort and reduced flexibility |

Change one thing at a time. If you change the prompt, the retrieval, and the model together, you cannot tell which one helped.

Write the hypothesis before the change:

> If we add the refund window to the retrieved policy context, refund-amount accuracy should rise from 84% to at least 92% on the golden set, with no more than a 10% increase in tokens.

That sentence is testable. "Make the prompt better" is not.

## Stage 4: Release

A release is a controlled experiment, not a ceremony.

A minimum viable release process:

1. **Gate.** The candidate passes the eval threshold and the cost budget.
2. **Version.** Prompt, model, tools, and configuration are recorded together.
3. **Canary.** A small share of traffic uses the candidate while the baseline serves the rest.
4. **Compare.** Watch quality proxies, latency, cost, and product signals side by side.
5. **Promote or roll back.** Decide with evidence, and keep the decision record.

For prompt-only changes, a canary may be as simple as a feature flag and a dashboard. For model changes, it should be a real traffic split, because model behaviour shifts in ways offline evals miss.

The rollback path must be tested before you need it. A rollback that has never been run is a hope.

## The loop in practice

| Stage | Core question | Artifact produced |
|---|---|---|
| **Measure** | What actually happened? | Trace, metric, feedback record |
| **Evaluate** | Was it good enough? | Score, failure label, comparison |
| **Improve** | What is the smallest fix? | Versioned change with a hypothesis |
| **Release** | Did the fix work in reality? | Gate result, canary comparison, decision |

The loop is deliberately circular. A release produces new traces, which produce new evaluations, which inform the next improvement.

## Start before you are ready

Teams often delay LLMOps until they have a perfect eval platform. That is backwards.

The first version can be small:

- 20 real inputs, scored by hand.
- One trace viewer, even if it is a structured log.
- One number for quality, one for latency, one for cost.
- One rule: no prompt change ships without running the 20 cases.

That is enough to break the cycle of opinion-driven changes. Tooling can grow with the loop.

## Anti-patterns

| Anti-pattern | Why it fails |
|---|---|
| Eval set written once, never updated | Stops representing production |
| Only offline evals | Misses drift and new behaviour |
| Only online signals | Too slow and too noisy to guide changes |
| Judging by a single demo case | Overfits to one input |
| Changing several levers at once | No attribution |
| No baseline | Cannot prove improvement |
| Launch without rollback | One bad release becomes an incident |
| Optimising quality while ignoring cost | A better product nobody can afford |

## Lab: run one full turn

1. Pick one LLM feature.
2. Collect 20 real inputs. Remove or mask sensitive data.
3. Define what "acceptable" means for each, in one sentence.
4. Score the current system. Record the baseline.
5. Find the most common failure. Write a one-line hypothesis for a fix.
6. Make one change. Re-run the same 20 inputs.
7. Record quality, latency, and cost before and after.
8. Decide: keep, revert, or iterate. Write down why.

## Checklist

- [ ] Every request produces a trace with prompt, context, tools, model, and cost.
- [ ] I measure quality, latency, and cost per successful task.
- [ ] I have an offline eval set and an online signal.
- [ ] Past incidents become permanent regression tests.
- [ ] I change one lever at a time and write the hypothesis first.
- [ ] Releases are gated, versioned, and canaried.
- [ ] The rollback path has been tested.
- [ ] The loop runs on a schedule, not only after an incident.

Next: [meet the running example this track will operate](/docs/mlops/llmops/the-support-agent).
