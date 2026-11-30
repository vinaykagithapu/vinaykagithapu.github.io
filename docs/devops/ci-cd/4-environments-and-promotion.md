---
sidebar_position: 4
slug: environments-and-promotion
title: Environments and Promotion
description: Staging and production as separate jobs, GitHub Environment protection, deploy by digest, smoke tests, OIDC instead of long-lived keys, and a rollback that is one input away.
---

# Environments and Promotion

Promotion is where most pipelines quietly break their own guarantees. The image is immutable everywhere except the one place it matters; the "deploy" job rebuilds because it is convenient; production credentials sit in the same scope as test jobs. This page fixes that.

![The same digest moves through staging, an approval gate, and production; a red arrow returns production to the previous digest](/img/devops/promotion-gates.svg)

## Two deploys, one digest

```yaml title=".github/workflows/deploy.yml"
name: deploy
on:
  workflow_run:
    workflows: [ci]
    types: [completed]
    branches: [main]

permissions:
  contents: read
  id-token: write        # OIDC to the cloud, no static keys

concurrency:
  group: deploy-production
  cancel-in-progress: false

jobs:
  staging:
    if: github.event.workflow_run.conclusion == 'success'
    runs-on: ubuntu-latest
    environment: staging
    steps:
      - uses: actions/checkout@v4
      - run: ./scripts/deploy.sh staging "${{ github.event.workflow_run.head_sha }}"
      - run: ./scripts/smoke.sh https://staging.checkout.example
```

The important detail is not the YAML; it is that the deploy consumes a **digest**, not a tag. In a real setup the CI workflow publishes the digest as an artifact or a job output, and the deploy workflow resolves the digest for `head_sha` from the registry. `scripts/deploy.sh` in module 5 becomes `kubectl set image ... --record`, still by digest.

## GitHub Environments are the gate

An **environment** in GitHub is a named target with its own secrets, protection rules, and deployment history.

```yaml title="production job"
  production:
    needs: staging
    runs-on: ubuntu-latest
    environment:
      name: production
      url: https://checkout.example
    steps:
      - uses: actions/checkout@v4
      - run: ./scripts/deploy.sh production "${{ needs.staging.outputs.digest }}"
      - run: ./scripts/smoke.sh https://checkout.example
```

Configure **Settings → Environments → production**:

- **Required reviewers** — the job pauses before it starts and shows *Waiting for approval*.
- **Wait timer** — an optional delay that lets staging bake before promotion.
- **Deployment branches** — only `main` may deploy.
- **Environment secrets** — production credentials are invisible to the staging job.

Two properties make this a real control rather than a ritual:

1. The approval is **recorded** with the user, the commit, and the digest.
2. The approved job **cannot change its mind**: it runs the same workflow, from the same commit, against the same digest.

:::warning A gate that is always approved is a delay
If production approval is a formality, remove it and rely on automated canaries — a rubber stamp adds latency without safety. Keep the human gate where judgement is genuinely required: irreversible migrations, customer-visible launches, regulated changes.
:::

## Smoke tests: the last cheap check

A deploy that returns success has proved almost nothing. The smoke test answers "is the new version actually serving?":

```sh title="scripts/smoke.sh"
#!/usr/bin/env bash
set -euo pipefail
base="$1"

for i in $(seq 1 30); do
  if curl -fsS "$base/healthz" >/dev/null && \
     curl -fsS "$base/readyz" >/dev/null; then
    echo "healthy after ${i} attempts"
    exit 0
  fi
  sleep 2
done

echo "smoke test failed after 60s"
curl -sS "$base/healthz" || true
exit 1
```

Rules:

- **Retry with a deadline.** Containers take time to become ready; a single immediate request tests your luck.
- **Check a dependency-aware endpoint**, not just the process. `/healthz` for liveness, `/readyz` for "can serve traffic".
- **Fail the deploy** on timeout, and keep the previous version serving.
- **Keep it small.** Smoke tests are not the test suite; they are a five-second sanity check against the real environment.

## Credentials: OIDC instead of static keys

Long-lived cloud keys in repository secrets are the most common CI compromise vector. With OIDC, the workflow exchanges a short-lived GitHub identity token for cloud credentials:

```yaml
permissions:
  id-token: write
  contents: read

steps:
  - uses: aws-actions/configure-aws-credentials@v4
    with:
      role-to-assume: arn:aws:iam::123456789012:role/checkout-deploy
      aws-region: eu-west-1
```

The cloud role trusts a specific repository, branch, and environment, so a pull request from a fork cannot assume it. Nothing long-lived is stored.

The same pattern exists for GCP (`google-github-actions/auth`) and Azure (`azure/login`).

## Rollback is a workflow, not a scramble

```yaml title=".github/workflows/rollback.yml"
name: rollback
on:
  workflow_dispatch:
    inputs:
      digest:
        description: Image digest to restore (sha256:…)
        required: true
      environment:
        description: Target environment
        type: choice
        options: [staging, production]
        default: production

permissions:
  contents: read
  id-token: write

jobs:
  rollback:
    runs-on: ubuntu-latest
    environment: ${{ inputs.environment }}
    steps:
      - uses: actions/checkout@v4
      - run: ./scripts/deploy.sh "${{ inputs.environment }}" "${{ inputs.digest }}"
      - run: ./scripts/smoke.sh "https://${{ inputs.environment }}.checkout.example"
```

Because every deploy is by digest, rollback needs no build and no archaeology: find the previous digest in the deployment history and redeploy it. The database is the hard part — expand/contract migrations from module 1 are what make this safe.

## Deployment anti-patterns

| Anti-pattern | Why it fails |
|---|---|
| Rebuilding in the deploy job | The deployed artifact is not the tested one |
| Deploying a tag | The tag can move between approval and deploy |
| `cancel-in-progress: true` on deploys | A half-finished rollout can leave two versions live |
| Production secrets available to all jobs | Any compromised step can read them |
| Manual `kubectl` from a laptop | No record, no reproducibility, no review |
| Rollback by reverting the commit and rebuilding | Slow, and the rebuild may differ |
| No smoke test | The pipeline reports success while the service is down |

## Lab: pause at the gate

1. Create two environments, `staging` and `production`.
2. Add yourself as a required reviewer on `production`.
3. Merge a change to `main` and watch the run pause before production.
4. Approve it, then inspect the deployment record: user, commit, digest, URL.
5. Run the rollback workflow with the previous digest and confirm the same record is produced.

## Checklist

- [ ] Staging deploys automatically; production requires an explicit gate.
- [ ] The deployed reference is a digest, not a tag.
- [ ] Environment secrets are scoped to their environment.
- [ ] Cloud access uses OIDC, not stored keys.
- [ ] A smoke test with a deadline runs after every deploy.
- [ ] Deploy jobs never cancel in progress.
- [ ] Rollback is a one-input workflow that redeploys a previous digest.

Next: [harden the pipeline itself](/docs/devops/ci-cd/pipeline-hardening).
