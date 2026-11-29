---
sidebar_position: 2
slug: delivery-lifecycle
title: The Delivery Lifecycle
description: What happens between a commit and production — artifacts, environments, promotion, deploy versus release, and how rollback actually works.
---

# The Delivery Lifecycle

The loop on the previous page is a map of the whole discipline. This page zooms into the middle of it: the path a single change takes from `git push` to serving traffic, and the decisions that determine whether that path is fast, safe, and reversible.

![Animated pipeline: a commit enters CI, which produces one immutable image digest; the same digest is promoted to staging and then to production as a canary; rollback redeploys the previous digest](/img/devops/delivery-pipeline.svg)

## The stages, and the question each one answers

Every stage in a pipeline exists to answer a question the next stage is allowed to trust. If a stage cannot state its question, it is either redundant or theatre.

| Stage | Question it answers | Evidence it produces |
|---|---|---|
| **Commit** | Is this change small and reviewable? | A diff, a review, a linked issue |
| **Continuous integration** | Does it compile, and do the unit and integration tests pass? | Build logs, test reports, coverage |
| **Build** | Can we produce the deployable artifact reproducibly? | An image or binary with a digest |
| **Security scan** | Does the artifact contain known-vulnerable dependencies? | SBOM, scan report, signature |
| **Staging** | Does it work against realistic data and dependencies? | Smoke and end-to-end results |
| **Production** | Is it healthy under real traffic? | SLO dashboards, canary analysis |
| **Operate** | What is it doing right now, and why? | Metrics, logs, traces, alerts |

A pipeline that stops at "tests passed" and then deploys from a developer's laptop has answered the first question and skipped the rest.

## Small batches: the precondition for everything else

None of the machinery below helps if the change is enormous. **Trunk-based development** — short-lived branches merged to `main` at least daily — is the practice that keeps batches small.

The rules that matter:

- Branches live hours or a day, not weeks. A long-lived branch is a merge conflict with a countdown timer.
- Incomplete work is hidden behind **feature flags**, not long-lived branches.
- `main` is always releasable. If it is not, the pipeline should say so within minutes.
- Review is fast because the diff is small. A 40-line change gets a real review; a 4,000-line change gets a rubber stamp.

Small batches also make the failure modes cheap: a bad deploy affects one small change, so the cause is obvious and the revert is trivial.

## Artifacts: build once, promote the same bytes

The central rule of a modern pipeline is **build once, deploy everywhere**. The artifact that passed CI is the artifact that runs in production — same digest, same layers, same binary.

Why this matters:

- **Tags lie; digests do not.** `checkout-api:latest` can point at different bytes tomorrow. `checkout-api@sha256:…` cannot. Pin by digest in deployment manifests.
- **Rebuilding per environment reintroduces risk.** A rebuild can pick up a different base image, a newer dependency, or a different compiler. "It worked on staging" then means nothing, because staging ran different bytes.
- **Immutability enables rollback.** If production runs digest A and you deploy digest B, rollback is "run A again" — no rebuild, no archaeology.
- **Provenance is auditable.** A signed artifact with an SBOM answers "what is running, and what is inside it?" without asking a person.

A minimal GitHub Actions shape that respects the rule:

```yaml
jobs:
  build:
    runs-on: ubuntu-latest
    outputs:
      digest: ${{ steps.push.outputs.digest }}
    steps:
      - uses: actions/checkout@v4
      - uses: docker/build-push-action@v6
        id: push
        with:
          push: true
          tags: ghcr.io/acme/checkout-api:${{ github.sha }}
      - run: cosign sign ghcr.io/acme/checkout-api@${{ steps.push.outputs.digest }}

  deploy-staging:
    needs: build
    steps:
      - run: ./deploy.sh staging ghcr.io/acme/checkout-api@${{ needs.build.outputs.digest }}

  deploy-production:
    needs: [build, deploy-staging]
    environment: production   # requires manual approval in repo settings
    steps:
      - run: ./deploy.sh production ghcr.io/acme/checkout-api@${{ needs.build.outputs.digest }}
```

