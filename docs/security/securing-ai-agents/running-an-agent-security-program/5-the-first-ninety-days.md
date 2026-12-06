---
sidebar_position: 5
slug: the-first-ninety-days
title: The First Ninety Days
description: Start from the agent you actually run, not the framework you wish you had. Three phases, one agent, and a cadence that survives the people who started it.
---

# The First Ninety Days

The previous pages describe a program in its steady state: a register, a gate, a cadence, metrics with baselines.

Starting from zero, none of that exists, and the temptation is to build it in order — policy, then register, then tooling, then measurement. That order produces a program that is comprehensive, unusable, and abandoned by month five.

![A timeline from day 0 to day 90 in three phases. Days 0–30 find the truth: inventory agents, owners, credentials, and tools; pick two agents that touch money or customer data; measure the baseline. Days 31–60 close the biggest hole on one agent with delegation, scoped credentials, and an egress canary. Days 61–90 make it repeatable with risk tiers, a launch gate, eval fixtures, and two drills.](/img/devsecops/ninety-days.svg)

The order below is the opposite: start with a real agent, fix the thing that would hurt most, then make it repeatable.

## Days 0–30: find the truth

The first month produces one artifact and three numbers. Nothing else matters yet.

**Inventory.** Every agent that can call a model, with an owner, a tier, and the credentials it uses. This will be wrong, and the gaps are the deliverable: each one is an agent nobody was watching.

Four discovery channels, from Module 5's logic: cloud workload inventory, identity-provider logs for non-human accounts, secret-manager access, and egress logs from the model gateway. If you have a gateway, its logs are the most complete census you will get.

**Pick two agents.** Not the most valuable, and not the most visible. The two that touch money or customer data and are owned by a team that will work with you. Program adoption is a political fact before it is a technical one; the pilot has to succeed visibly.

**Measure the baseline.** Four numbers per agent, no targets:

| Number | How to get it |
|---|---|
| Delegation coverage | Calls carrying a user subject, divided by all calls |
| Time to revoke one user | Time it, on a test account |
| Time to pause the agent | Time it, on a staging deploy |
| Escapes last quarter | Incident tickets plus any "we got lucky" stories |

The last one is qualitative and that is fine. The number of people who can tell you a story about an agent acting beyond its authority is a leading indicator of a blank spot in the register.

**Write nothing long.** No policy document, no framework mapping. A one-page register format and a README describing the four numbers. Anything longer is decoupled from the work and will be rewritten in month four.

## Days 31–60: close the biggest hole

Pick one agent and one hole. The hole is usually visible once the four numbers exist, and it is usually the same one: the agent acts as a shared credential, so every action is indistinguishable and revoking it breaks the product.

The fix is Module 5's, and it is deliberately narrow:

1. **Delegation on the highest-value path.** The agent calls the downstream API with a token that carries the user's subject and the agent's identity. Not all paths — one.
2. **Scoped, short-lived credentials.** Per tool, audience-bound, with a TTL measured in minutes. Delete the shared credential from that path.
3. **A canary where data leaves.** One egress channel, one canary string in the context, an alert if it appears outside.
4. **A revoke drill.** Revoke the test account's access end to end and time it. Write the number down; it is now your baseline, and it is probably worse than the estimate.

This month is where most programs stall, because it is migration work inside someone else's service. Two things keep it moving: the team owns the change (you are the partner, not the implementer), and the tier justification is written before the work starts, so the scope is a decision rather than an argument.

The measurable output is one agent at its tier baseline with a working revoke path. Not the fleet — one agent. The rest of the program is that story told repeatedly.

## Days 61–90: make it repeatable

Now, and only now, generalise.

**Tiers as a rubric.** Not a label on a dashboard: a four-value enum with a one-paragraph justification per agent, reviewed by the security partner, and re-assigned when a tool or data source changes.

**A launch gate.** Start with the PR template at tier 2 and 3. Four artifacts, one signature, an expiry. Run it for one month and count how often it changed an answer; if the answer is never, the questions are too easy.

**Fixtures from findings.** Every gap found in the first two months becomes an eval case that fails before the fix and passes after. Module 6's discipline, applied to your own incidents rather than a red team's report. The first ten fixtures are worth more than a framework assessment.

