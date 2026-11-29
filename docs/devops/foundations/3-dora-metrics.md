---
sidebar_position: 3
slug: dora-metrics
title: DORA Metrics
description: The four DORA metrics — deployment frequency, lead time for changes, change failure rate, and failed deployment recovery time — how to compute them, and how they get gamed.
---

# DORA Metrics

Every team has an opinion about whether it is getting faster or safer. Very few can prove it. The **DORA metrics** are the four numbers that make the claim testable, and they are deliberately paired: two measure speed, two measure stability, and improving one at the expense of the other is not improvement.

![Two panels: throughput holds deployment frequency as a bar chart and lead time as a commit travelling to production; stability holds change failure rate as a donut and failed deployment recovery time as a clock](/img/devops/dora-metrics.svg)

## The four numbers

| Metric | Question | Definition | Event source |
|---|---|---|---|
| **Deployment frequency** | How often do we ship? | Successful production deployments per unit time | Deploy pipeline success events |
| **Lead time for changes** | How long does a change take to reach users? | Time from first commit to running in production | Git commit timestamp → deploy timestamp |
| **Change failure rate** | How often does a deploy cause trouble? | Share of deployments that require remediation (rollback, hotfix, patch) | Deploy events joined to incidents/rollbacks |
| **Failed deployment recovery time** | How fast do we recover? | Time from a failed deployment to restored service | Incident start → service restored |

Two clarifications that prevent most arguments:

- **Lead time starts at the commit, not at the pull request.** Measuring from merge hides the review queue, which is often the largest wait.
- **Recovery time starts when the failure begins, not when the alert fires.** Alerting delay is part of your recovery capability, not an excluded cost.

## Throughput and stability are not a trade-off

The naive model says you can ship fast *or* be safe. The data says otherwise: across years of DORA research, teams that deploy more frequently also tend to recover faster and have similar or lower change failure rates. The mechanism is batch size. Small, frequent changes are individually low-risk and easy to diagnose; large, rare changes concentrate risk and obscure causes.

That is why the four metrics are read together:

- High frequency + high failure rate = shipping recklessly. Slow down and fix testing or canaries.
- Low failure rate + low frequency = shipping nothing. The "safety" is the absence of change, not the quality of it.
- High frequency + fast recovery = a team that can afford to experiment, because mistakes are cheap.

A single metric can always be improved in isolation. The pair makes cheating visible.

## What recent DORA reports changed

The metric definitions have evolved, and it is worth knowing which version you are using.

- **MTTR became "failed deployment recovery time."** MTTR (mean time to repair) included every incident, including ones unrelated to a deploy. The narrower metric asks a specific question: after a bad deploy, how long until service is restored? It is more actionable and harder to inflate with unrelated easy fixes.
- **Rework rate was added.** Recent reports track the share of effort spent reworking something just shipped — a direct signal that speed is being bought with rework rather than earned.
- **The "elite / high / medium / low" bands are a moving target.** The numeric cut-offs changed between report years, and they were never meant as targets. Use your own trend and your own distribution; a band from 2019 is a historical curiosity, not a goal.
- **AI adoption is associated with both gains and risk.** The 2024 report found that AI use correlated with lower delivery throughput and stability *at that point*, and that AI tends to amplify whatever platform and process already exist. Strong practices got stronger; weak ones got noisier.

## How to instrument without lying to yourself

The rule is simple: **derive metrics from events, never from surveys.** A quarterly spreadsheet asking engineers "how often do you deploy?" measures memory and optimism.

You need three event streams, joined by service and time:

```json
{"type":"commit","service":"checkout-api","sha":"9f2c1a","author":"ana","at":"2026-11-03T09:12:44Z"}
{"type":"deploy","service":"checkout-api","environment":"production","digest":"sha256:4b1e…","at":"2026-11-03T09:41:02Z","result":"success"}
{"type":"incident","service":"checkout-api","severity":"sev2","started_at":"2026-11-03T10:02:11Z","resolved_at":"2026-11-03T10:19:37Z","caused_by_deploy":"sha256:4b1e…"}
```

From those:

- **Deployment frequency** = count of successful `deploy` events where `environment = production`, per day or week.
- **Lead time** = `deploy.at − commit.at` for the commits included in that deploy. Report the **median and p90**, not the mean — one three-week-old branch should not define the team.
- **Change failure rate** = deployments with a linked failure ÷ all deployments, over the same window. You must define "linked" before you start; typically a rollback or a sev1/sev2 incident attributed to that digest within 24 hours.
- **Recovery time** = `incident.resolved_at − incident.started_at` for incidents caused by a deploy. Median and p90 again.

Automate the collection. If a human has to update a dashboard, the dashboard will be stale within a month.

## Reading the numbers honestly

Metrics are diagnostic instruments, not performance reviews. Used as targets, they degrade immediately — Goodhart's law applies with unusual speed here.

| Symptom | What it usually means |
|---|---|
| Frequency up, lead time flat | You are deploying more small things, but work still queues before deploy |
| Lead time down, failure rate up | Batch size fell but testing or canary coverage did not keep up |
| Failure rate down, frequency down | You stopped shipping; check whether review or approvals became the bottleneck |
| Recovery time up | Rollback is manual, or the on-call does not have authority to act |
| All four flat for a year | You are not measuring, or nothing is changing |

Three habits keep the numbers useful:

1. **Segment.** One number for 40 services is an average of unrelated systems. Track per service, then aggregate.
2. **Pair with a story.** Every trend has a cause: a migration, a reorg, a new platform. The number without the story invites the wrong fix.
3. **Review quarterly, not weekly.** Delivery metrics move slowly. Weekly review produces noise-chasing.

:::warning The metric is not the goal
If a team is told "increase deployment frequency," it will deploy empty commits. If it is told "reduce change failure rate," it will stop deploying risky changes. The goal is a **fast, safe path to production**, and the metrics are how you check whether the path is working.
:::

## Lab: compute your own

Pick one service you own and build the four numbers from data you already have.

1. Export the last 90 days of merges to `main` with timestamps (`git log --first-parent --since=90.days`).
2. Export production deploy events from your CI provider's API.
3. Export incidents from your incident tool (or a `#incidents` channel export if that is all you have).
4. Join them by service and date; compute median and p90 lead time, deploy count per week, failure rate, and median recovery time.
5. Plot four lines over 12 weeks. Do not change anything yet — just look.

If step 2 or 3 is impossible, that is the finding: you cannot currently answer "is delivery improving?" and the first project is instrumentation.

## Checklist

- [ ] Deployment frequency is counted from deploy events, including failed attempts separately.
- [ ] Lead time is measured from first commit, and reported as median and p90.
- [ ] Change failure rate has a written definition of "failure" and a defined attribution window.
- [ ] Recovery time starts at failure onset, not at alert.
- [ ] Metrics are segmented per service and reviewed on a fixed cadence.
- [ ] No individual's performance is judged on any of these numbers.

Next: [who owns the path — roles and team topologies](/docs/devops/foundations/roles-and-topologies).
