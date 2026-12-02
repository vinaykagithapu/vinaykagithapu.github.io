---
sidebar_position: 1
slug: why-platform-engineering
title: Why Platform Engineering
description: Why ticket-driven operations and unbounded cognitive load stall delivery, and how a platform team turns shared capabilities into a self-service product with a thin interface.
---

# Why Platform Engineering

Module 8 ended with a service that can survive failure. This module is about the team that makes the *path* to that service repeatable for everyone else.

Most organisations do not have a tooling problem. They have a **hand-off problem** wearing a tooling costume. Kubernetes, Terraform, and Argo CD are all installed; a developer still waits four days for a namespace, copies a Dockerfile from a colleague's repository, and learns the deployment rules from a message in a private channel.

**Platform engineering** is the discipline of turning those shared capabilities into a product: a small, supported interface that product teams use on their own, with the guardrails already in place.

## The ticket tax

Every request that leaves a team for another team adds a queue, a context switch, and a place for the request to be misunderstood. The tax is invisible in a single ticket and enormous across a year.

| Request | Typical path today | What it should be |
|---|---|---|
| New service repository | Ticket to platform, copy a template | Self-service scaffold, minutes |
| Namespace and quota | Ticket, manual YAML, approval | Generated from the service manifest |
| Staging deployment | Pipeline owned by another team | Same pipeline as production |
| Database and credentials | Ticket to DBA and security | Declared resource, secrets synced |
| Dashboard and alerts | Asked for after launch | Included in the template |
| Production access | Ticket, shared break-glass account | Scoped role, time-bound elevation |
| Cost report | Spreadsheet, monthly | Labels and showback by default |

Add the queues together. A team that ships weekly spends a surprising fraction of its time waiting for permission to ship.

## Cognitive load is the real constraint

Product teams carry **intrinsic** load — the domain problem they are paid to solve. Everything else is **extraneous**: which ingress class to use, how the cluster's OIDC trust is configured, why the readiness probe needs a different path, which of the four logging libraries is current.

A platform exists to absorb extraneous load, not to add another system to learn. The test is simple:

> Can a new engineer deploy a small change to production on their first day, using documentation, without asking a platform engineer?

If the answer is no, the platform is not finished. It may still be useful — but it is not yet self-service.

## From gatekeeper to product

The same capabilities can be delivered two ways:

| Gatekeeper | Product |
|---|---|
| Work arrives as tickets | Work arrives as pull requests and API calls |
| Approves or rejects | Provides defaults and guardrails |
| Success is "nothing broke" | Success is adoption and reduced lead time |
| Users are a distribution list | Users are named, interviewed, and segmented |
| Roadmap is a list of tools | Roadmap is a list of friction points |
| Exceptions are negotiated privately | Exceptions are documented and expire |
| Platform team owns everything | Platform team owns the road; teams own their services |

The product framing is not branding. It changes what you build: a portal with a catalogue of half-maintained links is a project; a template that creates a working service with CI, alerts, and a runbook is a product.

![Layered platform: product teams use one interface over golden-path templates, which call shared capabilities such as CI, GitOps, Kubernetes, and observability, all on cloud infrastructure](/img/devops/platform-layers.svg)

The interface stays deliberately small. Product teams should not need to understand every layer below it — that is the entire point of the abstraction. When they do need to go deeper, the layers must still be inspectable: no hidden magic that only the platform team can debug.

## What the platform owns

A useful boundary is **the road, not the cargo**:

| Platform owns | Product team owns |
|---|---|
| Cluster, ingress, DNS, certificates | Service code and its dependencies |
| CI runners, build conventions, signing | Test coverage and build speed |
| GitOps controllers and promotion mechanics | When to promote, and what changed |
| Base dashboards, alert routing, log pipeline | SLIs, SLOs, and alert thresholds for its service |
| Secrets delivery and identity federation | Which secrets the service needs |
| Policy, quotas, and cost visibility | Staying inside the quota and the budget |
| Templates, docs, and the catalogue | The catalogue entry staying accurate |

