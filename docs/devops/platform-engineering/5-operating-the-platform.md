---
sidebar_position: 5
slug: operating-the-platform
title: Operating the Platform
description: Platform SLOs, adoption metrics, support models, upgrade cadence, deprecation, and the product loop that keeps a platform useful after launch.
---

# Operating the Platform

Most platforms do not fail at launch. They fail eighteen months later, when the template is two Kubernetes versions behind, the portal lists services that no longer exist, and the platform team has become a help desk with a roadmap nobody has read.

A platform is a product with users, a support burden, and a lifecycle. It needs the same operating discipline as the services it hosts — including SLOs, on-call, versioning, and a way to retire what no longer works.

## The product loop

The loop is deliberately unglamorous: measure the friction, fix the smallest thing, tell people, repeat.

![Platform product loop: telemetry, support load, interviews, and incidents feed measurement; the team prioritises and ships a small change, documents it, and measures adoption and lead time again](/img/devops/platform-loop.svg)

Two rules keep the loop honest:

1. **Every quarter, name what you removed.** A feature, a template version, a dashboard, a manual step. A platform that only accumulates becomes a museum with an on-call rotation.
2. **Talk to users who are not asking for anything.** The teams that quietly route around the platform are the most valuable interview subjects.

## What to measure

Platform metrics fall into four groups: adoption, speed, reliability, and cost. Pick a small set and keep it stable long enough to see a trend.

| Metric | Definition | Source | Pitfall |
|---|---|---|---|
| **Template adoption** | New services created from the golden path | Scaffolder events | Counting abandoned repositories |
| **Version currency** | Services on the current template major | Catalogue annotation | Forcing upgrades that break teams |
| **Time to first deploy** | Repo creation to first production deploy | CI and deploy events | Excluding setup time |
| **Lead time for change** | Commit to production, median and p95 | Pipeline events | Averaging away the tail |
| **Change failure rate** | Deploys requiring rollback or hotfix | Incidents and deploys | Blaming teams for platform gaps |
| **Ticket deflection** | Platform requests per 100 developers | Ticketing system | Tickets fall because people gave up |
| **Support load** | Hours per week on repeatable requests | Team time log | Not categorising the requests |
| **Platform availability** | Argo CD, admission, CI, registry uptime | Synthetic checks | Measuring the cluster, not the path |
| **Cost per service** | Allocated spend by labels | Cost tooling | Unlabelled workloads disappearing |
| **Developer satisfaction** | Quarterly, specific questions | Survey | NPS with no follow-up |

Two of these deserve special attention.

**Time to first deploy** is the platform's headline number. It captures the entire path — repository, CI, environment, delivery, observability — in one measurement a product team can feel. Track the median and the p95; the tail is where the tickets live.

**Ticket deflection** is easy to game. If requests drop because developers gave up, the platform looks better while the organisation gets worse. Pair it with adoption and satisfaction, and read the free-text comments.

## Platform SLOs

The platform is a service. Give it objectives, error budgets, and alerts like one.

| SLO | Target | Why it matters |
|---|---|---|
| **Delivery control plane** | 99.9% of Argo CD API requests succeed | No sync means no deploy |
| **Sync latency** | p95 under 3 minutes from commit to cluster | Slow delivery hides in "it deployed" |
| **Admission latency** | p99 under 200 ms | The webhook is in the pod-creation path |
| **CI queue time** | p95 under 2 minutes | A queue is a silent lead-time tax |
| **Scaffold success** | 99% of template runs produce a deployable repo | The front door must work |
| **Secret refresh** | 99.9% of refreshes succeed within the interval | Rotation that fails is an outage later |

```promql
# Applications currently out of sync, by Argo CD project.
sum by (project) (argocd_app_info{sync_status="OutOfSync"})

# p95 reconcile latency across the delivery control plane.
histogram_quantile(
  0.95,
  sum by (le) (rate(argocd_app_reconcile_bucket[10m]))
)
```

Alert on the symptom the user experiences — a deploy that does not sync, a scaffold that fails — not on the CPU of the controller. The platform's users do not care why the road is closed; they care that it is closed.

## Support without becoming a help desk

Self-service does not mean no support. It means support is tiered so the same question does not consume a senior engineer twice.

| Tier | Channel | Target | Owned by |
|---|---|---|---|
| **0** | Docs, error messages, catalogue | Immediate | Platform, as a product |
| **1** | Office hours, shared channel | Same day | Rotating platform engineer |
| **2** | Ticket for a defect or request | Within the sprint | Platform team |
| **3** | Incident, platform down | Per SLO | Platform on-call |

The leverage is in tier 0. Every repeated question is a documentation bug or a missing default. When the same question arrives three times, fix the path rather than answering it a fourth time.

Office hours are not a status meeting. They are a lab: bring a broken scaffold, a confusing error, or a service that will not sync, and leave with either a fix or a filed issue. Record the themes, not the names.

## Versioning and deprecation

Platforms accumulate versions because the underlying systems do. Make the support window explicit:

