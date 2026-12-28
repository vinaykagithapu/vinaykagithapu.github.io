---
sidebar_position: 1
slug: /devops
sidebar_label: Overview
title: DevOps
description: A hands-on DevOps track — the delivery loop, DORA metrics, containers, CI/CD, infrastructure as code, Kubernetes, GitOps, observability, and platform engineering.
image: /img/social/devops.png
---

import {TrackProgress} from '@site/src/components/Progress';

# DevOps

**DevOps** is the practice of shortening the path from an idea to running software — and keeping that path safe enough to use every day. It is not a team you hire or a tool you install; it is a set of technical and organisational decisions that make small, frequent, reversible changes the normal way to work.

This track builds those decisions up in order, using one running example from first commit to production incident.

<TrackProgress track="devops" label="DevOps progress" />

<figure className="doc-map">
  <img
    src="/img/devops/devops-loop.svg"
    width="1000"
    height="540"
    loading="eager"
    decoding="async"
    alt="Animated loop: plan, code, build, test, release, deploy, operate, and monitor around one value stream, with feedback returning to plan."
  />
</figure>

## The running example

Every module uses the same small service, so the pieces fit together instead of arriving as isolated tool tours:

> **`checkout-api`** — a containerised HTTP service with a Postgres database, a handful of internal consumers, and real users who notice when it is down. It is deployed to Kubernetes, built by GitHub Actions, provisioned with Terraform, delivered by Argo CD, and watched with Prometheus and Grafana.

Nothing in the track depends on that exact stack. The patterns — immutable artifacts, environment parity, progressive delivery, infrastructure as code, SLOs — transfer to ECS, Nomad, Cloud Run, or a plain VM with systemd.

## Who this is for

- **Developers** who own the services they ship and want the path to production to stop being someone else's job.
- **Operations and SRE engineers** moving from ticket-driven hand-offs to self-service platforms.
- **Platform teams** who need a curriculum to point new hires at, not a pile of links.

You should be comfortable with a terminal, Git, and one programming language. You do **not** need Kubernetes experience to start; the foundations modules build the vocabulary first.

## The curriculum

| # | Module | What you will be able to do | Status |
|---|---|---|---|
| 1 | **[Foundations](/docs/devops/foundations/what-is-devops)** | Explain the delivery loop, measure it with DORA metrics, and choose the right team shape | **Available** |
| 2 | **[Containers](/docs/devops/containers/why-containers)** | Build small, reproducible images and run a service with Compose | **Available** |
| 3 | **[CI/CD](/docs/devops/ci-cd/pipeline-anatomy)** | Design a pipeline that builds once, tests honestly, and promotes the same artifact | **Available** |
| 4 | **[Infrastructure as Code](/docs/devops/iac/why-infrastructure-as-code)** | Provision environments with Terraform, manage state, and detect drift | **Available** |
| 5 | **[Kubernetes](/docs/devops/kubernetes/why-kubernetes)** | Run, expose, scale, and debug a real workload | **Available** |
| 6 | **[GitOps & progressive delivery](/docs/devops/gitops/why-gitops)** | Deliver from Git with Argo CD, canaries, and instant rollback | **Available** |
| 7 | **[Observability](/docs/devops/observability/why-observability)** | Instrument metrics, logs, and traces; define SLOs that mean something | **Available** |
| 8 | **[Reliability](/docs/devops/reliability/designing-for-failure)** | Write runbooks, run incident response, and learn from postmortems | **Available** |
| 9 | **[Platform Engineering](/docs/devops/platform-engineering/why-platform-engineering)** | Turn the golden path into a self-service platform | **Available** |

All nine modules are complete and self-contained. Read them in order, or jump to the one that matches the problem in front of you.

## Capstone

The capstone folder for this track is `devops/capstone/` in the shared
[`vinaykagithapu/capstones`](https://github.com/vinaykagithapu/capstones)
repository. Its project,
[`checkout-api`](/docs/devops/capstone/checkout-api/), puts the delivery loop
to work in a small service with a complete system design, idempotent payments,
a guarded state machine, JSON access logs, Prometheus metrics, 9 tests, and a
verified live smoke test.

[Open the DevOps capstones →](/docs/devops/capstone/)

## How each module works

1. **The problem** — the failure mode the practice prevents, described concretely.
2. **The model** — one diagram and the minimum theory needed to reason about it.
3. **The commands** — copy-pasteable steps against `checkout-api`.
4. **The lab** — a small change you make in your own repo or cluster.
5. **The checklist** — what "done" looks like, so you can audit an existing setup.

## Start here

Read the four foundations pages in order. They are short on purpose: the goal is a shared vocabulary for every later module.

1. [What is DevOps?](/docs/devops/foundations/what-is-devops) — the loop, the Three Ways, and what DevOps is not
2. [The delivery lifecycle](/docs/devops/foundations/delivery-lifecycle) — commit to production, artifacts, environments, rollback
3. [DORA metrics](/docs/devops/foundations/dora-metrics) — four numbers that keep speed and safety honest
4. [Roles and team topologies](/docs/devops/foundations/roles-and-topologies) — who owns what, and why platform teams exist

:::tip How to read this track
Do not read it as a tool catalogue. For each practice, ask two questions: *what failure does this prevent?* and *how would I measure whether it is working?* The tools change; those questions do not.
:::

---

**Related:** [MLOps](/docs/mlops/mlops-fundamentals/getting-started) applies these practices to models and data; [Security](/docs/security/pipeline-security) covers the trust boundary that pipeline sits inside; [AI Tools](/docs/ai-tools) covers the agents that increasingly write the code being delivered.
