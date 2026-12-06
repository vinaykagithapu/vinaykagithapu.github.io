---
sidebar_position: 1
slug: what-a-guardrail-can-do
title: What a Guardrail Can and Cannot Do
description: A guardrail is a backstop, not a boundary. Knowing which of your controls decides and which merely contains is the difference between a policy and a suggestion.
---

# What a Guardrail Can and Cannot Do

Five modules in, the controls that actually decide are unglamorous: a token, an ACL, an argument check, an egress rule. Guardrails are the other kind — the filters, classifiers, and reviewers that sit around the model and try to catch what gets through.

They are worth building. They are also routinely oversold, and the overselling is the risk.

> A guardrail reduces the probability and the impact of a bad outcome. It does not decide what is allowed.

That sentence is the whole page. Everything else is how to apply it.

## Two kinds of control

The distinction is not about technology. It is about what happens when the control is uncertain.

| | Boundary | Backstop |
|---|---|---|
| **Question** | May this happen at all? | Does this look wrong? |
| **Enforcement** | Resource server, identity provider | Gateway, application, human |
| **Nature** | Deterministic | Probabilistic |
| **On doubt** | Deny | Hold, degrade, or alert |
| **If it fails** | A bug, then an incident | An incident, then a lesson |
| **Example** | Token scope, tenant claim, schema | Classifier, DLP, reviewer |

A boundary has an answer for every input because it is a comparison, not a judgment. A backstop has a probability because it is a judgment, and judgments are wrong at a rate you can measure but not eliminate.

![A request path through seven stages. Identity and authorization form the boundary — deterministic and fail-closed. The output filter and human review form the backstop — probabilistic and damage-limiting.](/img/devsecops/guardrail-layers.svg)

Calling both "guardrails" is fine in conversation. Treating them as interchangeable in a design review is how teams end up with a classifier where an authorization check belongs.

## What each one can honestly claim

Write the claim down; it forces the honesty.

| Control | Honest claim | Dishonest claim |
|---|---|---|
| Token + scope | This subject cannot exceed this authority | "The model can't do harm" |
| Argument validation | This call is well-formed and owned | "The model can't be tricked" |
| Input filter | Most known attacks are caught | "Injection is solved" |
| Output DLP | Most known secrets are redacted | "Data cannot leave" |
| Human review | This class of action gets a second look | "A human is in the loop" |

The right column is not a strawman. It appears in slide decks, vendor pages, and architecture diagrams, and it survives until the first incident review asks which control actually blocked something.

A useful test for any control: **name the input it will get wrong.** If you cannot, you have not tested it. A regex fails on homoglyphs. A classifier fails on distribution shift. A reviewer fails at 3 a.m. on the four-hundredth item.

## Where backstops earn their keep

None of this argues against guardrails. It argues for placing them where they help.

**Input normalization.** Before anything else looks at text, normalize it: Unicode forms, percent-encoding, URL structure, invisible characters. This is deterministic, cheap, and it makes every downstream check better. Module 2's encoding traps are all normalization bugs.

**Allowlists.** Known tools, known hosts, known recipients. An allowlist is deterministic and it fails closed, which makes it a boundary that happens to live in the gateway. Do not call it a guardrail and then let it warn instead of block.

**Output shaping.** Enforce a schema, strip markup, proxy images, cap size. Module 4's renderer is a guardrail in the good sense: it does not try to decide intent, it decides shape, and shape is checkable.

**Escalation routing.** Turning a risk score into "a person should look" is a legitimate use of a probabilistic signal, because the consequence of a false positive is a delay, not a breach. That is the pattern: use classifiers where their errors are cheap.

**Anomaly detection.** Volume, sequence, and novelty signals are weak individually and useful in aggregate. They belong in monitoring (module 4), not in the authorization path.

The common thread: deterministic where the cost of a miss is high, probabilistic where the cost of a miss is a review.

## The base-rate problem

A classifier that is 99% accurate sounds excellent until you apply it to a rare event.

If one in a thousand requests is an attack, a 99% accurate detector produces roughly ten false positives for every true positive. The reviewer sees eleven alerts, one of which matters, and learns within a week to approve quickly. That is the rubber stamp (page 4), and it is a direct consequence of base rates, not of anyone's diligence.

Two implications:

- **Measure precision on your traffic**, not on a balanced benchmark. The benchmark tells you the model works; your traffic tells you whether the queue is usable.
- **Layer cheap deterministic filters in front** to raise the base rate the classifier sees. If the allowlist removes 95% of traffic, the classifier's job gets easier.

## What "probabilistic" costs you

A backstop is a distribution, and distributions move.

| Pressure | Effect |
|---|---|
| **Adversarial iteration** | Attackers probe until they find the gap |
| **Model or prompt change** | The input distribution shifts under the filter |
| **New domain** | Vocabulary and patterns are out of sample |
| **Language mix** | Detectors trained on English miss the rest |
| **Volume growth** | Latency budgets push thresholds looser |

This is why filters need owners, labeled data, and a re-evaluation cadence (page 5). A filter that shipped eighteen months ago and has not been tested since is not a control; it is a monument.

## Failure behavior is the design

The most important decision about a guardrail is what it does when it cannot decide. That happens more often than teams expect: the classifier times out, the DLP service is down, the reviewer is asleep.

| Behavior | When it is right | Risk |
|---|---|---|
| **Fail closed** | The action is irreversible or sensitive | Availability; users route around it |
| **Fail open** | The action is read-only and low impact | A window with no backstop |
| **Hold** | A human can decide within the SLA | Queue growth; timeouts |
| **Degrade** | A cheaper, narrower check can run | Silent loss of coverage |

Two rules:

- **Choose per route, not globally.** A read-only search can fail open; a refund cannot.
- **Make the choice explicit and logged.** "We failed open" should be a line in the trace, not an inference from a gap.

A guardrail that fails open by default and is documented as "enabled" is worse than no guardrail, because it consumes the attention that would have gone to a real control.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| A classifier as the only control | One bypass is a breach | Boundary first, backstop second |
| Claiming "injection is solved" | No investment in identity | Honest claims per control |
| Benchmark precision, not traffic precision | Unusable queue | Label your own traffic |
| Fail-open everywhere | Silent windows | Per-route failure policy |
| No owner for a filter | Stale detector | Owner + review date |
| Blocking on low-confidence signals | Users route around it | Escalate instead of block |
| Guardrail with no log | Cannot tune or audit | Log decision + reason |

## Lab: classify your own controls

1. List every control around the agent: token, ACL, schema, filter, classifier, reviewer.
2. Mark each as boundary or backstop. Any control you cannot classify is probably a backstop pretending.
3. For each backstop, write the input it will get wrong. If you cannot, test it until you can.
4. Find one control that fails open. Decide whether that is correct for its route.
5. Measure one classifier's precision on a week of real traffic, not a benchmark.
6. Raise the base rate by putting an allowlist in front of it. Re-measure.

## Checklist

- [ ] Every control is classified as boundary or backstop.
- [ ] No backstop is the only thing standing between an attack and an effect.
- [ ] Each control has an honest one-line claim.
- [ ] Deterministic checks run before probabilistic ones.
- [ ] Failure behavior is chosen per route and logged.
- [ ] Classifier precision is measured on production traffic.
- [ ] Every filter has an owner and a review date.
- [ ] The team can name what each control gets wrong.

Next: [order the filters so the cheapest check rejects the most traffic](/docs/security/securing-ai-agents/guardrails-and-human-oversight/input-and-output-filters).
