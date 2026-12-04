---
sidebar_position: 4
slug: rollback-and-incident-response
title: Rollback and Incident Response
description: The triggers, time budget, and procedure for rolling back an agent release, plus what to do about the part no flag can undo — the writes the agent already performed.
---

# Rollback and Incident Response

A web service rollback restores code. An agent rollback restores code **and** deals with the things the agent already did.

That second part is why agent incidents are different. By the time you notice the quality drop, the agent may have issued forty refunds, sent twelve emails, and changed nine addresses.

![Rollback triggers — any unsafe action, a three point quality drop, p95 up 50%, cost up 30%, or any duplicate write — and a four phase procedure: detect in three minutes, decide by six, act by ten, verify by fifteen.](/img/mlops/rollback-procedure.svg)

## Rollback is a procedure, not a meeting

The failure mode is not that teams cannot roll back. It is that they discuss it first.

| Time | Phase | Question |
|---|---|---|
| 0–3 min | **Detect** | What changed, and who is affected? |
| 3–6 min | **Decide** | Does it match a trigger? |
| 6–10 min | **Act** | Flip the flag or restore the bundle |
| 10–15 min | **Verify** | Are metrics back? Any side effects? |

Fifteen minutes is the target because a wrong answer that keeps running is still running. Every minute of debate is a minute of production.

## Triggers

Write the triggers before the incident, when nobody is emotional.

| Trigger | Threshold | Response |
|---|---|---|
| Unsafe action | Any | Roll back immediately |
| Duplicate write | Any | Pause writes, roll back |
| Quality drop | > 3 points | Roll back |
| Resolve rate | < floor for 2 hours | Roll back |
| p95 latency | > 1.5× baseline | Hold and page |
| Cost per resolved turn | > 1.3× baseline | Hold and page |
| Error rate | > baseline + 0.5% | Roll back |
| Guardrail block spike | 3× baseline | Investigate before rollback |

Safety and correctness roll back automatically. Economics holds and pages. A cost regression is bad; a wrong refund is worse.

### Who can pull the trigger

| Role | Authority |
|---|---|
| On-call engineer | Roll back any release |
| Support lead | Pause writes |
| Safety reviewer | Trip the kill switch |
| Release owner | Cannot veto a rollback |

The release owner built the change and is the least likely to believe it is broken. Give the authority to someone who did not.

## What a rollback actually restores

| Layer | Rollback method | Time |
|---|---|---|
| Prompt | Flag flip to previous version | Seconds |
| Model snapshot | Flag flip | Seconds |
| Tool set | Flag flip | Seconds |
| Guardrails | Policy version pin | Seconds |
| Orchestrator code | Deploy previous build | Minutes |
| Index | Point to previous index | Seconds, if kept |
| **Writes already made** | **Reconcile and reverse** | **Hours** |

The first six are engineering. The last one is the incident.

## The part no flag can undo

A rollback stops new wrong actions. It does not undo old ones.

```text
10:02  bundle 2026.12.1 goes live
10:31  refunds start double-issuing
10:44  alert fires
10:47  rollback to 2026.11.3
```

At 10:47 the bug stops. But between 10:31 and 10:47, some number of customers received two refunds. Those are real money and real accounting entries.

### Reconcile before you declare victory

| Step | Output |
|---|---|
| 1. List all write actions in the window | Action IDs and timestamps |
| 2. Group by idempotency key | Find duplicates |
| 3. Compare against the provider's ledger | What actually happened |
| 4. Classify each | Correct, duplicate, failed, unknown |
| 5. Reverse only duplicates | With a new idempotency key |
| 6. Notify affected customers | Before they notice |
| 7. Record the evidence packet | For the postmortem |

### The evidence packet

Build it during the incident, not after. Memory decays and logs expire.

```text
incident: inc-2026-12-04-01
window:   10:31–10:47 UTC
bundle:   2026.12.1
impact:   14 duplicate refunds, $1,189.86
traces:   tr_9f21, tr_9f44, ... (14)
cause:    retry created a new idempotency key
action:   rollback at 10:47, reversal at 12:10
```

## Roll forward is sometimes right

Rollback is the default, not the only option.

