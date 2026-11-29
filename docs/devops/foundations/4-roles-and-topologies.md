---
sidebar_position: 4
slug: roles-and-topologies
title: Roles and Team Topologies
description: Who owns the delivery path — Conway's law, the four team types, interaction modes, on-call, and why a "DevOps team" usually recreates the silo it was meant to remove.
---

# Roles and Team Topologies

Tools do not deploy software; teams do. And the shape of a team predicts the shape of its software with uncomfortable reliability. This page is about the organisational half of DevOps: who owns what, how teams should interact, and which structures quietly recreate the hand-offs the whole discipline is trying to remove.

## Conway's law, and what to do about it

> "Organizations which design systems are constrained to produce designs which are copies of the communication structures of these organizations."
> — Melvin Conway, 1968

If four teams own four services, you will get four services with four integration points. If a database team sits between application teams and the database, every schema change becomes a ticket. This is not a failure of effort; it is a structural consequence.

The practical response is the **inverse Conway manoeuvre**: decide what architecture you want, then shape teams to match it. Want a service that can be changed independently? Give it one team that owns its code, its pipeline, its database migrations, and its on-call. Want a shared platform? Build a team whose product is that platform.

## The four team types

The Team Topologies model (Skelton and Pais, 2019) names four kinds of team. Most healthy organisations have all four, in different proportions.

| Type | Purpose | Example |
|---|---|---|
| **Stream-aligned** | Owns a flow of value end to end — the default team | The team that owns `checkout-api`, its pipeline, and its pager |
| **Platform** | Provides self-service capabilities that reduce cognitive load | The team that runs the Kubernetes clusters, CI runners, and deployment templates |
| **Enabling** | Helps stream-aligned teams acquire a capability, then leaves | A specialist who pairs with teams for six weeks to get observability right |
| **Complicated-subsystem** | Owns a component that genuinely needs deep specialists | A pricing engine, a video transcoder, a fraud model |

Two rules make the model work:

1. **Stream-aligned teams are the default.** Most engineers should sit in a team that owns a value stream, not in a functional silo.
2. **Every team has a clear consumer.** A platform team's consumers are developers. An enabling team's consumers are other teams. If a team cannot name its consumer, it is probably a committee.

### Team size and cognitive load

A team is not a department. The useful unit is roughly **5–9 people**, with the boundary drawn around a **domain**, not a technology. "The Kubernetes team" is a technology boundary; "the checkout team" is a domain boundary. The first forces every feature to cross a team; the second lets the team own its stack.

**Cognitive load** is the real constraint. A team that must understand Kubernetes, Terraform, Kafka, Postgres, and a service mesh to ship a button press will ship slowly. Platform teams exist to absorb that load, not to take ownership away.

## Three ways teams interact

Team Topologies also names the interaction modes. Being explicit about them prevents the most common dysfunction: everything becoming a meeting.

| Mode | Shape | Use when | Duration |
|---|---|---|---|
| **Collaboration** | Two teams work closely on a shared problem | Discovery, a new integration, high uncertainty | Temporary, weeks |
| **X-as-a-Service** | One team consumes another's service through a clean interface | A stable capability exists (CI, cluster, database) | Ongoing |
| **Facilitating** | One team helps another learn a practice | A capability gap is blocking a stream | Temporary |

The failure pattern is **permanent collaboration**: two teams that must talk every day to ship anything. That is a hand-off wearing a friendly hat. Either the interface should become a service, or the teams should merge.

## Ownership: "you build it, you run it" done properly

The phrase is often quoted as a threat. The original point (Werner Vogels, 2006) is about **feedback**: the team that builds the service should feel its operational behaviour, so that reliability becomes a design input rather than an afterthought.

Done properly, it comes with four things:

- **Control** — the team can deploy, roll back, change config, and scale without asking permission.
- **Visibility** — the team has dashboards, logs, traces, and alerts for its own service.
- **Authority** — the on-call engineer can act during an incident without a change board.
- **Support** — an escalation path, a runbook, and a blameless review when things go wrong.

Responsibility without control is not ownership; it is unpaid on-call.

### On-call that people can sustain

