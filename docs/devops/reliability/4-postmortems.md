---
sidebar_position: 4
slug: postmortems
title: Postmortems
description: Turn an incident into system change — a blameless timeline, quantified impact, contributing factors, and action items that actually get done.
---

# Postmortems

An incident is expensive. A postmortem is how you get something durable for the money: a system that fails less often or recovers faster.

Done badly, a postmortem is a document that names a person, lists "human error", and produces five action items nobody completes. Done well, it changes a default, adds a check, or removes a class of failure.

## Blameless is not accountability-free

Blameless means: **the analysis assumes people acted reasonably given the information and tools they had at the time.** It does not mean nobody is accountable for fixing the system.

- "Sam deployed a bad config" is blame and stops the analysis.
- "The deploy pipeline accepted a config that referenced a missing key, and no environment validated it before production" is a system finding.

People will hide information if the document becomes a performance review. You need the information more than you need a culprit.

## When to write one

| Trigger | Depth |
|---|---|
| SEV-1 | Full postmortem, review meeting |
| SEV-2 | Full postmortem, async review acceptable |
| SEV-3 with a novel cause | Short write-up |
| Near miss (no impact, but only by luck) | Short write-up; these are cheap lessons |
| Repeat of a known failure | Full postmortem plus a review of why the previous action failed |

Near misses are underrated. The deploy that *would* have dropped the table, caught by a check, teaches the same lesson without the outage.

## The document

```markdown
# INC-412 — checkout errors after v1.9.0

## Summary
For 38 minutes, 40% of checkout requests in eu-west-1 failed with 502s.
A connection pool exhausted under a new retry path. Rollback restored service.

## Impact
- 12,400 failed checkout attempts; 3,100 unique customers
- 38 minutes of degraded checkout; ~35% of the 30-day error budget
- No data loss; no incorrect charges

## Timeline (UTC)
08:02 burn-rate alert fired
08:04 SEV-1 declared; IC assigned
08:06 rollback started
08:09 error rate 18% → 4%
08:14 traffic shifted to eu-central-1
08:19 error rate below 1%
08:40 resolved

## Contributing factors
- The new client retried on connection errors without a cap.
- The pool size was sized for the old call pattern.
- Staging load did not exercise the retry path.
- The canary analysis measured error rate but not connection saturation.

## What went well
- Alert fired within 90 seconds.
- Rollback was one command and had been rehearsed.
- Comms updated the status page at declaration.

## Action items
| Action | Owner | Due | Type |
|---|---|---|---|
| Cap retries and add jitter in the payment client | @sam | 2026-12-05 | prevent |
| Add pool saturation to the canary analysis | @ana | 2026-12-12 | detect |
| Add a load-test scenario for dependency timeouts | @lee | 2026-12-19 | detect |
| Document the traffic-shift procedure | @ana | 2026-12-05 | mitigate |
```

## Quantify impact

Numbers force precision and make severity comparable across incidents:

- **Users affected** and **requests failed** (from metrics, not estimates).
- **Duration** — from first user impact to recovery, not from alert to close.
- **Budget consumed** as a percentage of the SLO allowance.
- **Data impact** — loss, corruption, exposure, incorrect charges.
- **Support load** — tickets and calls, if available.

"Some users were affected for a while" cannot drive a decision. "12,400 failed attempts, 3,100 customers, 71% of the monthly budget" can.

## Contributing factors, not a single root cause

Real incidents have several contributing factors: a code path, a capacity assumption, a missing test, a detection gap, and a process that made the fix slow. Listing only one produces a fix that does not hold.

The "five whys" can help, but it often stops at "human error" or picks a single chain. Prefer:

- **What made the failure possible?**
- **What made it worse?**
- **What made it last longer?**
- **What made it hard to see?**

Each question yields a different action.

## Action items that get done

| Weak | Strong |
|---|---|
| "Improve monitoring" | "Add a burn-rate alert for checkout latency; owner @ana; due 12-12" |
| "Be more careful with config" | "Validate required keys in CI before deploy; owner @sam; due 12-05" |
| "Fix the retry logic" | "Cap retries at 2 with jitter; add a test that asserts the cap" |
| "Update the runbook" | "Add the traffic-shift step, rehearse it in staging, link from the alert" |

Every action needs an owner, a date, and a type: **prevent**, **detect**, or **mitigate**. Track completion. A postmortem whose actions are 20% complete did not change the system.

A useful review question: *if this exact incident happened again tomorrow, which action would shorten it?* Fund that one first.

## The review meeting

Thirty to forty-five minutes, within a week:

1. The IC presents the timeline, without defending decisions.
2. The team adds missing facts and corrects the record.
3. Contributing factors are agreed, not assigned.
4. Actions get owners and dates in the room.
5. The document is published where the whole engineering organisation can read it.

Do not turn the meeting into a trial. Do invite the people who were paged, including whoever made the change — their context is the most useful input.

## Follow-through

Track, per quarter:

- Postmortems written vs incidents that met the threshold.
- Action items completed on time.
- Repeat incidents with the same contributing factor.
- Time from resolution to published postmortem.
- Time to detect and time to mitigate, as trends.

If the same factor appears in three postmortems, the problem is not the incident; it is the action process.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| Naming a person as the cause | Information hiding, no system fix | Describe the system condition |
| "Human error" as the conclusion | Nothing changes | Ask what made the error possible |
| One root cause | Fragile fix | Contributing factors |
| Actions with no owner or date | Nothing happens | Assign both in the meeting |
| Actions that are too vague to verify | Cannot tell if done | Concrete, testable change |
| Publishing months later | Details lost, learning stale | Within a week |
| No near-miss reviews | Miss free lessons | Lower threshold for write-ups |
| Blameless used to avoid accountability | Same incident repeats | Accountability for actions, not people |

## Lab: write one

1. Take the most recent incident you have, even a small one.
2. Write the timeline from logs and chat, with timestamps.
3. Quantify impact from metrics.
4. List at least three contributing factors across code, capacity, detection, and process.
5. Write four actions: one prevent, one detect, one mitigate, one documentation.
6. Assign an owner and a date to each; put them in the tracker.
7. Ask a colleague who was not involved to read it and explain what happened. If they cannot, rewrite the summary.

## Checklist

- [ ] Every SEV-1/2 has a postmortem within a week.
- [ ] The language describes system conditions, not people.
- [ ] Impact is quantified with metrics.
- [ ] The timeline includes detection, declaration, mitigation, and resolution.
- [ ] Contributing factors cover code, capacity, detection, and process.
- [ ] Actions have owners, dates, and a prevent/detect/mitigate type.
- [ ] Action completion is tracked and reviewed.
- [ ] Near misses are written up too.

Next: [prove the controls with load, chaos, restore, and game days](/docs/devops/reliability/resilience-testing).