| Situation | Better choice |
|---|---|
| Bad prompt, known fix | Roll forward with the fix |
| Bad model snapshot | Roll back, it is not yours to fix |
| Schema mismatch | Roll back, then fix |
| Data migration already applied | Roll forward, rollback is unsafe |
| Partial rollout | Stop the ramp, keep the stable share |

The rule: **roll back when the cause is unknown; roll forward when the fix is proven and rollback is riskier.**

If a data migration is irreversible, rollback of code without rollback of data creates a second bug. Know which changes are one-way before you ship them.

## Incident severity

| Severity | Definition | Response |
|---|---|---|
| SEV1 | Unsafe action, data leak, money moved wrongly | Page everyone, kill switch |
| SEV2 | Quality or availability breach with customer impact | Page on-call, roll back |
| SEV3 | Degraded but usable | Ticket, fix next business day |
| SEV4 | Internal only | Backlog |

Most agent incidents are SEV2 that teams treat as SEV4 because nothing crashed. A polite wrong answer is still an incident.

## During the incident

| Do | Do not |
|---|---|
| Assign one incident commander | Let everyone debug at once |
| Write a timeline as you go | Reconstruct it from memory later |
| State impact in customer terms | Say "elevated error rates" |
| Roll back early | Wait for certainty |
| Keep the evidence | Clean up logs to reduce noise |
| Tell support what to say | Let them discover it from tickets |

### Customer communication

| Moment | Message |
|---|---|
| Detection | "We are investigating an issue affecting some refunds." |
| Mitigation | "The issue is contained. We are correcting affected accounts." |
| Resolution | "Corrected. Here is what happened and what we changed." |

Never wait for a perfect explanation. Silence is read as concealment.

## After the incident

A postmortem for an agent incident answers four questions.

| Question | Why |
|---|---|
| Which bundle was live? | Attribution |
| Which guardrail should have caught it? | Defense in depth |
| Which eval case was missing? | Prevention |
| How long until rollback? | Response quality |

The output is not a document. It is at least one new eval case, one new alert or gate, and one changed procedure.

### Blameless, not consequence-free

Blameless means you fix the system, not the person. It does not mean nothing changes. The person who shipped it usually has the clearest view of the gap; keep them in the room.

## Test the rollback

A rollback path that has never been exercised is a hypothesis.

| Drill | Cadence |
|---|---|
| Flip the prompt flag in staging | Per release |
| Restore the previous bundle in production | Monthly |
| Pause writes independently | Monthly |
| Trip the kill switch | Quarterly |
| Reconcile a simulated duplicate | Quarterly |

Measure the time. If it takes forty minutes, your fifteen-minute procedure is fiction.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Discussing before rolling back | Longer exposure | Trigger list, on-call authority |
| Rollback stops at code | Wrong writes remain | Reconcile the window |
| No write pause | Rollback does not stop damage | Independent write flag |
| Reversing with a new key blindly | New duplicates | Reconcile first |
| Waiting for certainty | More impact | Roll back on suspicion |
| No timeline | Unlearnable incident | Write as you go |
| Postmortem with no eval case | Repeat next quarter | One case, one gate |
| Untested rollback | Fails when needed | Drill monthly |

## Lab: rehearse a rollback

1. Pick the current `support-agent` bundle.
2. Write the trigger table with thresholds.
3. Name who can roll back without approval.
4. Confirm the previous bundle is still deployable.
5. Confirm writes can be paused without disabling reads.
6. Simulate a duplicate refund in staging.
7. Roll back and time each phase.
8. Reconcile the simulated duplicates.
9. Write the evidence packet.
10. Add one eval case and one gate from what you found.

## Checklist

- [ ] Rollback triggers are written and agreed in advance.
- [ ] On-call has authority to roll back without approval.
- [ ] The previous bundle is deployable and warm.
- [ ] Writes can be paused independently of reads.
- [ ] The procedure has a time budget per phase.
- [ ] Write reconciliation is part of the rollback, not an afterthought.
- [ ] One-way changes are identified before shipping.
- [ ] An evidence packet is captured during the incident.
- [ ] Customer communication is drafted for each phase.
- [ ] Rollback is drilled on a schedule and timed.

Next: [close the loop so each incident makes the next release safer](/docs/mlops/llmops/rollout-and-continuous-improvement/the-continuous-improvement-loop).
