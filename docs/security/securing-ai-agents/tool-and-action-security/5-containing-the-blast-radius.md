---
sidebar_position: 5
slug: containing-the-blast-radius
title: Containing the Blast Radius
description: Assume a payload lands. Budgets, breakers, a kill switch, and a trace good enough to investigate are what let you run an agent you cannot fully trust.
---

# Containing the Blast Radius

Everything in this track has been about preventing a bad action. This page assumes one happens.

Not because the earlier pages are wrong, but because a control you have never exercised is a hypothesis. An agent that can only be safe is an agent you cannot operate. An agent that is *bounded* can run while you learn.

Containment is four things: limits on the effect, a way to stop it, a record of what it did, and a runbook for the day it does something you did not plan.

![A proposed action passes three gates: argument checks stop one bad argument, budgets and rate limits stop many bad attempts, a circuit breaker and kill switch stop a sustained campaign. Below, four trace fields answer who acted, what happened, why it was allowed, and whose text supplied the arguments.](/img/devsecops/blast-radius.svg)

## Limits on the effect

The cheapest containment is a number. Before an agent can cause unbounded harm, someone should have decided how much harm is acceptable per unit of time.

| Limit | Definition | On breach |
|---|---|---|
| **Per action** | Max amount, size, or recipients | Refuse; require approval |
| **Per user per hour** | Effects for one principal | Refuse; alert |
| **Per session** | Effects in one conversation | End session; alert |
| **Per tenant per day** | Aggregate effect | Page the owner |
| **Per tool** | Global cap | Disable the tool |

Set them from the business, not from the model. "A support agent should not issue more than $2,000 of refunds per hour" is a business statement, and it is the one that decides whether a campaign is a nuisance or a quarter.

Two implementation notes:

- **Deny on breach, and say why.** A budget refusal is a clean, explainable error. A model that is told "you have reached today's refund limit" will usually route the customer to a human.
- **Alert on breach, always.** A budget hit is the cheapest early warning you will get, and it costs nothing to send.

## Rate limits and the campaign

Budgets bound value. Rate limits bound rate, which is what turns a single exploit into a scan.

An injection that works once will be run a thousand times. If each attempt takes a second, the attacker gets a thousand samples before your on-call finishes their coffee. A per-principal rate limit does not stop the first attempt; it stops the ten-thousandth from being the one that works.

Combine the two: rate limits by principal and IP, budgets by tenant and tool, and a global cap that nobody expects to hit until the day they do.

## Circuit breakers

A breaker watches a signal and pauses the agent without a human. The signal has to be one that is cheap to compute and hard to game.

| Signal | Trips when | Why it works |
|---|---|---|
| Gate refusal rate | Spikes above baseline | The attacker is probing |
| Non-user provenance | Any state-changing action | Injection by definition |
| Tool error rate | Cliff after a deploy | The tool changed |
| Effect anomalies | Amount or recipient outside the norm | The payload found a path |
| Off-hours writes | Write at 3 a.m. from a read workflow | Nobody legit is asking |

The breaker's job is to buy minutes, not to be right. If it trips on a false positive, a human clears it in the morning. If it does not trip, the campaign continues at machine speed.

Decide in advance who clears a breaker and what they look at. A paused agent with no clearing procedure becomes a permanent outage.

## The kill switch

Every agent needs one control that stops everything, now, without a deploy.

| Scope | Stops | Use when |
|---|---|---|
| **Session** | One conversation | One user is compromised |
| **Tool** | All calls to a tool | A tool is misbehaving |
| **Agent** | All actions by this agent | Active incident |
| **Global** | All agents | Platform-level failure |

Requirements that make it real:

- Reachable by on-call without repository access, CI, or an approval chain.
- Documented in the runbook with the exact command or button.
- Tested on a schedule — quarterly at minimum, with the test logged.
- Restores to a known state; a resume path exists and is also documented.
- Does not require the model, the LLM provider, or the tool vendor to cooperate.

An untested kill switch is a diagram. Test it in staging, then test it in production during a quiet hour, and write down what broke.

## The trace

Containment without a record is guesswork. You need to answer four questions for any effect, weeks later, without the model's help.

