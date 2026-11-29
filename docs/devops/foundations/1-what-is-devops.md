---
sidebar_position: 1
slug: what-is-devops
title: What is DevOps?
description: The delivery loop, the Three Ways, and the economics behind DevOps — plus five things it is not, and an audit checklist you can apply to any team.
---

# What is DevOps?

Picture `checkout-api` at a company that has not adopted DevOps. A product manager writes a ticket. A developer branches for three weeks. A release manager assembles a "release train" once a month. Operations receives a build artifact and a PDF of deployment steps, deploys at 2 a.m. on a Saturday, and discovers the database migration is wrong at 2:40 a.m. Rollback means restoring a backup and losing the day's orders. Everyone agrees the process is painful, and everyone assumes the pain is unavoidable.

It is not. Every part of that story is a design decision, and each one can be made differently.

![Animated loop: plan, code, build, test, release, deploy, operate, and monitor around one value stream, with direction arrows showing continuous flow](/img/devops/devops-loop.svg)

## The short definition

**DevOps is the practice of shortening the path from an idea to running software, while making that path safe enough to use every day.**

Two halves matter equally. Shortening the path without safety produces outages; adding safety without shortening the path produces the release train above. The discipline is the joint optimisation of **speed** and **stability**, and it is measured, not asserted.

It is not a team, a job title, or a product you buy. It is a set of technical and organisational decisions:

- **Small batches.** Merge to trunk daily, not monthly, so each change is easy to review, test, and reverse.
- **One artifact.** Build the binary or image once, then promote that exact digest through every environment.
- **Automated evidence.** Every stage produces a machine-checkable answer — tests passed, image signed, SLO healthy — instead of a human promise.
- **Shared ownership.** The people who write the code operate it, so feedback reaches the people who can act on it.
- **Fast reversal.** Rollback is a routing decision measured in seconds, not a rebuild measured in hours.

## Where the idea came from

The term was coined in 2009, after Patrick Debois organised the first DevOpsDays in Ghent, inspired by a talk John Allspaw and Paul Hammond gave at Velocity titled *"10+ Deploys per Day: Dev and Ops Cooperation at Flickr."* The insight was not new tooling; it was that **development and operations optimise different things** — change versus stability — and that the conflict is structural, not personal.

Since 2014, the annual DORA research (now part of Google Cloud) has tested which practices actually correlate with better delivery and operational outcomes. The consistent finding: speed and stability improve *together* when work is small, automated, and owned end to end. The teams that deploy most often also recover fastest. That result is counter-intuitive only if you assume deploys are inherently dangerous — which they are, when they are large.

## The problem DevOps actually solves

Most delivery pain comes from four structural causes, not from lazy people.

### 1. Batch size

A change that touches 40 files across three services is hard to review, hard to test, and hard to reverse. A change that touches one file is easy on all three counts. **Batch size is the single biggest lever on risk.** Monthly releases are not safer than daily ones; they are the same risk accumulated into one larger, less debuggable event.

### 2. Hand-offs and queues

Every hand-off — dev to QA, QA to ops, ops to the change board — adds a queue. In most organisations, **queue time dwarfs work time**: the code is written in hours and waits in a backlog for days or weeks. Improving the speed of the work without shrinking the queue changes almost nothing.

### 3. Local optimisation

QA is rewarded for finding bugs, so it adds gates. Operations is rewarded for uptime, so it resists change. Development is rewarded for features, so it batches. Each group is behaving rationally; the system they form is slow. DevOps changes the **incentives and the interfaces**, not the individuals.

### 4. Slow, ambiguous feedback

If the first signal that a change is broken arrives from a customer, the feedback loop is measured in hours and the cause is unknown. If it arrives from a failing test in four minutes, the cause is the change you just made. **Feedback speed determines debugging cost**, which is why CI is the first thing to fix and the last thing to skip.

## The Three Ways

The DevOps Handbook frames the work as three flows. They are a useful lens because each one has concrete practices behind it.

