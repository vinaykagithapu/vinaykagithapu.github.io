---
sidebar_position: 2
slug: golden-paths
title: Golden Paths and Templates
description: What a golden path includes, how a service template works, how to keep generated repositories current, and how to run an escape hatch without fragmenting the platform.
---

# Golden Paths and Templates

Ask five teams how they created their last service and you will get five origin stories: one copied a repository from 2021, one hand-wrote a Dockerfile, one deploys with Helm, one with Kustomize, and one has a `deploy.sh` that only its author understands. All five are in production.

The **golden path** is the supported route from an idea to a running service. It is not the only route. It is the one that already contains the decisions you would otherwise make again, badly, under deadline.

## The blank-page problem

A new service should not begin with a blank repository and a list of links. It should begin with a working system:

| Without a golden path | With a golden path |
|---|---|
| Dockerfile copied from another team | Multi-stage, non-root, pinned base |
| Probes added after the first outage | Readiness and liveness from day one |
| No resource requests | Requests, limits, and a PDB |
| Logs in a custom format | Structured logs with trace IDs |
| Dashboard built during the incident | Dashboard and alerts generated |
| Deployment rules learned by asking | Same Argo CD flow as every service |
| Security review at the end | Secure defaults and scanning in CI |
| Runbook written after the postmortem | Runbook stub with the first three checks |

The path encodes decisions once, in a place where they can be reviewed, tested, and improved. Teams inherit the decisions and spend their attention on the domain.

![Seven-step golden path from scaffold to operate, with the defaults a template provides and a documented escape hatch for teams that need to leave the path](/img/devops/golden-path.svg)

## What belongs in a template

A service template is a repository skeleton plus the automation that makes it real. The minimum useful set:

| Artifact | Purpose | Default |
|---|---|---|
| `catalog-info.yaml` | Ownership, lifecycle, dependencies | Owner required at scaffold time |
| `CODEOWNERS` | Review routing | Team from the scaffold form |
| `Dockerfile` | Reproducible image | Multi-stage, non-root, digest-pinned base |
| CI workflow | Build once, test, scan, sign | One immutable digest per commit |
| Kubernetes base | Deployment, Service, PDB, NetworkPolicy | Probes, requests, limits, seccomp |
| Environment overlays | Dev, staging, production differences | Only replicas, resources, hostnames |
| Argo CD Application | Delivery | Same sync policy as every service |
| Dashboard | First-order health | Request rate, errors, latency, saturation |
| Alert rules | Symptom-based paging | SLO burn, not CPU thresholds |
| Runbook | First response | Confirm, diagnose, act, rollback |
| Docs | Onboarding | README, architecture, local development |
| Security defaults | Least privilege | Dedicated ServiceAccount, no cluster-admin |

If an item cannot be generated yet, put a failing check or a stub in the template. An empty `runbook.md` with headings is a better default than no file, because the review can ask what is missing.

## A repository that teaches

The generated repository should be readable as a description of how the service runs:

```text
checkout-api/
├── catalog-info.yaml
├── CODEOWNERS
├── Dockerfile
├── Makefile
├── .github/workflows/ci.yaml
├── cmd/api/main.go
├── deploy/
│   ├── base/
│   │   ├── deployment.yaml
│   │   ├── service.yaml
│   │   ├── pdb.yaml
│   │   └── networkpolicy.yaml
│   └── overlays/
│       ├── dev/kustomization.yaml
│       ├── staging/kustomization.yaml
│       └── production/kustomization.yaml
├── dashboards/checkout-api.json
├── alerts/checkout-api.yaml
└── docs/
    ├── README.md
    ├── runbook.md
    └── adr/0001-initial-decisions.md
```

Two properties matter more than the exact layout:

1. **One obvious place** for each concern. A new engineer should find the deployment settings without searching.
2. **No hidden platform magic.** The manifests in the repository are the manifests that run. If the platform mutates them, the mutation is visible in the cluster and documented.

## The scaffolder

Backstage is the most common front door, but the pattern works with a CLI, a GitHub template repository, or an internal API. A minimal software template:

```yaml
apiVersion: scaffolder.backstage.io/v1beta3
kind: Template
metadata:
  name: golden-path-service
  title: Golden path service
  description: A production-ready service with CI, GitOps delivery, and observability.
spec:
  owner: group:default/platform
  type: service
  parameters:
    - title: Service details
      required: [name, owner, description]
      properties:
        name:
          type: string
          pattern: '^[a-z][a-z0-9-]{2,30}$'
        owner:
          type: string
          ui:field: OwnerPicker
        description:
          type: string
  steps:
    - id: fetch
      name: Fetch the skeleton
      action: fetch:template
      input:
        url: ./skeleton
        values:
          name: ${{ parameters.name }}
          owner: ${{ parameters.owner }}
          description: ${{ parameters.description }}
    - id: publish
      name: Create the repository
      action: publish:github
      input:
        repoUrl: github.com?owner=acme&repo=${{ parameters.name }}
        defaultBranch: main
    - id: register
      name: Register in the catalog
      action: catalog:register
      input:
        repoContentsUrl: ${{ steps.publish.output.repoContentsUrl }}
        catalogInfoPath: /catalog-info.yaml
```