The `needs` graph is the pipeline. The digest is the contract between jobs. The `environment` is where a human gate belongs — if you need one.

## Environments and parity

Environments are not decoration; each one buys a different kind of confidence.

| Environment | Purpose | What must match production |
|---|---|---|
| **Local** | Fast inner loop | Runtime version, container image base |
| **Preview / ephemeral** | Per-pull-request review | Same image, seeded data, isolated namespace |
| **Staging** | Integration and acceptance | Same manifests, prod-like data shape, same ingress path |
| **Production** | Real users | — |

Two rules keep environments honest:

1. **Configuration comes from the environment, never from the build.** Database URLs, feature flags, and credentials are injected at deploy time. If staging and production differ in code, staging is not a test of production.
2. **Secrets are not in Git, and not in the image.** Use a secret manager or the platform's native secret store, mounted at runtime.

Perfect parity is impossible — production has real traffic and real data. The goal is **parity of mechanism**: the same deployment path, the same manifests, the same health checks, differing only in scale and configuration.

## Deploy is not release

This distinction unlocks most of progressive delivery.

- **Deploy** puts the new code into production, running but possibly invisible.
- **Release** decides who sees it.

Separating them means you can ship code on Tuesday and turn it on for 1% of users on Thursday, or turn it off in one second without a redeploy.

| Technique | How it works | Best for |
|---|---|---|
| **Feature flag** | Code is deployed dark; a flag routes behaviour per user or cohort | Decoupling deploy from launch; kill switches |
| **Canary** | Send 1–10% of traffic to the new version, compare SLOs, then ramp | Catching failures that tests cannot |
| **Blue/green** | Run two full environments; switch the router | Instant rollback; stateful services need care |
| **Shadow** | Mirror real traffic to the new version without serving its responses | Validating risky changes against real input |

The canary is the workhorse because it answers the only question that matters at that point: *does this change behave worse under real traffic than the version it replaces?* Automate the comparison — error rate, latency percentiles, saturation — and promote or abort on the result.

## Rollback and roll-forward

There are two ways out of a bad deploy, and mature teams can do both.

**Rollback** returns to the previous known-good state. It is the right move when the change is wrong or the cause is unknown, and it should be a routine operation:

- Redeploy the previous digest (seconds to minutes).
- Flip traffic back to the blue environment.
- Disable the feature flag.

**Roll-forward** ships a fix on top. It is faster than rollback only when the fix is already understood and small.

The hard part is usually **data**, not code. A migration that dropped a column cannot be undone by redeploying old code. The standard technique is **expand/contract**:

1. **Expand** — add the new column or table; write to both old and new; deploy code that reads the old shape.
2. **Migrate** — backfill data in the background.
3. **Switch** — deploy code that reads the new shape.
4. **Contract** — remove the old column in a later, separate change.

Each step is independently deployable and reversible. A migration that must run atomically with a deploy is a migration that cannot be rolled back.

## Where the time actually goes

When a team measures its own lifecycle, the result is usually humbling: coding is a small fraction of lead time.

Typical distribution for a change that takes two weeks end to end:

- Writing the code: hours.
- Waiting for review: a day or two.
- Waiting in a merge or release queue: days.
- CI runtime: minutes.
- Waiting for a change window: days.
- Deploy: minutes.

The leverage is in the **queues**, not the keystrokes. That is why WIP limits, smaller pull requests, and on-demand deploys move the number far more than faster tests — though faster tests help too.

## Lab: trace one change

Pick a real change that reached production in the last month. Write down five timestamps:

1. First commit.
2. Pull request opened.
3. Merged to `main`.
4. Deployed to production.
5. First confirmed healthy (or first incident).

The gaps tell you which stage to fix first. If (3)→(4) is days, you have a release process problem. If (2)→(3) is days, you have a review or batch-size problem. If (4)→(5) is unknown, you have an observability problem.

:::tip Definition of done for this module
You can point at a pipeline and say, for any stage, **what question it answers**, **what evidence it stores**, and **how the artifact is identified**. If any answer is "a person checks it", that is your next automation.
:::

Next: [measure the lifecycle with DORA metrics](/docs/devops/foundations/dora-metrics).
