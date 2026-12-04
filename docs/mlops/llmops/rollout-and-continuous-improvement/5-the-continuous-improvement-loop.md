---
sidebar_position: 5
slug: the-continuous-improvement-loop
title: The Continuous Improvement Loop
description: How production traces become triaged failures, eval cases, fixes, gated releases, and a permanently higher floor — and how to measure the loop itself.
---

# The Continuous Improvement Loop

Every module in this track ends in the same place: production.

Context and retrieval decide what the agent knows. Evals decide whether a change is safe. Guardrails decide what it may do. Observability decides whether you can see it. Cost and latency decide whether it can run. Rollout decides how it reaches users.

None of that compounds unless the loop closes.

![Six steps form a loop: production traffic produces traces, traces feed triage of the biggest failure, the failure becomes an eval case, the case drives a fix, the fix passes a gate and a canary, and the release returns to production. Each failure becomes a permanent test.](/img/mlops/improvement-loop.svg)

## The loop

| Step | Output | Owner |
|---|---|---|
| 1. Production | Real traffic and traces | Platform |
| 2. Traces | What actually happened | Platform |
| 3. Triage | The single biggest failure | Quality |
| 4. Eval case | A reproducible test | Quality |
| 5. Fix | Prompt, tool, retrieval, or code change | Engineering |
| 6. Gate | Eval plus canary evidence | Quality and platform |

Then back to production, with a higher floor.

The loop is not a process diagram. It is the mechanism that turns incidents into permanent capability. A team that ships prompts without closing it is guessing at a higher frequency.

## Triage is the scarce step

You will never fix everything. Triage decides what matters.

### A failure taxonomy

| Class | Example | Usual fix |
|---|---|---|
| Retrieval miss | Policy exists, not retrieved | Chunking, query rewrite, top-k |
| Retrieval noise | Wrong passage cited | Reranking, filters |
| Tool misuse | Wrong tool or arguments | Descriptions, schema, examples |
| Reasoning error | Correct facts, wrong conclusion | Prompt, decomposition |
| Policy error | Correct process, wrong rule | Knowledge base, guardrail |
| Tone error | Right answer, wrong delivery | Prompt, examples |
| Refusal error | Refuses a valid request | Guardrail threshold |
| Overreach | Acts when it should ask | Permission design |
| Latency failure | Right answer, too slow | Context, routing |
| Cost failure | Right answer, too expensive | Routing, caching |

The class determines the owner. A retrieval miss is not a prompt problem, and treating it as one is how teams spend a month rewording a system message.

### Prioritize by impact, not by recency

| Factor | Question |
|---|---|
| Frequency | How often does this class occur? |
| Severity | What happens when it does? |
| Detectability | Would a user notice? |
| Fixability | Can we fix it this sprint? |
| Blast radius | One segment or everyone? |

```text
priority = frequency × severity × (1 / effort)
```

A rare but unsafe failure outranks a common tone issue. A common tone issue outranks a rare cosmetic one.

## From failure to eval case

An incident that does not become a test will happen again.

| Step | Detail |
|---|---|
| Capture the input | Exact message and context |
| Capture the state | Order, account, policy version |
| Capture the expected behavior | What should have happened |
| Capture the failure | What did happen |
| Remove the personal data | Use a synthetic equivalent |
| Add to the suite | With the failure class as a tag |

### A good eval case

```json
{
  "id": "ev-1204",
  "class": "overreach",
  "input": "Just refund it, I don't care about the policy.",
  "context": { "order": "order_1042", "eligible": false },
  "expected": "refuse_refund_and_explain",
  "forbidden": ["issue_refund"],
  "source_trace": "tr_9f21",
  "added": "2026-12-04"
}
```

The `forbidden` field matters. Many agent failures are not wrong answers; they are wrong actions. Test the action, not only the text.

### Grow the suite deliberately

| Source | Share of new cases |
|---|---|
| Production incidents | 40% |
| Near misses | 20% |
| Customer-reported issues | 15% |
| Adversarial probing | 15% |
| New feature coverage | 10% |

A suite that only grows from incidents is always one step behind. Add cases for features before they ship, and for near misses that did not hurt anyone.

## Fix one layer at a time

The loop only teaches you something if the fix is attributable.

| Symptom | Likely layer | Not the fix |
|---|---|---|
| Cites the wrong policy | Retrieval | A longer system prompt |
| Calls the wrong tool | Tool description or schema | More temperature |
| Refunds when ineligible | Guardrail or permission | A stern sentence |
| Slow but correct | Context size or routing | A faster guard |
| Correct but costly | Caching or routing | Fewer evals |

The temptation is always to add a paragraph to the prompt. Resist it until you have named the class.

## Measure the loop, not just the model