- Rotations are **weekly or shorter**, with a documented handover.
- Pages are **actionable**. An alert nobody can act on is noise that trains people to ignore alerts.
- The **person who wrote the change** is reachable during the window after deploy.
- **Compensation and recovery time** are explicit. A team that is paged every night will quietly stop deploying.
- **Error budgets** (SRE practice) make the trade-off explicit: if the service is within budget, ship; if it is not, fix reliability first.

## Platform engineering is a product discipline

A platform team is not a ticket queue with a new name. It is a product team whose users are developers, and whose product is a **golden path**: the supported, paved road from `git push` to production.

A good internal platform has:

- **Self-service** — a new service gets a repo, pipeline, environments, dashboards, and alerts from a template, without a meeting.
- **A thin surface** — a small number of supported paths, well documented, rather than every tool the industry has produced.
- **Escape hatches** — teams can leave the path when they have a real reason, without a six-month exception process.
- **Adoption as the metric** — if teams route around the platform, the platform has a product problem, not a compliance problem.
- **A roadmap** — driven by developer friction, measured in lead time and toil, not by technology fashion.

The anti-pattern is a platform built for the platform team's convenience: mandatory abstractions, no documentation, and a support queue. That is a silo with better branding.

## Roles, named honestly

Job titles vary, but the underlying responsibilities are stable.

| Role | Owns | Not responsible for |
|---|---|---|
| **Software engineer** | The service, its tests, its pipeline, its on-call | The cluster, the network, the CI runner fleet |
| **Platform engineer** | The paved road: clusters, CI, templates, deployment tooling | Every team's application code |
| **SRE** | Reliability as an engineering problem: SLOs, error budgets, capacity, incident practice | Being the only people allowed to touch production |
| **Release engineer** | The release process, versioning, promotion, rollback drills | Manual deploys as a service |
| **Security engineer** | Threat models, scanning, secrets, supply chain | Signing off every pull request |
| **Engineering manager** | Team health, priorities, growth, sustainable on-call | Being the human deploy button |

A "DevOps engineer" job description that lists 30 tools and reports to a separate operations department is usually a sign that the organisation has renamed the silo. The title is not the problem; the reporting line and the queue are.

## Choosing a shape

| Context | Reasonable starting point |
|---|---|
| 1–3 teams, one product | Stream-aligned teams with a shared on-call rotation; no dedicated platform team yet |
| 5–15 teams, repeated stack | One platform team for CI, clusters, and templates; stream-aligned teams own their services |
| Regulated environment | Stream-aligned teams plus an enabling security function; automated evidence instead of manual gates |
| One genuinely complex component | A complicated-subsystem team for that component, with a clean interface to the streams |
| Strong central ops team today | Convert it into a platform team with self-service and a published roadmap — do not leave it as a queue |

There is no universal org chart. The test is whether a change can travel from idea to production **without crossing a team boundary that does not own the outcome**.

## Anti-patterns to recognise

- **The DevOps team.** A new team between dev and ops, receiving tickets. Same queue, new name.
- **The tool owner.** One person owns CI for the whole company and is on holiday when it breaks.
- **Mandatory platform, no support.** Adoption by decree, with no documentation and no roadmap.
- **Shared on-call, no authority.** Everyone is paged; nobody can roll back.
- **Hero culture.** The same two engineers fix every incident. The system is fragile and the recognition reinforces it.
- **Permanent collaboration.** Two teams that cannot ship independently but are kept separate for political reasons.

## Lab: draw your own map

1. List every team that touches `checkout-api` from commit to production.
2. For each, write what it owns and what it hands to the next team.
3. Mark each hand-off as **collaboration**, **X-as-a-Service**, or **facilitating** — and note how long it has existed.
4. Circle the hand-offs that are permanent collaborations. Those are your next merge-or-automate candidates.
5. Ask each team to name its consumer. If it cannot, ask what would happen if the team disappeared.

## Checklist

- [ ] Every service has one team that owns code, pipeline, and on-call.
- [ ] Platform capabilities are self-service, documented, and optional.
- [ ] Interaction modes are explicit and temporary where they should be.
- [ ] On-call includes authority, runbooks, and a sustainable rotation.
- [ ] No team exists solely to approve other teams' work.
- [ ] The org chart was chosen to match the desired architecture, not inherited by accident.

---

You have now covered the vocabulary the rest of the track assumes. Continue with **Containers**, where `checkout-api` gets its first reproducible image.
