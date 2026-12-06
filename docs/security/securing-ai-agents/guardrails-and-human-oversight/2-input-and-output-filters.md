---
sidebar_position: 2
slug: input-and-output-filters
title: Input and Output Filters
description: Filters are a stack with an order. Deterministic checks first, classifiers where their mistakes are cheap, and output shaping that assumes the model will be wrong.
---

# Input and Output Filters

A filter stack is a queue of checks between the user and the effect. The interesting decisions are what goes in it, in what order, and what happens when a stage is slow.

![Seven stages: normalize, allowlist, schema, classifier, model, output schema, and DLP. Cost bars rise from near zero at the deterministic stages to seconds at the model. Deterministic filters run before the expensive judgment.](/img/devsecops/filter-stack.svg)

## Deterministic first

The cheapest checks should reject the most traffic. This is not only about latency; it is about what the classifier sees.

| Stage | What it costs | What it removes |
|---|---|---|
| **Normalize** | Microseconds | Encoding tricks, homoglyphs, invisible characters |
| **Allowlist** | Microseconds | Unknown tools, hosts, recipients |
| **Size and rate** | Microseconds | Floods, oversized payloads |
| **Schema** | Microseconds | Malformed arguments, wrong types |
| **Classifier** | Milliseconds to seconds | Ambiguous intent, novel patterns |
| **Model** | Hundreds of ms to seconds | — |

If a classifier is doing work a schema could do, you are paying for judgment you do not need. Worse, you are training your team to treat the classifier as the gate, which it cannot be.

### Normalize before you compare

Every string comparison in a security check is a normalization claim. If you compare raw bytes, the claim is wrong.

- **Unicode**: NFKC-fold, then reject or strip characters outside the expected script. Confusables turn `admin` into something that renders the same.
- **Percent-encoding**: decode once, then reject any remaining encoded delimiters in a path.
- **URLs**: parse, do not regex-match. Normalize the host, reject userinfo, and resolve redirects before allowlisting (module 3).
- **Whitespace and control characters**: strip zero-width characters and normalize separators, or your keyword list is decorative.

Normalize once, at the edge, and pass the normalized form downstream. Two normalizations that disagree are a bypass.

### Allowlists fail closed

An allowlist is the one filter that is legitimately a boundary. Make it behave like one.

```
if tool not in allowed_tools(user, tenant): reject
if host not in allowed_hosts(tenant): reject
if recipient not in resolved_recipients(user): reject
```

Three properties: the list is server-side, the deny is a hard error, and a missing list is a deny rather than an empty allow.

## Input filters that are worth the name

| Check | Catches | Does not catch |
|---|---|---|
| Tool allowlist | Calls outside the agent's purpose | A permitted tool misused |
| Argument schema | Malformed or oversized input | Valid but wrong values |
| Provenance label | Instructions from retrieved text | Subtle persuasion in data |
| Injection heuristics | Known payload shapes | Anything paraphrased |
| Rate and size | Floods, exfiltration by volume | A single well-formed request |

Injection detection deserves a blunt note: it is a backstop with a short half-life. Attackers iterate against public detectors, and the detector cannot see intent — only text that resembles previous attacks. Use it to raise the cost and to collect data, not as the reason a tool is safe.

The durable input control is module 2's hierarchy: label provenance, strip imperative fragments from external text, and never let retrieved content authorize an action.

## Output filters

Output is where the model's mistakes become the user's problem. It is also easier to check than input, because you know the shape you asked for.

| Check | Rejects |
|---|---|
| **Schema** | Wrong fields, missing citations, unparseable JSON |
| **Length cap** | Runaway generation, bulk dumps |
| **Markup policy** | Raw HTML, embeds, scripts (module 4) |
| **Link and image allowlist** | Fetches to unknown hosts |
| **DLP patterns** | Keys, card numbers, national IDs |
| **Secret canaries** | A canary that should never appear |
| **Self-consistency** | Claims that contradict retrieved facts |

Output DLP is the control most often deployed as a regex over the final string, and that is a reasonable start. Two upgrades matter:

- **Check structure, not just text.** A card number split across JSON fields, or a key in a markdown code block, evades a flat regex. Walk the structure and scan values.
- **Redact before render.** Once the answer is in the DOM or the email, the leak has happened. Redaction belongs on the server, before the channel (module 4).

## Classifiers, honestly configured

If you use a classifier, you need four numbers, not one.

| Number | Meaning | Use |
|---|---|---|
| **Precision** | Of the flagged, how many were real | Queue usability |
| **Recall** | Of the real, how many were flagged | Coverage |
| **False positive cost** | What a block costs | Threshold choice |
| **Latency p95** | What the check adds | Whether it survives load |

Set the threshold from the cost of errors, not from the default. For a read-only answer, a false positive is an apology; for a refund, a false negative is money. Those two should not share a threshold.

Classifiers also drift. A model upgrade, a prompt change, or a new product line moves the distribution. Re-run the labeled set on every release and record precision and recall next to the version, the way you record latency.

## Streaming breaks naive filters

Many agents stream tokens to the user. A filter that runs on the complete response cannot un-send what already arrived.

| Approach | Trade-off |
|---|---|
| **Buffer, then filter** | Safe, but the user waits |
| **Stream with a lookahead window** | Small delay, partial coverage |
| **Stream and redact at render** | Fast, but the client must enforce it |
| **Stream and accept the risk** | Only for content with no secrets |

Pick deliberately. A streaming agent that claims DLP while emitting tokens as they are generated has a DLP claim about a different system.

## False positives are a security problem

Every false positive is a user who learns that the control is noise. At scale, that is how a control gets disabled — not by an attacker, but by the product team responding to complaints.

- **Make the block explainable.** "This request was held because it would send data to an unverified address" beats "blocked by policy."
- **Give an appeal path.** A queue with an SLA, not a support ticket black hole.
- **Track false positives as a metric** and tune against them. A filter at 99% recall and 40% precision will be turned off within a quarter.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Classifier before allowlist | Paying for judgment, noisy queue | Order by cost |
| Comparing unnormalized strings | Trivial bypass | Normalize at the edge |
| Allowlist that warns | Not a boundary | Hard deny |
| Regex-only output DLP | Split fields evade it | Scan structure |
| Filtering after render | Leak already happened | Redact server-side |
| Streaming with no window | Unfiltered output | Buffer or lookahead |
| One threshold for all actions | Wrong cost balance | Per-action thresholds |
| No drift check | Silent recall decay | Re-evaluate per release |

## Lab: build the stack

1. Draw your current filter order. Mark each stage deterministic or probabilistic.
2. Move any deterministic check that runs after a classifier to before it.
3. Test your allowlist with a normal-looking but unlisted host. Does it block or warn?
4. Feed a card number split across two JSON fields to your DLP. Does it catch it?
5. Take one classifier and compute precision and recall on a labeled week. Write both numbers down.
6. Stream a response with a secret in the middle. Where is it redacted?
7. Find a false positive from last month and trace what the user did next.

## Checklist

- [ ] Deterministic checks run before the classifier.
- [ ] Input is normalized once, at the edge.
- [ ] Allowlists are server-side and fail closed.
- [ ] Output is checked for schema, size, markup, and links.
- [ ] DLP scans structure, not only the flat string.
- [ ] Redaction happens before render.
- [ ] Thresholds are per action, not global.
- [ ] Precision, recall, and p95 latency are recorded per release.
- [ ] Streaming has an explicit filtering strategy.
- [ ] False positives are tracked and have an appeal path.

Next: [give a person a decision they can actually make](/docs/security/securing-ai-agents/guardrails-and-human-oversight/escalation-and-human-review).
