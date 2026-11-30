---
sidebar_position: 1
slug: pipeline-anatomy
title: Pipeline Anatomy
description: CI, delivery, and deployment — what each stage is for, how a pipeline is a graph rather than a list, and the GitHub Actions model that implements it.
---

# Pipeline Anatomy

Module 2 ended with an image digest. This module makes that digest **automatic, gated, and traceable**: every commit runs the same checks, the image is built once, and promotion moves the same artifact through environments.

The first idea is structural. A pipeline is not a list of stages; it is a **dependency graph**. Cheap checks fan out in parallel, expensive work runs once, and everything after the build is promotion rather than production.

![A pipeline graph: a push fans out to lint, unit, and integration checks, which feed one image build, then scan/sign, then a digest](/img/devops/ci-anatomy.svg)

## CI, continuous delivery, continuous deployment

The three terms are often used interchangeably. They are not.

| Term | What it guarantees | What it does not |
|---|---|---|
| **Continuous integration (CI)** | Every change is merged to trunk and verified automatically | That the artifact is deployable |
| **Continuous delivery (CD)** | Every verified change *can* be released on demand | That it is released automatically |
| **Continuous deployment** | Every verified change *is* released automatically | That a human approved it |

`checkout-api` will use continuous delivery: merging to `main` deploys to staging automatically, and production promotion is a deliberate step — automated checks plus an approval gate. Teams with very strong test and canary coverage can remove the human gate and reach continuous deployment; that is a later maturity step, not a starting point.

## The graph, not the list

The naive pipeline is serial:

```text
lint → unit → integration → build → scan → deploy
```

That shape has two problems. It runs the slowest possible path, and it delays the cheapest signal. A lint failure — a typo — should not wait behind a five-minute image build.

The graph shape fixes both:

```text
            ┌─ lint ────────┐
push/PR ────┼─ unit ────────┼──► build ──► scan/sign ──► digest ──► deploy
            └─ integration ─┘
```

Now the first signal arrives in about two minutes, the build runs once, and total duration drops from 18 minutes to about 10 with a warm cache.

![Gantt comparison: serial takes 18 minutes, parallel takes 13, parallel with a warm cache takes 10, while the first signal stays at 2 minutes](/img/devops/pipeline-timings.svg)

## Pipeline as code

The pipeline definition lives in the repository, versioned with the code it tests. For `checkout-api` that means `.github/workflows/ci.yml`.

Four concepts cover almost everything:

| Concept | Meaning | Key properties |
|---|---|---|
| **Workflow** | A file triggered by an event | `on:`, `permissions:`, `concurrency:` |
| **Job** | A unit scheduled on one runner | `runs-on:`, `needs:`, `services:`, `outputs:` |
| **Step** | A shell command or reusable action | `run:`, `uses:`, `with:`, `env:` |
| **Runner** | The machine that executes a job | GitHub-hosted or self-hosted; fresh per job |

Jobs in the same workflow run **in parallel by default**. `needs:` is what creates the graph. That single detail is why the shape above is possible.

A minimal starting point:

```yaml title=".github/workflows/ci.yml"
name: ci

on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read

concurrency:
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-go@v5
        with:
          go-version: '1.23'
          cache: true
      - run: go test ./...
```

Three lines are doing quiet work:

- `permissions: contents: read` makes the default token read-only. Least privilege starts here.
- `concurrency` cancels a superseded run when you push again to the same branch. It saves money and shortens feedback.
- `cache: true` restores the Go module cache between runs. Cold vs warm is often the difference between five minutes and ninety seconds.

## Branch protection makes CI mandatory

A pipeline that can be ignored is advisory. Configure the repository so that `main` requires:

- A pull request before merging.
- The `lint`, `test`, and `image` checks to pass.
- Branches to be up to date (or use a merge queue).
- No direct pushes, including for administrators.

In GitHub: **Settings → Branches → Branch protection rules**. Without this, the pipeline is a suggestion.

## What pipelines get wrong

| Smell | Consequence | Fix |
|---|---|---|
| CI runs only on `main` | Broken code reaches trunk before anyone notices | Run on every pull request |
| Tests run after the image build | Slow feedback and wasted build minutes | Order by cost: cheap checks first |
| One job for everything | No parallelism, unclear failures | Split into jobs with explicit `needs` |
| Rebuilding the image per environment | The artifact tested is not the artifact shipped | Build once, promote the digest |
| No dependency cache | Every run pays the cold-start tax | Cache modules, toolchains, and build layers |
| Deploy from a laptop | Unreproducible, unaudited, unreviewable | Deploy only from CI with a recorded run |
| Secrets echoed in logs | Credential leak | Never print secrets; mask and scope them |

## Lab: read a pipeline as a graph

Open the Actions tab of a repository you own and pick a recent run.

1. Write down every job and its `needs:` edges.
2. Identify which jobs run in parallel.
3. Find the longest path from trigger to the last job — that is your duration floor.
4. Note the time of the **first failing** job, if any. That is your feedback latency.
5. Compare the two numbers. If the gap is large, reorder or parallelise before adding runners.

## Checklist

- [ ] CI runs on every pull request, not just on `main`.
- [ ] Jobs are split so cheap checks report before expensive ones.
- [ ] The pipeline is defined in the repository and reviewed like code.
- [ ] Workflow permissions are read-only unless a job needs more.
- [ ] Superseded runs are cancelled.
- [ ] Branch protection requires the pipeline to pass.
- [ ] The first useful signal arrives in minutes, not tens of minutes.

Next: [build and test `checkout-api` for real](/docs/devops/ci-cd/build-and-test).