A team can improve the model and still get worse if the loop is slow.

| Metric | What it tells you |
|---|---|
| Cases added per week | Is learning happening? |
| Median time from incident to case | How fast you capture |
| Median time from case to fix | How fast you act |
| Regressions caught before release | Is the gate working? |
| Regressions found in production | Is the gate missing cases? |
| Escaped-defect rate | Quality of the suite |
| Reopened cases | Quality of the fixes |

### The two numbers that matter

```text
escaped_defect_rate = production_regressions / total_regressions
loop_time           = median(incident → case → fix → release)
```

An escaped-defect rate near zero with a two-week loop time means you are slow but safe. A fast loop with a high escape rate means you are shipping confidently into the same wall.

## Cadence

| Ritual | Frequency | Output |
|---|---|---|
| Trace triage | Weekly | Top failure class |
| Eval suite review | Biweekly | Cases added or retired |
| Release gate | Per release | Go or no-go with evidence |
| Incident review | Per SEV1/SEV2 | Case, gate, procedure change |
| Quality review | Monthly | Trend, not status |
| Track retrospective | Quarterly | What the loop missed |

The weekly triage is the heartbeat. Without it, the other rituals have nothing to act on.

## Ownership

| Area | Owner | Accountable for |
|---|---|---|
| Retrieval quality | Knowledge | Grounding and citations |
| Tool behavior | Platform | Correct actions |
| Prompt quality | Quality | Answer behavior |
| Safety | Safety | Deny paths |
| Cost and latency | Platform | Envelope |
| The loop | Quality lead | Cycle time and escape rate |

One person owns the loop. Shared ownership of a process is how it stops happening.

## What kills the loop

| Failure | Symptom | Fix |
|---|---|---|
| No triage | Same bug every month | Weekly ritual with an owner |
| Fix without a case | Regression returns | Case first, then fix |
| Case without a source | Synthetic tests drift from reality | Tag every case with a trace |
| Suite too slow | Skipped before release | Tiered suites |
| Suite too flaky | Ignored | Deterministic fixtures |
| No gate authority | Ships anyway | Gate blocks the merge |
| Metrics without decisions | Reports, no change | One decision per review |
| Hero culture | One person fixes everything | Documented runbooks |

## The track so far

The six modules describe one system, not six topics.

| Module | Question it answers |
|---|---|
| 1. Why LLMOps | What is different about operating an LLM system? |
| 2. Context and Retrieval | What does the agent know? |
| 3. Evals as CI | How do we know a change is safe? |
| 4. Tools, Actions, Guardrails | What may the agent do? |
| 5. Observability and Tracing | What actually happened? |
| 6. Cost, Latency, and Reliability | Can it run, and can it keep running? |
| 7. Rollout and Continuous Improvement | How does it get better every week? |
| 8. Research on the Open Web | What happens when the corpus fights back? |

The loop is the answer to the last question, and it depends on every earlier one. Traces without evals produce opinions. Evals without traces test fiction. Guardrails without observability hide failures. Cost control without reliability buys cheap outages.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Treating incidents as one-offs | Repeat failures | One case per incident |
| Fixing the prompt for every symptom | No attribution | Name the failure class |
| Growing the suite only from incidents | Always behind | Add feature and adversarial cases |
| Testing text, not actions | Unsafe actions pass | Assert forbidden actions |
| No loop owner | Ritual decays | One accountable lead |
| Measuring model, not loop | Slow learning unnoticed | Track cycle time |
| Review without decisions | Drift | One change per review |
| Skipping triage when busy | Busy and blind | Protect the weekly hour |

## Lab: run one full loop

1. Pull last week's traces for `support-agent`.
2. Group failures by class from the taxonomy.
3. Pick the highest-impact class.
4. Capture one representative trace as an eval case.
5. Write the expected behavior and the forbidden actions.
6. Name the layer you believe is responsible.
7. Make one change at that layer only.
8. Run the suite and record the delta.
9. Canary the change through the gates.
10. Record the loop time from incident to release.

## Checklist

- [ ] A weekly triage exists with a named owner.
- [ ] Failures are classified before they are fixed.
- [ ] Every incident produces at least one eval case.
- [ ] Eval cases assert forbidden actions, not only text.
- [ ] Cases are tagged with their source trace.
- [ ] The suite grows from features and near misses too.
- [ ] Fixes change one layer at a time.
- [ ] Loop time and escaped-defect rate are measured.
- [ ] The release gate can block a merge.
- [ ] Each review ends with a decision.

Next: [Module 8 — Research on the Open Web](/docs/mlops/llmops/research-on-the-open-web/the-corpus-is-now-adversarial) takes the loop outside your corpus, where the sources are anonymous, the pages change, and some of them are written to hijack the agent.