| Component | Cadence | Support policy |
|---|---|---|
| **Service template** | Minor as needed, major quarterly | Current and previous major for 6 months |
| **Kubernetes / EKS** | A minor roughly every 4 months | Stay within the supported window; never skip |
| **Argo CD** | Minor quarterly | Test in staging, read upgrade notes |
| **Terraform providers** | Continuous via Renovate | Pin, test, merge in batches |
| **Base images** | Weekly rebuild | Rebuild on CVE, not on a calendar only |
| **Policy engine** | With the cluster | Audit mode before enforce |

Deprecation is a product launch in reverse. Announce it early, give a migration path, and make the remaining users visible:

1. **Announce** at least 90 days ahead, with the reason and the deadline.
2. **Provide a migration** — a codemod, a new template, a diff, or a working example.
3. **Publish the list** of services still on the old version, by owner.
4. **Offer a clinic** for teams that get stuck.
5. **Remove** on the date, with an exception process for genuine blockers.

A deprecation without a migration path is a demand. A deprecation with one is a product improvement.

## Upgrade cadence

The platform's own dependencies are a reliability surface. Treat upgrades as routine work with a budget, not as a quarterly emergency:

- **Kubernetes**: upgrade one minor at a time, in non-production first. Run the preview environments and the resilience tests from module 8 against the new version.
- **Argo CD**: read the upgrade notes for removed fields and behaviour changes. Keep the ApplicationSet and sync policies in Git so a rollback is a revert.
- **Terraform**: pin provider versions, upgrade in a branch, and run `terraform plan` against every environment before merge.
- **CI runners**: rebuild images monthly, and pin actions by commit SHA rather than a mutable tag.

Reserve capacity for this work. A platform team with no upgrade budget is a team that will eventually run an unsupported cluster through an incident.

## Maturity, honestly

Platform maturity is not a ladder you climb for its own sake. It is a way to name what is missing.

| Level | Description | Evidence |
|---|---|---|
| **1. Ad hoc** | Tickets, snowflakes, tribal knowledge | Lead time measured in weeks |
| **2. Automated** | CI/CD and IaC exist, teams assemble them | Pipelines work; onboarding is still manual |
| **3. Self-service** | Templates, environments, and guardrails | A new service ships without a ticket |
| **4. Measured** | SLOs, adoption, cost, and feedback | The roadmap is argued with data |
| **5. Evolving** | Platform changes with its users; retires old paths | Deprecations ship, and adoption follows |

Most organisations are a mix: level 4 delivery, level 2 secrets, level 3 environments. Name the level per capability, not for the platform as a whole, and invest where the friction is highest.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| Launch and disappear | Template rots; teams drift | Product loop with a named owner |
| Measure features shipped | No evidence of reduced friction | Adoption, lead time, support load |
| Platform team as help desk | No capacity to improve the path | Tiered support, docs as product |
| Permanent beta | Teams cannot depend on it | Version, support window, deprecation |
| Mandatory adoption | Resentment and workarounds | Make the path faster; measure pull |
| No upgrade budget | Unsupported cluster, forced migration | Routine upgrade capacity |
| Ignoring non-users | Blind to the real friction | Interview teams that route around you |
| Chargeback before showback | Political fight, not cost awareness | Show cost first, then decide |

## Lab: run one product cycle

1. Baseline three numbers: time to first deploy, template adoption, and platform tickets per 100 developers.
2. Interview three developers. Ask them to walk through their last deploy and narrate where they waited.
3. Pick the smallest change that removes the most waiting. Write it as a one-line hypothesis: "If we do X, metric Y moves from A to B."
4. Ship it behind the template or a default, with a short announcement.
5. Re-measure after four weeks. If the metric did not move, say so and try the next friction.
6. Pick one thing to remove: an old template version, a stale dashboard, a manual approval.
7. Write the deprecation notice and the migration path before you need them.

## Checklist

- [ ] The platform has a named owner and a visible roadmap.
- [ ] Adoption, time to first deploy, and support load are measured.
- [ ] Platform SLOs exist for delivery, admission, and CI.
- [ ] Support is tiered, and repeated questions become documentation fixes.
- [ ] Templates and dependencies have a version and a support window.
- [ ] Deprecations include a migration path and a published user list.
- [ ] Upgrade work has reserved capacity, not just good intentions.
- [ ] Teams that avoid the platform are interviewed, not ignored.
- [ ] Every quarter, something is removed.

## The track in one page

You have now followed `checkout-api` from a commit to a platform that hosts it:

1. **Foundations** — the delivery loop and DORA metrics.
2. **Containers** — one reproducible artifact.
3. **CI/CD** — build once, test honestly, promote the same digest.
4. **Infrastructure as Code** — environments that can be recreated.
5. **Kubernetes** — a runtime with declared health and scaling.
6. **GitOps and progressive delivery** — Git as the source of truth, canaries as the safety net.
7. **Observability** — signals, SLOs, and alerts that mean something.
8. **Reliability** — failure domains, incidents, and learning from them.
9. **Platform engineering** — the road that makes all of it repeatable.

The tools will change. The questions do not: *what failure does this prevent, how would I measure it, and who owns it when it breaks?*

---

**Related:** [MLOps](/docs/mlops/mlops-fundamentals/getting-started) applies the same delivery discipline to models and data; [Securing the Pipeline](/docs/security/pipeline-security) goes deeper on the trust boundary behind that supply chain; [AI Tools](/docs/ai-tools) covers the agents now writing code inside this path.
