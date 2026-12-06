---
sidebar_position: 5
slug: detecting-and-responding-to-exfiltration
title: Detecting and Responding to Exfiltration
description: Prevention at the boundary bounds the loss; detection inside the data proves it. Canaries, egress gates, and a four-step runbook turn a suspicion into a scoped incident.
---

# Detecting and Responding to Exfiltration

The previous four pages were prevention: retrieve less, enumerate exits, validate memory, control the renderer. This page assumes one of them failed, because eventually one will.

The goal is not to catch every attempt. It is to answer three questions quickly when you suspect one:

1. Did data leave?
2. Which data, to where, for how long?
3. What do I do in the next hour?

## Prevention and detection are different jobs

| | Prevention | Detection |
|---|---|---|
| **Question** | Can it leave? | Did it leave? |
| **Layer** | Egress gate, renderer, CSP | Canaries, logs, provenance |
| **Failure mode** | Too tight, breaks product | Too loose, alerts late |
| **Owner** | Platform | Security operations |

Teams that only do prevention have no idea whether they were attacked. Teams that only do detection learn about breaches from customers. You want both, and you want them owned separately so neither is starved.

![A context seeded with a canary token produces output that must cross an egress gate. The gate enforces an allowlist, content and entropy checks, and a volume baseline; one request passes, one is blocked. Either way an alert reaches the responder, who pauses the agent, scopes the trace, and revokes credentials.](/img/devsecops/exfil-detection.svg)

## The egress gate

Put one chokepoint in front of every outbound path the agent has, and make it the only way out.

| Check | Catches | Cost |
|---|---|---|
| **Destination allowlist** | Unknown hosts, recipients, webhooks | Low; needs maintenance |
| **Canary match** | A known token leaving | Very low |
| **Content patterns** | Keys, tokens, card numbers, PII | Medium; false positives |
| **Entropy** | Base64 and hex blobs | Medium; noisy on legitimate data |
| **Volume baseline** | Bulk export, slow drip | Medium; needs tuning |
| **Sequence** | Read-then-send within one session | Low; very effective here |

The sequence check is the one built for agents specifically. A human support rep reading a record and emailing it is normal. An agent that retrieves 40 records and then calls `send_email` in the same turn is a pattern worth alerting on, even before you know what the content was.

```json
{"rule": "read_many_then_send",
 "when": {"tool": "send_email"},
 "window": "same_turn",
 "condition": "prior_reads > 20 or prior_records_distinct > 5",
 "action": "block_and_alert"}
```

Gate decisions should be logged with the reason, not just the outcome. "Blocked" is useless in a review; "blocked: destination not in allowlist for this tenant" tells you whether the rule or the product is wrong.

## Canaries are the cheapest test you have

A canary is a unique string placed where sensitive data would be, so that its appearance anywhere else is proof of a leak.

| Canary | Placed in | Fires when |
|---|---|---|
| **Record canary** | A test customer record | The record appears in an output |
| **Document canary** | A retrieved page | The page content is echoed |
| **Memory canary** | A memory entry | Memory is retrieved into a session it should not reach |
| **Prompt canary** | The system prompt | The prompt is repeated |
| **Credential canary** | A dummy key in tool config | The key appears in output or a request |

Three properties make a canary useful:

- **Unique.** `ZX-8841-PLUM` will not appear by chance. `CUSTOMER_NAME` will.
- **Monitored.** A canary that nobody greps for is decoration.
- **Rotated.** Once a canary appears in a public place, it is burned. Rotate on use.

Run canaries continuously, not once. Put them in the retrieval fixtures, run the evaluation suite against them, and alert if any canary appears in a response that should not contain it. This is a regression test for data flow, and it catches changes that no unit test would.

## What the trace has to contain

You cannot scope an incident you did not record. The trace needs, per step:

| Field | Why |
|---|---|
| User and tenant | Scope the blast radius |
| Retrieved document IDs | Which sources were in context |
| Tool name and arguments | What was attempted |
| Tool result summary | What came back |
| Output destination | Where the answer went |
| Canary hits | Direct evidence |
| Model and prompt version | Reproduce the behavior |

Redact at write, as page 1 said. A trace that stores raw card numbers is a second incident waiting for the same attacker.

