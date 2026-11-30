---
sidebar_position: 4
slug: promotion-and-rollback
title: Promotion and Rollback
description: Promote one immutable image digest through dev, staging, and production with pull requests, required checks, and sync windows — and make rollback a measured, rehearsed operation.
---

# Promotion and Rollback

A deployment pipeline is only as good as its promotion rules. If staging and production can run different artifacts, staging tests nothing. If production changes without a record, rollback is archaeology.

The rule for this module: **build once, promote the digest, and let every environment difference live in an overlay.**

![A digest flows through dev, staging, and prod overlays by pull request, with checks and approvals at each gate](/img/devops/promotion-flow.svg)

## The config repository

```text
deploy/
  base/checkout-api/
    rollout.yaml
    service-stable.yaml
    service-canary.yaml
    ingress.yaml
    analysis.yaml
    kustomization.yaml
  overlays/
    dev/kustomization.yaml
    staging/kustomization.yaml
    prod/kustomization.yaml
  argocd/
    apps/
      checkout-api-dev.yaml
      checkout-api-staging.yaml
      checkout-api-prod.yaml
```

The base holds the shape. The overlays hold the facts that differ:

| Setting | dev | staging | prod |
|---|---|---|---|
| Digest | latest passing build | promoted from dev | promoted from staging |
| Replicas | 1 | 3 | 6 |
| HPA | off | 3–6 | 6–24 |
| Ingress host | `dev.checkout.example` | `staging.checkout.example` | `checkout.example` |
| Rollout steps | 50% → 100% | 25% → 50% → 100% | 10% → 25% → 50% → 100% |
| Sync | automatic | automatic after merge | sync window + approval |

If a value is the same everywhere, it belongs in the base. Copying it into three overlays is how environments drift apart.

## Promotion is a digest edit

CI does not deploy. It builds, tests, signs, pushes, and opens a pull request against the config repository.

```yaml title=".github/workflows/promote.yml (excerpt)"
name: promote
on:
  workflow_run:
    workflows: [ci]
    types: [completed]

permissions:
  contents: read
  pull-requests: write

jobs:
  open-promotion-pr:
    if: github.event.workflow_run.conclusion == 'success'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          repository: vinaykagithapu/deploy
          token: ${{ secrets.DEPLOY_REPO_TOKEN }}

      - uses: actions/download-artifact@v4
        with:
          name: image-digest
          run-id: ${{ github.event.workflow_run.id }}
          github-token: ${{ secrets.GITHUB_TOKEN }}

      - name: Read the digest produced by the build
        id: digest
        run: echo "value=$(cat digest.txt)" >> "$GITHUB_OUTPUT"

      - name: Pin the tested digest in dev
        run: |
          cd overlays/dev/checkout-api
          yq -i '(.images[] | select(.name == "ghcr.io/vinaykagithapu/checkout-api")).digest = "sha256:${{ steps.digest.outputs.value }}"' kustomization.yaml
          git diff --exit-code && exit 0 || true

      - uses: peter-evans/create-pull-request@v6
        with:
          branch: promote/checkout-api-${{ github.run_id }}
          title: "promote checkout-api@sha256:${{ steps.digest.outputs.value }} to dev"
          commit-message: "promote checkout-api to sha256:${{ steps.digest.outputs.value }}"
          body: |
            Source commit: ${{ github.event.workflow_run.head_sha }}
            Workflow run: ${{ github.event.workflow_run.html_url }}
```

The build workflow uploads `digest.txt` as an artifact; the promotion workflow downloads it from the triggering run. Do not pass the digest through a repository variable — a variable is shared mutable state, and a retried or concurrent build can overwrite it before the promotion PR is opened.

The important part is what is **absent**: no kubeconfig, no cloud credential, no `kubectl`. The workflow can open a pull request; it cannot touch a cluster. The same digest travels from environment to environment, so the artifact tested in staging is byte-for-byte the one in production.

Some teams use Argo CD Image Updater or Renovate to write the digest instead of a custom job. The mechanism is interchangeable; the invariant is not: **one digest, promoted by commit.**

## Approval at each gate

| Environment | Merge policy | Required checks | Sync policy |
|---|---|---|---|
| **dev** | Auto-merge allowed | Build, unit tests, image scan | Automatic |
| **staging** | One reviewer | Integration tests, policy, manifest validation | Automatic after merge |
| **prod** | Two reviewers / CODEOWNERS | Previous gate green, change record | Sync window, then automatic |

`CODEOWNERS` makes the reviewer requirement enforceable rather than conventional:

```text
# .github/CODEOWNERS in the deploy repo
/overlays/prod/          @vinaykagithapu/platform
/overlays/staging/       @vinaykagithapu/checkout
/base/                   @vinaykagithapu/platform
```

Branch protection then requires the checks and the review. A promotion that skips staging should be impossible by configuration, not by discipline.