The form is deliberately small. Every field is a decision the platform must support forever; a field that only one team needs belongs in an overlay, not in the front door.

## Keeping generated repositories current

A template is a snapshot. Six months later, the base image has a CVE and the CI workflow uses a deprecated action. If every repository was generated once, you now have a hundred snowflakes with a shared ancestry.

Choose an update strategy deliberately:

| Strategy | How it works | Best for |
|---|---|---|
| **Renovate / Dependabot** | Automated PRs for images and actions | Dependency-level drift |
| **Template sync bot** | Opens a PR with the diff between the template and the repo | Structural changes, many repos |
| **Copier / Cruft** | Re-renders a project from an updated template | Python and similar ecosystems |
| **Versioned templates** | New services use v5; old ones migrate on a schedule | Large breaking changes |
| **Generated files only** | Regenerate CI and manifests, leave code alone | Strong separation of concerns |

Whatever you choose, record the template version in the repository:

```yaml
metadata:
  annotations:
    platform.acme.io/template-version: "4.2.0"
```

Then a catalogue query answers "which services are on an old template?" without guessing. Migrations become a list, not an archaeology project.

## Golden path, not mandate

The path wins by being better, not by being compulsory. Two mechanisms keep it honest:

**Adoption metrics.** Percentage of new services created from the template, percentage on the current major version, and median time to first production deploy for templated versus non-templated services. If the path is slower, teams are right to avoid it.

**An escape hatch.** A team may leave the path when it has a real reason. The exception is a file in the repository, reviewed like code:

```yaml
# docs/exceptions/checkout-api.yaml
service: checkout-api
reason: "Needs a GPU node pool and a custom scheduler; template does not support it yet."
owner: group:default/ml
compensatingControls:
  - "PodSecurity restricted"
  - "Image signed and verified"
  - "Runbook and alerts still follow the standard"
reviewBy: "2026-09-30"
```

The platform team reviews exceptions monthly. A repeated exception is a roadmap item, not a discipline problem. If three teams need the same escape, the path is missing a turn.

## Scorecards

A scorecard turns the template's defaults into a visible, per-service checklist:

| Check | Source | Weight |
|---|---|---|
| Owned in the catalogue | `catalog-info.yaml` | Required |
| On a supported template version | Annotation | Required |
| Image pinned by digest | Admission policy | Required |
| Resource requests and limits | Deployment spec | Required |
| SLO defined and alerting | Prometheus rules | Recommended |
| Runbook reviewed in the last 6 months | Git history | Recommended |
| Restore tested in the last quarter | Backup job record | Recommended |

Publish the score, not just the failures. Teams respond better to a trend they can improve than to a compliance email.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| Template is a zip file in a wiki | Nobody uses it; it rots | Versioned repository plus scaffolder |
| Every option exposed in the form | Unmaintainable matrix | Small form, overlays for variation |
| Generated repo cannot be updated | Hundred-way drift | Sync bot or versioned migration |
| Golden path requires an approval | It is a gate, not a path | Automate the check, keep the review |
| Exceptions negotiated in chat | Invisible fragmentation | Exception file with owner and expiry |
| Template team never uses it | Defaults that fail in practice | Platform team ships a service on it |
| "Best practice" with no runbook | Teams disable it under pressure | Include the operational story |

## Lab: scaffold a second service

1. Copy the `checkout-api` repository structure into a template repository. Remove domain code; keep the operational skeleton.
2. Parameterise name, owner, description, port, and whether it needs a database.
3. Generate a second service, `orders-api`, from the template.
4. Diff the two repositories. Every difference should be a parameter or a domain decision — not an operational one.
5. Deploy `orders-api` through the same Argo CD application pattern. Confirm it gets a dashboard, alerts, and a runbook stub without extra work.
6. Break one default on purpose (remove resource requests) and confirm the admission policy rejects it.
7. Write one exception file for a plausible reason and review it with a peer.

## Checklist

- [ ] A new service can be created without a ticket or a platform engineer.
- [ ] The template includes CI, manifests, delivery, dashboard, alerts, and a runbook.
- [ ] Secure defaults are on by default, not documented as optional.
- [ ] The generated repository is the source of truth for what runs.
- [ ] A template version is recorded in every repository.
- [ ] There is a defined way to update generated repositories.
- [ ] Adoption and time-to-first-deploy are measured for templated services.
- [ ] An escape hatch exists with an owner, compensating controls, and an expiry.
- [ ] Repeated exceptions are reviewed as roadmap input.

Next: [give every branch an environment, not a ticket](/docs/devops/platform-engineering/self-service-environments).