**Two drills.** Pause the agent, and revoke a user. Both timed, both written down, both repeated quarterly. A runbook nobody has run is a document, not a control.

**One monthly hour.** A written agenda: registry gaps, exception ages, escapes, drill times, decisions needed. The same hour every month, owned by a named role. This is the smallest thing that makes the program a program, and it is the first thing to be cancelled when a launch slips.

## What not to do

The failure modes of a first ninety days are consistent enough to list.

**Do not start with a framework.** A control catalogue maps to a program; it does not create one. Teams that start there produce a spreadsheet with 200 rows and no agent register.

**Do not buy a platform first.** A vendor will sell you inventory, discovery, and policy in one box. It is useful in month three, once you know what you are inventorying and why. Bought in month one, it becomes a second source of truth that disagrees with reality.

**Do not gate everything.** Tier 0 and tier 1 agents should not need a review to change a prompt. A gate that fires on everything is a gate that gets bypassed, and you only get one reputation.

**Do not write the policy first.** Write the register and the gate, run them for a month, then describe what you actually do. The policy will be shorter, truer, and people will have already seen it work.

**Do not make it a person.** If the cadence lives in one engineer's calendar, the program ends when they change teams. Attach each item to a role, and put the checklist somewhere the role cannot avoid.

## Getting the work funded

The argument that works is not "we are exposed". Every team is exposed, and the sentence has been true for years.

The argument that works is specific and cheap to check: *one agent, one credential, one drill, ninety days, and here is the number we would report at the end.* Then report it. A time-to-revoke number that drops from three days to under a minute is a better security argument than any framework maturity score, because a executive can hold it in their head.

The second argument is the incident you can point at — in your industry, at a peer, in the news. Not as a threat, as a specification: this is the shape of the failure, this is the control that would have caught it, here is where we do not have it. Module 1's blast-radius framing is the language for this, and it survives contact with a board.

## After ninety days

The cadence becomes quarterly, and the content changes.

- **Widen coverage.** The next four agents from the register, in blast-radius order.
- **Retire exceptions.** Every expired exception is a decision; make it explicitly, or fix the gap.
- **Keep the drills.** They decay fastest, because nothing fails loudly when they stop.
- **Re-tier on change.** A new tool is a new tier conversation, immediately.
- **Read what was allowed.** Sample the approvals and the reviews; the gate's health is the program's health.

The measure of success is not the size of the program. It is whether the cadence survives the people who started it — whether, in eighteen months, a new engineer joins, reads the register, runs the drill, and finds it obvious.

That is the whole track, in one sentence: the controls are the easy part, and the program is the work.

## Common mistakes

- **Starting with the framework instead of an agent.** Maps to a program; does not create one.
- **Buying tooling before knowing the questions.** Produces a second source of truth.
- **A pilot agent nobody cares about.** It succeeds quietly and changes nothing.
- **Fixing the shared credential everywhere at once.** The migration stalls; do one path.
- **Skipping the drill.** The runbook becomes a document and the revoke time becomes a guess.
- **A cadence owned by a person rather than a role.** It leaves with them.

## Lab

Write your own ninety-day plan on one page, with three headings and a name against each.

For each phase, answer: which agent, which hole, which number moves, and who does the work. If any phase needs more than one agent or more than one hole, cut it. A plan with one agent per phase is a plan that finishes; a plan with five is a plan that reports progress in month three and quietly stops.

Then schedule the day-90 review now, with the four numbers as the agenda, and invite the person who will decide whether to fund month four.

## Checklist

- [ ] The register exists, even if incomplete, and lists every agent found so far.
- [ ] Two pilot agents are chosen, with owners who have agreed to the work.
- [ ] Baselines were measured for delegation coverage, revoke time, pause time, and escapes.
- [ ] One agent has delegation, scoped credentials, an egress canary, and a timed revoke path.
- [ ] Tier 2 and tier 3 changes go through a gate with a decision record.
- [ ] Every finding so far has become an eval fixture.
- [ ] The monthly hour exists on a calendar, with an agenda and a role.
- [ ] The day-90 review is scheduled, with the funding decision on it.

Next: [The Securing AI Agents Track Map](/docs/security/securing-ai-agents/track-map) puts all seven modules on one page, with reading paths and the full control surface.