Automated promotion from staging to production is defensible when the gates are strong: signed artifact, passing canary in staging, and a change record. It is not defensible when staging uses a different database engine or a mocked dependency.

## Sync windows and freezes

Argo CD can restrict when a project syncs:

```yaml
spec:
  syncWindows:
    - kind: deny
      schedule: "0 22 * * 5"     # Friday 22:00
      duration: 60h
      timezone: Europe/London
      applications:
        - checkout-api-prod
    - kind: allow
      schedule: "0 9 * * 1-4"     # business hours, Mon–Thu
      duration: 9h
      timezone: Europe/London
      applications:
        - checkout-api-prod
```

Two cautions:

- A deny window blocks **sync**, including a rollback commit. If you need rollback during a freeze, the window must allow it or an on-call must override it.
- A freeze that only exists in Slack is not a freeze. Encode it in the project, and announce the override process.

Freezes are for risk concentration: end-of-quarter, a marketing launch, a holiday. They are not a substitute for testing.

## Rollback, measured

There are three levels, and they are not interchangeable:

| Level | Action | Speed | Reverses |
|---|---|---|---|
| **Traffic** | Canary abort, set weight 0 | Seconds | The bad version's exposure |
| **Manifest** | `git revert` the promotion commit | Minutes | Deployments, Services, config |
| **Data** | Restore a backup or run a down migration | Hours | Schema and rows |

The canary abort handles most bad releases. The revert handles the rest of the configuration. Neither handles a destructive migration — that is why migrations are expand/contract and why backups are tested.

A rollback runbook that fits on one page:

```sh
# 1. Stop the exposure
kubectl argo rollouts abort checkout-api -n checkout

# 2. Find the promotion commit
git log --oneline -5 -- overlays/prod/checkout-api

# 3. Revert it
git revert <sha> --no-edit
git push origin main

# 4. Confirm convergence
argocd app get checkout-api-prod --refresh
argocd app wait checkout-api-prod --health --timeout 300

# 5. Record the incident
```

Measure **time to rollback** from the decision to healthy traffic. If it is not under fifteen minutes for a manifest change, the bottleneck is process, not Kubernetes.

## Drift and the emergency path

Someone will `kubectl edit` during an incident. That is not automatically wrong; leaving it is.

- With `selfHeal: true`, the edit is reverted within the reconciliation interval. Make sure the on-call knows this before they are surprised by it.
- With `selfHeal: false`, the Application shows `OutOfSync` until a human acts. Alert on out-of-sync applications older than a threshold.
- Break-glass access should produce an audit entry and a follow-up commit that encodes the fix. The cluster should end the incident matching Git.

A useful habit: at the end of an incident, run `argocd app diff` for every affected application. Anything non-empty is either a missing commit or a resource that should not be managed by Argo CD.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| Rebuilding the image for each environment | Staging tested a different artifact | Promote the digest |
| Branch per environment | Divergence and cherry-pick conflicts | Overlays over one base |
| Prod-only hotfix merged nowhere | The next deploy reintroduces the bug | Fix forward on `main` |
| Promotion by editing the cluster | No record, no review | Open a PR |
| Approval by Slack | No audit trail, easy to bypass | CODEOWNERS plus branch protection |
| Freeze without a rollback exception | Cannot stop an outage | Allow reverts during a freeze |
| Rollback measured in "should be quick" | Nobody knows the real number | Time it in a game day |
| Migrations rolled back by reverting a manifest | Schema and code disagree | Expand/contract, tested backups |

## Lab: promote and revert

1. Build an image on `main`; let CI open the dev promotion PR.
2. Merge it, watch Argo CD sync dev, and confirm the running digest with `kubectl get pod -o jsonpath`.
3. Open a staging PR from dev's digest, require one review, merge, and verify the digest is identical.
4. Repeat for prod with the sync window and two approvals.
5. Introduce a visible config change in prod (a header value), revert the commit, and time the recovery.
6. Check `argocd app diff` after the revert: it should be empty.

```sh
kubectl get pods -n checkout -o jsonpath='{.items[0].status.containerStatuses[0].imageID}{"\n"}'
argocd app history checkout-api-prod
```

## Checklist

- [ ] One image digest is promoted through every environment; nothing is rebuilt.
- [ ] Environment differences are overlays, not branches.
- [ ] Each gate has required checks and a reviewer policy enforced by configuration.
- [ ] Production sync is restricted to a window, with a documented override for rollback.
- [ ] Rollback is a tested `git revert`, with a one-page runbook.
- [ ] Time to rollback is measured and known.
- [ ] Drift is alerted on, and break-glass changes end in a commit.
- [ ] Migrations are reversible by design, not by reverting a manifest.

Next: [operate GitOps as production infrastructure](/docs/devops/gitops/operating-gitops).