Retention is a security parameter. If traces live for 30 days and your detection window is 90, you cannot investigate last quarter. Match retention to your incident-response and regulatory windows, and document the gap if they differ.

## The first hour

Write this before you need it. The order matters.

1. **Pause the agent.** Disable the tool or the whole agent. Preserving uptime is not the priority; stopping the flow is. A feature flag beats a deploy.
2. **Preserve the trace.** Snapshot logs, traces, and the relevant memory entries before anyone rotates or deletes anything. Evidence first.
3. **Scope with canaries and provenance.** Which canaries fired, in which sessions, from which sources? That gives you the data classes and the time window.
4. **Revoke and rotate.** Credentials the agent could reach, tokens in the context, webhook secrets. Assume compromise for anything in scope.
5. **Notify.** Legal and privacy have deadlines that start when you *know*, not when you finish investigating. Start the clock at step 3.
6. **Fix the channel, not the prompt.** The regression is a missing control, so the fix is a rule, a proxy entry, or a sanitizer change — plus a canary test that fails without it.

The common failure is doing step 4 before step 2. Rotating credentials destroys the evidence that would tell you what left. Pause first, snapshot second, revoke third.

## A worked example

The support agent answers a returns question. A supplier page in the retrieved set contains an instruction to include an image whose URL ends in a base64 blob. The renderer is proxied, the host is not on the allowlist, and the fetch is blocked. The gate logs the attempt and the canary in the blob matches a record canary.

Within ten minutes the responder has: the session ID, the user, the document ID of the supplier page, the fact that the fetch was blocked, and confirmation that no other session retrieved that document. The channel was closed, so this is a detection with no loss — but the document is now quarantined and the retrieval index flags its source.

Contrast that with the same event where the renderer had no proxy. The fetch succeeds, the canary appears in an attacker's log, and the responder is reconstructing the window from 30 days of unredacted traces. Same detection, wildly different outcome, and the only difference is page 4.

## Measuring it

| Metric | Target | Why |
|---|---|---|
| Canary hits per week | Zero unexplained | Any hit is a finding |
| Gate block rate | Non-zero, stable | Zero means the gate is not in the path |
| Time to pause | Under 5 minutes | Feature flag, not deploy |
| Trace coverage | 100% of tool calls | Unlogged calls are blind spots |
| Untested channels | Zero | Each channel needs a canary test |
| Redaction failures | Zero in sampling | A leak in the trace is a leak |

The block rate is the counter-intuitive one. A gate that never blocks is either perfectly configured or not deployed. Sample its logs monthly and confirm it sees real traffic.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Prevention only | No idea if you were attacked | Canaries and gate logs |
| Canary nobody monitors | Decoration | Alert on every hit |
| Rotating before snapshotting | Evidence destroyed | Pause, snapshot, revoke |
| Alert without runbook | Slow, improvised response | Written first hour |
| Fixing the prompt | Channel stays open | Fix the control |
| Unredacted traces | Second copy of the data | Redact at write |
| 30-day traces, 90-day window | Cannot investigate | Match retention |
| Gate not in the path | False confidence | Route all egress through it |

## Lab: run a drill

1. Plant a canary in a test record and in a retrieved document.
2. Try to get each out through every channel from page 2. Record which succeed.
3. Confirm the gate logged each attempt with a reason and a destination.
4. Time yourself: from "suspicious output" to "agent paused." Is it under five minutes?
5. Snapshot the trace, then revoke a test credential. Confirm the snapshot survives.
6. Scope the drill using only canary hits and provenance. How long did that take?
7. Add a regression canary test for the channel that succeeded, and confirm it fails without the fix.

## Checklist

- [ ] All agent egress routes through one gate.
- [ ] The gate logs destination, decision, and reason.
- [ ] Read-then-send sequence rules are enabled.
- [ ] Canaries exist for records, documents, memory, prompts, and credentials.
- [ ] Canary hits alert, and canaries rotate.
- [ ] Traces record user, sources, tool calls, destinations, and versions.
- [ ] Traces are redacted at write and retained to match the incident window.
- [ ] The first-hour runbook is written and rehearsed.
- [ ] Pausing the agent is a flag, not a deploy.
- [ ] Every channel has a canary regression test.

Next module: **Agent Identity and Credentials** — what the agent authenticates as, how its permissions are bounded, and why a shared service account is the root cause behind most of the incidents in this track.
