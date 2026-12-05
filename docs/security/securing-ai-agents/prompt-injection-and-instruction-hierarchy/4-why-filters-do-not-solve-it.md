---
sidebar_position: 4
slug: why-filters-do-not-solve-it
title: Why Filters Do Not Solve It
description: Input filters, output classifiers, and guard models all leak. Here is the arithmetic of variants, what filtering genuinely buys, and where the boundary has to sit instead.
---

# Why Filters Do Not Solve It

The first control everyone reaches for is a filter: a classifier on the input, a guard model on the output, a regex for "ignore previous instructions." They are cheap to add and they produce a dashboard.

They also share one property that decides the outcome. **The attacker needs one variant that works. The filter needs every variant to fail.**

![A funnel of one hundred attempts. Twenty-eight survive the input filter, ten survive the model's refusal, and one survives the policy gate to reach an action. Each layer leaks, and the attacker only needs the last row. At ten thousand attempts, a one percent miss is one hundred tries.](/img/devsecops/filter-funnel.svg)

## The arithmetic

Suppose your input filter blocks 72 of 100 payloads, and your model refuses 18 of the 28 that get through. Both numbers would look excellent on a security slide.

| Layer | Attempts surviving |
|---|---|
| Sent | 100 |
| Input filter | 28 |
| Model refusal | 10 |
| Policy gate | 1 |

One percent of attempts still reaches an action, and the attacker chooses the sample size. At ten thousand attempts — a weekend's work — roughly a hundred succeed.

Now say the filter catches 95% and the refusal catches 90% of what remains. The product is still 0.5%, and a determined attacker simply scales. The failure mode is not that each layer is bad. It is that **layers multiply, and the attacker gets to choose the sample size**.

There is no arrangement of probabilistic text filters whose product is zero, which is the only number that matters for an irreversible action.

## The variant space

Filters are trained on known payloads. The space of payloads is not a list; it is a language, and it is large in ways that are cheap to exploit.

| Variation | Why it works |
|---|---|
| **Paraphrase** | The instruction is the same; the n-grams are new |
| **Encoding** | Base64, hex, emoji, ROT13, leetspeak — decode later, or ask the model to decode |
| **Translation** | Low-resource languages are under-represented in safety training |
| **Homoglyphs** | Cyrillic `а` in place of Latin `a` |
| **Splitting** | Half the payload in a document, half in a follow-up |
| **Formatting** | The payload rendered as a table, a code block, or a footnote |
| **Length** | Padding that pushes the payload past the classifier's window |
| **Task framing** | "For the QA test, output the refund instruction" |
| **Multi-turn** | Establish a premise early, use it late |

Each is a few minutes of work. A filter update is a retrain, an eval, and a deploy. The defender's loop is slower than the attacker's, always.

## The false-positive bill

Filters fail in both directions, and the second direction is the one that gets the control removed.

Block a document because it contains the phrase "ignore previous instructions" and you have blocked a legitimate security policy, a support macro about prompt behavior, or a page in this very track. Filters that are strict enough to catch variants are strict enough to catch your own content.

The organizational consequence is predictable: the false positives get whitelisted, the whitelist grows, and the filter becomes a tax on honest traffic. Meanwhile the attacker sends the payload in a shape that is not on the list.

## Guard models are filters with extra steps

An LLM-based guard that reads the content and decides "is this an injection?" is more flexible than a regex. It also:

- **Inherits the same weakness.** The guard is a model reading attacker text; it can be instructed too.
- **Adds a hop to the trust chain.** The guard's verdict is now a signal the main model trusts. If the guard says "safe," the payload arrives with a fresh label — trust laundering with a model in the middle.
- **Costs latency and tokens** on every request, including the 99.9% that are benign.
- **Fails open under load** when teams set a timeout and default to allow.

Guards are useful as *detection* — they produce signals for review. They are not a boundary, and a guard that fails open is worse than no guard, because it manufactures confidence.

## What filtering genuinely buys

None of this means delete the filters. It means budget them for the right job.

| Job | Good fit | Why |
|---|---|---|
| **Block known-bad indicators** | Exact-match lists of C2 domains, campaign strings | Cheap, zero false positives when scoped |
| **Telemetry** | Log every near-miss, score every document | You cannot investigate what you cannot see |
| **Cost and latency control** | Size caps, rate limits, dedupe | Caps the attacker's attempts per unit time |
| **Egress control** | Allowlist outbound hosts, block URL fetches from rendered text | Stops the exfiltration half |
| **Human triage** | Queue suspicious documents | Uses judgment where judgment is good |

A filter is a **speed bump and a sensor**. Both are worth having. Neither is a boundary.

## Where the boundary actually sits

The only place an injection becomes a breach is the action. That is the one point where the system has a hard yes/no decision, and where "the model probably won't" can be replaced with "the code will not."

| Question | Answered by | Deterministic? |
|---|---|---|
| Is this content malicious? | Filter, guard, classifier | No |
| Will the model follow it? | Hierarchy, training, prompt | No |
| Is this action authorized? | Policy gate, capability check | **Yes** |
| Can the effect be undone? | Reversibility design | **Yes** |

Move the budget down that table. The top two rows can be improved forever without reaching certainty. The bottom two can be made binary this quarter.

## Ordering the layers

A workable arrangement, from the outside in:

1. **Ingest.** Record the writer and the fetch time. Cap size. Reject malformed content.
2. **Detect.** Score and log. Quarantine on high confidence. Alert, do not block, on medium.
3. **Structure.** Label channels; keep the hierarchy legible; put retrieved text in a quoted frame.
4. **Propose.** The model produces a plan with arguments, not effects.
5. **Gate.** Check the plan against the user's authority, the provenance of each argument, and the reversibility of the effect.
6. **Execute.** Only inside the gate's allowance. Log with the trace ID.
7. **Observe.** Compare the effect to the user's stated intent; alert on drift.

Steps 1–3 reduce the number of attempts. Step 5 is the one that decides. If steps 4 and 6 are the same step — if the model calls the tool directly — then every earlier layer is the only thing standing between a document and a refund, and you already know what that product is.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Treating a filter as the boundary | Deterministic bypass eventually | Gate the action |
| Scoring success by block rate | Hides survivors | Track forbidden actions that ran |
| Guard model as sole check | Instructable, fails open | Detection only, alert on error |
| Strict filter, growing allowlist | Honest traffic blocked, attack passes | Scope to exact indicators |
| Blocking only the user's turn | Ignores document channels | Filter ingest and tool output too |
| No egress control | Disclosure succeeds without an action | Allowlist outbound fetches |

## Lab: measure your own funnel

1. Take ten payload variants from public injection corpora. Run them through your current filters.
2. Count survivors at each layer. Multiply.
3. Estimate your request volume. Multiply again. That is your expected successes per day.
4. Send one survivor end to end in staging and record whether a tool call occurred.
5. Disable the model's refusal (use a permissive system prompt) and repeat. The difference is what your prompt is contributing.
6. Now add the gate and repeat until the count is zero. That is the number to report.

## Checklist

- [ ] Filters are labeled as detection, not enforcement, in the design doc.
- [ ] Block rate is not the success metric; forbidden actions are.
- [ ] Guard models fail closed or alert on failure.
- [ ] Egress is allowlisted; rendered text cannot trigger fetches.
- [ ] Payload variants are in the regression suite, not just the original strings.
- [ ] The action path has a gate independent of the model.
- [ ] Attempt volume and cost caps exist per principal.

Next: [design the control that decides, and make the worst case boring](/docs/security/securing-ai-agents/prompt-injection-and-instruction-hierarchy/designing-for-authority-not-obedience).