| Field | Example | Answers |
|---|---|---|
| **Principal** | `user:4412`, `session:9f3a` | Who acted, on whose behalf |
| **Action** | `issue_refund`, args hash, amount | What happened |
| **Verdict** | `allow`, rule `refund.limit.200` | Why it was allowed |
| **Provenance** | `document:8841#chunk-3` | Whose text supplied the arguments |

Practical requirements:

- **Append-only.** The agent must not be able to edit its own history. Write to a store the runtime cannot modify.
- **One trace ID end to end.** The proposal, the gate verdict, the tool call, and the effect share it. Approval and commit reference it too.
- **Tamper-evident.** Hash-chain the entries or ship them to a system with its own retention. "The agent said it did not do it" is not evidence.
- **Retained past the incident window.** Long enough to answer a complaint filed a quarter later. Check your legal retention before choosing 30 days.
- **Queryable by provenance.** If you cannot ask "which documents caused state changes," you cannot find the next one.

## The incident runbook

Agents fail in ways that surprise on-call because the mental model is wrong. A refund incident is not "the model said something bad"; it is "an effect was applied by a principal that should not have applied it."

Write the runbook before the incident:

1. **Stop.** Trip the switch at the narrowest scope that works. Session first, then agent.
2. **Preserve.** Snapshot the trace, the context, the documents, and the token records before anything is rotated. You cannot reconstruct the context later.
3. **Scope.** Query the trace by provenance and by principal. Which effects ran, for which users, from which documents?
4. **Revoke.** Rotate the credentials, revoke the tokens, and invalidate the idempotency keys for pending effects.
5. **Reverse.** Cancel reserves. Issue compensations where they exist. Tell the customers you can.
6. **Notify.** Security and legal on their timelines; the affected users on yours.
7. **Fix.** Add the fixture. The incident is not closed until the exact payload fails a test.
8. **Resume.** Restore the agent with the new control, at reduced limits, and watch the breaker.

Step 2 is the one teams skip and regret. Rotating credentials is satisfying and destroys the evidence that tells you how far it went.

## What good looks like

An agent you can operate has these properties, and none of them require the model to be trustworthy:

- The worst action is bounded by a number someone chose.
- The agent can be stopped in seconds by someone who is not an engineer.
- Every effect has a trace that names the writer of every argument.
- A single document can be implicated in, and removed from, every effect it caused.
- The incident runbook has been rehearsed, not just written.

That is containment. It is not as satisfying as a perfect classifier, and it is the only thing that survives contact with an attacker.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| No budget | One payload, unbounded loss | Per-action and per-day caps |
| Breaker with no clearing path | Permanent outage | Named owner, documented reset |
| Untested kill switch | Fails when needed | Quarterly drill |
| Editing traces | No evidence | Append-only store |
| Truncated retention | Cannot answer later | Retain past incident window |
| Rotating before snapshotting | Blind response | Preserve, then revoke |
| Incident closes without a fixture | Repeat next month | Add the payload to CI |

## Lab: contain one agent

1. Pick the agent's most damaging effect and write the per-hour budget a business owner would accept.
2. Implement it, then breach it in staging. Confirm the refusal is clean and the alert fires.
3. Add a rate limit by principal. Confirm the thousandth attempt is cheap to refuse.
4. Wire one breaker to non-user provenance. Trip it with a test document and confirm the agent pauses.
5. Find the kill switch, or build it. Time how long it takes from page to stopped.
6. Query the trace for one effect. Can you name the writer of every argument?
7. Rehearse the runbook with someone who has not read this page.

## Checklist

- [ ] Per-action and per-day effect limits exist and are owned.
- [ ] Rate limits are per principal and per tool.
- [ ] At least one breaker trips on provenance or refusals.
- [ ] The kill switch is reachable, documented, and drilled.
- [ ] Traces are append-only and tamper-evident.
- [ ] Every effect is attributable to a writer per argument.
- [ ] Retention outlasts the complaint window.
- [ ] The runbook is rehearsed and includes preservation before revocation.
- [ ] Incidents close with a regression fixture.

Next module: **Data Protection and Exfiltration** — what the agent may read, where it may send it, and how tenant boundaries survive retrieval, memory, and rendering.