The split is not a wall. The platform team is on call for the road; the product team is on call for the service. When the road is broken, the platform team fixes it without asking the product team to file a ticket.

## Platform, DevOps, and SRE

These labels overlap, and job titles vary. The distinctions that matter:

| Discipline | Primary question | Typical output |
|---|---|---|
| **DevOps** | How do we shorten the path from commit to production? | Practices, pipelines, shared ownership |
| **SRE** | How do we keep this reliable at scale? | SLOs, error budgets, incident response |
| **Platform engineering** | How do we make the safe path the easy path for every team? | Self-service products, templates, guardrails |

Platform engineering is not "DevOps with a portal". It applies product management and software engineering to the internal developer experience. SRE is often the platform's first customer — and its harshest reviewer.

## Team shape

The Team Topologies vocabulary is useful because it names the failure modes:

- A **platform team** provides internal services as **X-as-a-Service**. It has a roadmap, users, and an on-call rotation for the platform itself.
- An **enabling team** temporarily embeds with product teams to teach a practice, then leaves. It does not become a permanent approval step.
- A **stream-aligned team** owns a service end to end, including its production behaviour.

Start with a **thinnest viable platform**: the smallest set of capabilities that removes the most common friction. For `checkout-api`, that is usually a service template, a namespace-and-quota generator, a CI workflow, and an Argo CD application — not a custom developer portal with a plugin marketplace.

## What it is not

| Anti-pattern | Why it fails |
|---|---|
| Renaming the ops team "platform" | Same ticket queue, new title |
| A portal with no automation behind it | Catalogue of links, not self-service |
| Mandating the platform before it is good | Adoption by decree, resentment by default |
| Building for the loudest team only | The path fits one service and nobody else |
| Hiding every layer | Teams cannot debug, so they route around you |
| Measuring output (features shipped) | No evidence that friction fell |
| Permanent exceptions | The platform fragments into snowflakes |

## The first artifact: a catalogue entry

Before automation, make ownership and dependencies visible. A Backstage-style `catalog-info.yaml` in the service repository is enough to start:

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: checkout-api
  description: Handles checkout and order creation
  annotations:
    github.com/project-slug: acme/checkout-api
    backstage.io/techdocs-ref: dir:.
  tags: [go, tier-1]
  links:
    - title: Runbook
      url: https://runbooks.acme.internal/checkout-api
spec:
  type: service
  lifecycle: production
  owner: group:default/payments
  system: checkout
  dependsOn:
    - resource:default/checkout-db
```

The value is not the YAML. It is that **owner**, **lifecycle**, and **dependencies** become queryable. You can now answer "who owns this?", "what breaks if the database moves?", and "which services are still on the old template?" without a meeting.

## Lab: find the queue you should delete

1. List every request a product team made to the platform or operations in the last month.
2. For each, record the wall-clock time from request to done. Include waiting, not just work.
3. Mark which requests were approvals and which were configuration.
4. Pick the most frequent configuration request. Write the smallest self-service version: a template field, a generated manifest, or a documented default.
5. Measure the current time-to-first-deploy for a brand-new service. That number is your baseline.
6. Interview three developers who are not on the platform team. Ask where the path hurts, not what features they want.

## Checklist

- [ ] The platform has named users and a written owner.
- [ ] The most common requests are identified with measured lead times.
- [ ] At least one request is self-service, with no ticket in the path.
- [ ] The platform absorbs extraneous load instead of adding a new system to learn.
- [ ] The road and the cargo have distinct owners.
- [ ] Services have a catalogue entry with owner, lifecycle, and dependencies.
- [ ] Exceptions are documented, owned, and have a review date.
- [ ] Success is measured by adoption and lead time, not features shipped.

Next: [make the first hour of a new service boring](/docs/devops/platform-engineering/golden-paths).
