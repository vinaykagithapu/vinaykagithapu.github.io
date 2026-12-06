---
sidebar_position: 4
slug: the-rubber-stamp-problem
title: The Rubber Stamp Problem
description: Approval queues fail quietly. Rising volume, falling decision time, and falling disagreement are the early signals — and an attacker who learns the pattern can aim at the reviewer.
---

# The Rubber Stamp Problem

Every approval queue degrades the same way. Volume rises, decision time falls, disagreement with the model falls, and everyone feels productive.

Nobody decides to stop reviewing. The incentive is baked into the queue: the fast decision clears the backlog, the careful one creates a complaint, and the difference is invisible until an approval causes harm.

![Four warning signals: approvals per reviewer rising, median decision time falling, disagreement with the model falling, and escaped incidents rising. What to measure instead: time on task, disagreement, sampled re-review, queue age, and decision quality. A stamp reading APPROVED sits beside a median approval time of six seconds.](/img/devsecops/rubber-stamp.svg)

## Automation bias, in one paragraph

People trust automated recommendations more than their own judgment, especially under time pressure and especially when the system is usually right. In an approval queue, that shows up as a reviewer reading the recommendation before the evidence, and then reading the evidence as confirmation.

This is not a character flaw. It is how attention works when a task is repetitive and the base rate of bad items is low. Which is exactly the environment a well-tuned agent creates.

## The four signals

Watch these together; any one alone is ambiguous.

| Signal | Movement | What it suggests |
|---|---|---|
| **Approvals per reviewer** | Up | Volume is outrunning capacity |
| **Median decision time** | Down | Less reading, more clicking |
| **Disagreement rate** | Down | The model is shaping the conclusion |
| **Escaped incidents** | Up | The queue is approving bad items |

The third is the most diagnostic. A reviewer who never disagrees with the agent is not supervising it; they are transcribing it. Some disagreement is the evidence that a person is actually evaluating.

Set a floor, not a ceiling. "Disagreement below 2% triggers a review" is a strange-sounding policy until you remember what the alternative implies.

## Measure the decision, not the throughput

Throughput metrics reward the failure. Replace them.

| Metric | Why |
|---|---|
| **Time on task (median, p10)** | The p10 is the six-second approval |
| **Disagreement rate** | Evidence of independent judgment |
| **Sampled re-review** | Second reviewer on a random sample |
| **Queue age** | How long the oldest item has waited |
| **Post-hoc quality** | Did the approved action turn out right? |
| **Override of overrides** | How often a second look reverses the first |

"Time on task" needs a floor as well as a target. If the median is under ten seconds for a decision that requires reading three documents, the queue is not being read, and no amount of coaching fixes a structural mismatch between volume and time.

## Fix the design, not the reviewer

Telling people to be more careful is the intervention that never works. Change the system instead.

**Raise the bar to escalate.** If 40% of actions need review, the queue cannot be careful. Tighten the thresholds until review is rare enough to be deliberate — a few percent of volume, not half.

**Batch by pattern, not by item.** Forty refunds with the same duplicate-charge reason are one decision with a sample, not forty. Batch approvals are only safe when the items are genuinely homogeneous and the sample is real.

**Cap the queue.** A hard limit per reviewer per hour forces the system to route, delay, or deny. All three are better than a fast yes.

**Rotate and separate.** The person who proposes should not be the person who approves, and reviewers should rotate so nobody normalizes a pattern.

**Make "cannot tell" valid.** If the only options are approve and reject, unclear items get approved. Add "ask", and measure how often it is used.

**Show the evidence before the recommendation.** Layout matters: put the facts first and the model's proposed action last. It is a small change with a measurable effect on independence.

## The adversarial view

A guardrail is a control an attacker can study. An approval queue is a control an attacker can *socially engineer*.

| Attack | Mechanism |
|---|---|
| **Pattern training** | Submit many benign-looking cases to establish a "normal" |
| **Queue flooding** | Bury the malicious item in volume |
| **Deadline pressure** | Add urgency so the reviewer skips evidence |
| **Authority spoofing** | Make the request look pre-approved by a manager |
| **Consistency trap** | Reference an earlier approval of the same pattern |
| **Boundary probing** | Learn the threshold, then stay just under it |

The consistency trap is the one specific to this design. If the packet shows "this pattern was approved 5 times this week" (page 3), an attacker who gets one bad approval can cite it to get more. Prior decisions are useful context, and they are also an argument.

Mitigations are unglamorous: verify the evidence rather than the precedent, require a second look when the amount or recipient changes, and alert when one pattern is approved far more often than baseline.

## Volume is the root cause

Everything above reduces to a ratio: decisions per reviewer per hour against the time a good decision takes. When the ratio exceeds one, quality declines, and no process survives it for long.

The levers, in order of effect:

1. **Reduce what reaches the queue** — better boundaries (modules 1–5) mean fewer ambiguous actions.
2. **Reduce the decision cost** — better packets, structured reasons, prior context.
3. **Increase capacity** — more reviewers, better routing, out-of-hours coverage.
4. **Change the consequence** — auto-deny on timeout where denial is safe.

Note the order. Hiring reviewers to handle a queue that exists because the agent has too much authority is treating a symptom. The cheapest approval is the one the system never needed.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Measuring throughput | Rewards fast approval | Measure decision quality |
| No disagreement target | Transcription, not review | Floor on disagreement |
| 40% escalation rate | Queue cannot be careful | Raise the threshold |
| Batch everything | Sampling becomes fiction | Batch only homogeneous items |
| Approve/reject only | Unclear items approved | Add "ask" |
| Proposer approves | No separation | Separate roles |
| No post-hoc check | Bad approvals invisible | Sample outcomes |
| Urgency in the packet | Skips evidence | Show time bound last |

## Lab: audit the queue

1. Pull a week of decisions. Compute median and p10 time on task.
2. Compute the disagreement rate. If it is under 2%, read ten approvals and judge them yourself.
3. Sample ten approved actions after the fact. How many were right?
4. Find the escalation rate. Is it small enough to be deliberate?
5. Look for a batch approval. Were the items actually homogeneous?
6. Try to get an item approved by citing a prior approval. Does the system push back?
7. Set a decision-time floor and an alert for the p10.

## Checklist

- [ ] Escalation volume is small enough for deliberate review.
- [ ] Decisions per reviewer per hour are capped.
- [ ] Time on task has a floor, not only a target.
- [ ] Disagreement rate is tracked and has a floor.
- [ ] A sample of approvals is re-reviewed and judged after the fact.
- [ ] Batch approvals require homogeneity and a real sample.
- [ ] Proposer and approver are separated.
- [ ] "Ask" is available and used.
- [ ] The packet shows evidence before the recommendation.
- [ ] Prior approvals are context, not authority.

Next: [close the loop so the same thing does not get through twice](/docs/security/securing-ai-agents/guardrails-and-human-oversight/oversight-that-catches-things).
