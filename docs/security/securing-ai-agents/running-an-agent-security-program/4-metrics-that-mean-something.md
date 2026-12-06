---
sidebar_position: 4
slug: metrics-that-mean-something
title: Metrics That Mean Something
description: Leading indicators tell you the control exists; lagging outcomes tell you it worked. Report them in pairs, define them precisely, and refuse the ones that reward blocking.
---

# Metrics That Mean Something

A security program without metrics cannot tell improvement from luck, and cannot defend its budget in a quarter where nothing went wrong.

A program with the wrong metrics is worse off, because it will optimise the wrong thing confidently.

![Two panels. Leading metrics: agents in the registry, calls carrying sub and act, canary coverage per channel, and filter precision on real traffic. Lagging metrics: escaped incidents per thousand sessions, time to pause, time to revoke, and true-positive data loss findings. A band splits the audience: engineering weekly, leadership monthly, and nobody reads vanity counts of blocked prompts.](/img/devsecops/metrics-pair.svg)

## Leading and lagging

The distinction is not new, and it is routinely skipped because leading metrics are easier to collect.

**Leading** measures whether a control is in place. It is cheap, immediate, and can be gamed by installing the control without using it.

**Lagging** measures whether the control worked. It is expensive, delayed, and the only kind that is not a proxy.

You need both, in pairs. A leading metric with no lagging partner is optimism: the registry is full, therefore we are safe. A lagging metric with no leading partner is an autopsy: incidents are down, we do not know why, and we cannot tell whether that will hold.

| Leading | Paired lagging |
|---|---|
| Agents in the registry | Agents found outside it |
| Calls carrying `sub` and `act` | Escalations traced to a missing delegation |
| Canary coverage per egress channel | Data-loss findings with a canary present |
| Filter precision on real traffic | Escaped incidents per 1,000 sessions |
| Queue review time | Escape rate on reviewed actions |

The pairing forces the question a single number hides: is the control *present*, and is it *working*?

## Defining the numbers

Every metric needs a numerator, a denominator, and a decision it changes. Without all three it becomes a number people report and nobody uses.

**Escaped incidents per 1,000 sessions.** An escape is a session where the agent did something outside its intended authority and no control stopped it before effect — not a blocked attempt, not a near miss, an effect. Denominator: sessions, not conversations, not users, so it survives growth. This is the only number on the page that is not a proxy.

**Time to pause.** From the decision to halt the agent to the halt taking effect, measured in a drill. Feature flag: minutes. Requires a deploy: hours, and the number is the finding.

**Time to revoke one user.** From "revoke this person's access to the agent" to a verified denial. Measured by actually doing it on a test account, in the same way Module 5's offboarding drill works. If it has never been timed, it is unknown, and the honest report is "unknown".

**Registry coverage.** Agents with a complete, current entry divided by agents discovered in the last census. The denominator is the hard part, and the trend of the denominator is more informative than the ratio.

**Filter precision.** True positives divided by all alerts, sampled from real traffic and adjudicated by a human. A filter at 30% precision is not a control, it is a queue that trains reviewers to click approve — Module 6, again, one layer up.

**Exception age.** Median and maximum age of open exceptions. A rising median means the program is accumulating decisions it has not made.

**Gate effectiveness.** How often a review added a condition, a control, or a deferral. Under 10% over a quarter, the gate is a formality.

## Baselines before targets

The instinct is to set a target — 99% coverage, 90% precision — and then measure against it. Do the opposite.

Measure for three months, then look at the distribution and pick a target just beyond the current best month. Two reasons:

**Targets set before baselines are fiction.** A team that has never measured revoke time will guess an hour and discover it is three days. The target was never achievable, and the first report is a failure that teaches nothing.

**Targets move behaviour more than they move risk.** A precision target attached to a filter invites widening it until the number is met, which is exactly the wrong direction for security. If the target must exist, pair it with a volume metric so widening shows up somewhere.

The exception is a hard floor: *no tier 3 agent without a tested rollback* is a binary, not a target, and belongs in the gate rather than the dashboard.

## What not to measure

Three categories, all common, all harmful.

**Blocked-prompt counts.** Measures activity. Rises when a filter is too tight, falls when it is removed, and says nothing about whether anything dangerous was stopped. If your board deck has "we blocked 40,000 attacks", the number was produced by a regex counting its own matches.

**Maturity scores.** A self-assessment that goes up when you write documents. Useful as a conversation structure, useless as a KPI, and dangerous when it becomes the goal.

**Anything with the word "compliance" in the numerator and no denominator.** "We are 100% compliant with the framework" means someone mapped controls to clauses. It does not mean a single one was tested.

And one subtler error: **averages across a fleet**. A 99.9% delegation coverage number can hide one tier 3 agent at 0%. Report by tier, or report the minimum, not the mean.

## Reporting

Two audiences, two cadences, and the same underlying data.

**Engineering, weekly.** Coverage, precision, queue health, drift, open exceptions, the last drill's timings. Fifteen minutes, in the channel where the work happens, with links to the specific agents that moved. The purpose is to make a gap visible before it is an incident.

**Leadership, monthly.** Escapes, time to pause, time to revoke, exception age, and the decisions that need funding. One page, with a trend and a sentence per line. The purpose is to make a trade-off legible: this is the risk we are carrying, this is what removing it costs.

The monthly page should contain at least one unwelcome number. If every metric is green, either the program is finished — it is not — or the metrics were chosen to be green.

## Common mistakes

- **Leading metrics only.** "The registry is complete" is a statement about a file.
- **Lagging metrics only.** Incidents are a lagging indicator of a control you stopped maintaining a year ago.
- **Averages that hide the tier 3 agent.** Segment by tier.
- **Targets before baselines.** Measure first, aim second.
- **Metrics without a decision.** If no action follows a bad number, delete the metric; it is consuming attention.
- **Precision without recall.** A filter that catches 10% of attacks at 99% precision is precise and useless. Report both, or at least report escapes.
- **Dashboards nobody owns.** A metric with no reader is a metric with no owner, which is the failure this module started with.

## Lab

Pick two metrics from this page and measure them this week, by hand, on one agent.

For each, write the definition before you compute it: numerator, denominator, data source, and the decision a bad value would trigger. Then compute the baseline and compare it to what you expected. The gap between expectation and baseline is the useful output — it is usually a factor of five, and it is usually in the direction of "worse".

Then repeat the exercise for a metric you currently report. Write its decision. If you cannot, you have found a number to stop reporting.

## Checklist

- [ ] Every leading metric has a lagging partner.
- [ ] Every metric has a written numerator, denominator, and decision.
- [ ] Baselines were measured before targets were set.
- [ ] Revoke and pause times were measured in a drill, not estimated.
- [ ] Metrics are segmented by tier, not averaged across the fleet.
- [ ] The monthly report contains at least one number that is not green.
- [ ] Blocked-prompt counts, maturity scores, and compliance percentages are not in the deck.

Next: [The First Ninety Days](/docs/security/securing-ai-agents/running-an-agent-security-program/the-first-ninety-days) is the order of operations for everything above.