| Way | Principle | What it looks like in practice |
|---|---|---|
| **1. Flow** | Optimise the whole system's throughput; keep work moving in small batches | Trunk-based development, CI, one artifact, automated environments, WIP limits |
| **2. Feedback** | Shorten and amplify the loop from production back to the maker | Fast tests, observability, SLOs, canaries, blameless incident review |
| **3. Continual learning** | Build a culture where experimentation and repetition are safe | Postmortems, game days, chaos experiments, training, shared runbooks |

The loop diagram is Way 1. The arrows are Way 2. The fact that the loop repeats and improves is Way 3. Most failed "DevOps transformations" install the tools for Way 1 and skip the other two — which is why the tools do not stick.

## What DevOps is not

**It is not "no ops."** Someone still runs the database, patches the kernel, and answers the page. The question is whether that work is hidden behind a ticket queue or exposed as a product with an owner.

**It is not a team you create.** A "DevOps team" that receives work from developers is a rebranded operations silo. It recreates the hand-off it was meant to remove. Platform teams are different: they provide self-service, not a queue.

**It is not a toolchain.** Kubernetes, Terraform, and Argo CD are amplifiers. Applied to a broken process, they make the brokenness faster and harder to see.

**It is not "you build it, you run it" as a threat.** The full sentence — from Werner Vogels — is about giving teams the **control** to operate what they build: the dashboards, the deploy button, the on-call rotation, and the authority to fix it. Responsibility without control is just more on-call.

**It is not only for web companies.** The constraints differ in regulated environments, but the levers — small batches, automated evidence, reversible changes — apply everywhere. Auditors generally prefer reproducible pipelines to manual sign-off.

## CALMS: a five-minute audit

A common checklist for assessing where a team actually is:

| Letter | Question to ask | Warning sign |
|---|---|---|
| **C**ulture | Can anyone name the last incident and what changed because of it? | Incidents are followed by blame, or by silence |
| **A**utomation | Can a new engineer deploy to production on day one? | Deployment requires a named person's laptop |
| **L**ean | How much work is in progress versus finished? | Everyone is 90% done on five things |
| **M**easurement | Do you know your lead time and change failure rate? | The only metric is "tickets closed" |
| **S**haring | Do teams publish runbooks, postmortems, and designs? | Knowledge lives in one person's head |

None of these require a purchase order.

## The economics, in one paragraph

Delivery is a queueing system. Throughput is limited by the **bottleneck**, and lead time grows with **work in progress** — roughly, lead time ≈ WIP ÷ throughput (Little's law). Adding people to a queue makes it longer, not faster. Reducing batch size and WIP is what makes the queue shorter. This is why "we need more engineers" is often the wrong first answer and "we need to finish fewer things at once" is the right one.

The other half is the **cost of delay**: a feature that sits six weeks in review has already lost six weeks of value, and the organisation paid for it the whole time. DevOps is, in financial terms, the practice of not paying for idle inventory.

## What good looks like

A team that has genuinely adopted these practices can answer yes to all of these:

- [ ] A change can go from merged to production in under an hour, on a normal Tuesday, without a meeting.
- [ ] The artifact deployed to production is byte-identical to the one tested in CI.
- [ ] A failed deploy can be reversed in minutes by re-pointing traffic or redeploying a previous digest.
- [ ] The team knows its deployment frequency, lead time, change failure rate, and recovery time — and can show the trend.
- [ ] The person who wrote the code is on the rotation that gets paged for it.
- [ ] Configuration and secrets live outside the artifact and are injected per environment.
- [ ] A new hire can ship a trivial change on their first day by following a documented path.

If most boxes are empty, the next three pages are the map: the [delivery lifecycle](/docs/devops/foundations/delivery-lifecycle), the [four DORA metrics](/docs/devops/foundations/dora-metrics), and [who owns what](/docs/devops/foundations/roles-and-topologies).

:::tip The one question to keep asking
For every practice in this track, ask two things: **what failure does this prevent?** and **how would I measure whether it is working?** If a tool cannot answer both, it is decoration.
:::
