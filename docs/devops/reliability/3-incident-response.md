---
sidebar_position: 3
slug: incident-response
title: Incident Response
description: Declare, assign roles, stabilise, communicate, and hand off — a repeatable process for the worst hour, independent of the technical cause.
---

# Incident Response

The hardest part of an incident is rarely the missing knowledge. It is the coordination: five people debugging in parallel, nobody talking to support, two people restarting different things, and a status page that still says "investigating" an hour after resolution.

Incident response is the process that makes the technical work possible.

![Incident timeline from detection to learning, with parallel IC, ops, comms, and scribe lanes](/img/devops/incident-timeline.svg)

## Severity

Define severity by **user impact**, not by which component is unhappy.

| Severity | Definition | Examples | Response |
|---|---|---|---|
| **SEV-1** | Users cannot complete a core journey, or data is at risk | Checkout fails for everyone; wrong charges | Page immediately, all hands |
| **SEV-2** | Degraded core journey or a core journey at risk | Checkout slow for one region; payment retries elevated | Page on-call, IC assigned |
| **SEV-3** | Minor or internal impact, workaround exists | One internal tool down; elevated errors on an unused route | Ticket, business hours |
| **SEV-4** | No user impact yet | Disk filling slowly; certificate expires in 30 days | Backlog |

Ambiguity is a reason to declare, not to wait. It is easy to downgrade a SEV-2; it is expensive to discover at minute forty that nobody was in charge.

### Declaration triggers

Write concrete triggers, so declaration is not a judgement call under stress:

- The SLO burn-rate alert fires for more than five minutes.
- Checkout success drops below 99% for ten minutes.
- A dependency reports a major outage and your breaker is open.
- A deploy correlates with a new error class.
- Data integrity is in question, regardless of user impact.

## Roles

| Role | Owns | Does not do |
|---|---|---|
| **Incident commander (IC)** | Direction, decisions, roles, timeline | Debug the system |
| **Operations lead** | Diagnosis and mitigation | Talk to stakeholders |
| **Communications lead** | Status page, support, leadership | Change the system |
| **Scribe** | Timestamps, decisions, links | Decide |

On a small team, one person may hold two roles — but never IC and operations at the same time. The IC's job is to keep the room coordinated, ask "what is our next best action?", and prevent two people from changing the same thing.

> **You are not your code.** The person who wrote the service is a valuable expert, not automatically the IC. Rotate the role so more than one person can run an incident.

## The first ten minutes

1. **Confirm impact.** Is it real, and who is affected? Metrics, not a single report.
2. **Declare.** Create the channel, set the severity, page the roles.
3. **Assign an IC.** If nobody is in charge, nobody is mitigating.
4. **Stabilise.** Roll back, abort the canary, fail over, disable the feature. Stop the bleeding before finding the cause.
5. **Start the timeline.** Timestamp the declaration and every decision.

The scribe's first entries are often the most valuable artifact of the whole incident:

```text
08:02 alert CheckoutApiErrorBudgetFastBurn fired
08:04 declared SEV-1, IC @ana, ops @sam, comms @lee
08:06 rollback of v1.9.0 started (candidate cause)
08:09 error rate 18% → 4%, still above SLO
08:12 breaker to payments open; degradation confirmed
08:14 mitigation: traffic shifted to eu-central-1
08:19 error rate below 1%; monitoring
08:40 resolved; burn returning to normal
```

## Stabilise before you diagnose

The instinct is to understand. The discipline is to stop the harm:

- **Rollback is a diagnostic tool.** If the timing correlates with a deploy, revert first. You can diagnose the reverted commit later, safely.
- **One change at a time.** Two simultaneous changes make the next observation uninterpretable.
- **Prefer reversible actions.** A feature flag, a traffic shift, or a rollback beats a live schema edit.
- **Write down hypotheses, then test the cheapest one.** Do not let the loudest theory become the plan.
- **Do not restart everything.** Restarts destroy evidence and can turn a partial outage into a cold-start outage.

The IC asks three questions on a loop:

1. What is the current user impact?
2. What is the next action, and who owns it?
3. When will we know whether it worked?

## Communication

Users and stakeholders need a different update from the debugging channel.

**Internal channel, every 10–15 minutes during active mitigation:**

```text
[08:14] SEV-1 update
Impact: ~40% of checkout requests failing in eu-west-1.
Current theory: payment provider timeouts exhausting connections.
Action: rollback complete; breaker open; traffic shifting.
Next update: 08:24 or on material change.
IC: @ana
```

**Status page, at declaration and every 30 minutes:**

```text
Investigating — Checkout errors
Some customers may be unable to complete checkout. We have identified
the cause and are applying a fix. Next update at 08:30 UTC.
```

Rules:

- State impact in user terms, not component names.
- Give a next-update time and keep it, even if the update is "no change".
- Never speculate about cause on the public page.
- Tell support before telling the world, so they can answer tickets.
- Record decisions, not only actions.

## Escalation and outside help

Escalate when:

- The IC cannot name a next action.
- The mitigation requires access nobody on the call has.
- The incident crosses a team boundary.
- Data loss or a security event is suspected — these have separate processes; invoke them early.

Bringing in help is not failure. A second team that knows the database can shorten an incident by an hour. Hand over context, not just the pager.

## Handoff during a long incident

At shift change or after two hours:

```text
State: SEV-1, mitigated, error rate 0.4%, burn 2×.
What we know: connection pool exhausted after v1.9.0; rollback applied.
What we tried: pool size increase (no effect), rollback (effective).
Open questions: why did the new version open more connections?
Next actions: watch burn until 12:00; prepare a postmortem.
Who has access: @sam holds break-glass; @ana is IC until 12:00.
```

The incoming IC repeats the state back. If the summary cannot be repeated, it is incomplete.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| Waiting for certainty to declare | Delayed response, no coordination | Declare on triggers |
| IC also debugging | Nobody coordinates | Separate roles |
| Two people changing prod | Uninterpretable results | One change at a time |
| Restarting everything first | Evidence lost, cold-start outage | Rollback or isolate |
| No status page until resolution | Support blindsided, users speculate | Update at declaration |
| Debugging in DMs | No shared timeline | One incident channel |
| Blaming a person in the channel | People hide information | Facts and actions only |
| No handoff note | Context lost at shift change | Written state transfer |

## Lab: run a game day

1. Pick a realistic scenario: payment timeouts, a bad deploy, or a zone loss.
2. Write the injection and the expected user impact; tell the participants only that an exercise will happen.
3. Page a volunteer IC who did not build the service.
4. Require a declaration, roles, a status update, and a timeline.
5. Inject a second surprise: the first rollback command fails.
6. Stop the exercise at 45 minutes; compare the timeline to the runbook.
7. Fix the first three gaps you found, with owners and dates.

## Checklist

- [ ] Severity is defined by user impact, with concrete declaration triggers.
- [ ] IC, operations, communications, and scribe roles are named.
- [ ] The first ten minutes are written and practised.
- [ ] Stabilisation precedes root-cause analysis.
- [ ] One change happens at a time, and it is recorded.
- [ ] Status updates have impact, action, and a next-update time.
- [ ] Escalation paths and break-glass access are documented.
- [ ] Long incidents have a written handoff.

Next: [learn from the incident without blaming the person](/docs/devops/reliability/postmortems).
