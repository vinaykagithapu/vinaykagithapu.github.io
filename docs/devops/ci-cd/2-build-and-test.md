---
sidebar_position: 2
slug: build-and-test
title: Build and Test
description: A real CI workflow for checkout-api — lint, race-enabled unit tests, integration tests against a Postgres service container, caching, coverage, and a matrix.
---

# Build and Test

This page turns the graph into a working workflow. The goal is not "some tests run in CI"; it is **the right evidence, fast, with failures that point at the cause**.

## The checks, in cost order

| Check | Question | Typical duration |
|---|---|---|
| **Lint / vet** | Does the code compile and follow the rules? | seconds |
| **Unit tests** | Do the functions behave? | seconds to a minute |
| **Integration tests** | Does it work against a real database? | one to five minutes |
| **Build image** | Does it produce the deployable artifact? | minutes |

Run them in that order of cost, in parallel where possible. A `go vet` failure should never wait for a Postgres container to start.

## Lint

```yaml title=".github/workflows/ci.yml (jobs.lint)"
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-go@v5
        with:
          go-version: '1.23'
          cache: true
      - run: go vet ./...
      - uses: golangci/golangci-lint-action@v6
        with:
          version: v1.61
```

`go vet` catches real mistakes (misused format strings, lost cancellation) without configuration. `golangci-lint` adds style and correctness linters; keep its config in the repo so local runs match CI.

## Unit tests

```yaml title=".github/workflows/ci.yml (jobs.test)"
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-go@v5
        with:
          go-version: '1.23'
          cache: true
      - run: go test -race -covermode=atomic -coverprofile=coverage.out ./...
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: coverage
          path: coverage.out
          retention-days: 7
```

Details that matter:

- **`-race`** enables the race detector. It roughly doubles runtime and catches the class of bug that only appears under production concurrency. Worth it.
- **`if: always()`** uploads coverage even when tests fail — exactly when you want the report.
- **`retention-days`** keeps storage costs bounded. Artifacts are not a filing system.

## Integration tests with a service container

The API needs Postgres. GitHub Actions can start one as a **service container**, networked to the job:

```yaml title=".github/workflows/ci.yml (jobs.integration)"
  integration:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_DB: checkout
          POSTGRES_USER: checkout
          POSTGRES_PASSWORD: checkout
        ports:
          - 5432:5432
        options: >-
          --health-cmd "pg_isready -U checkout -d checkout"
          --health-interval 5s
          --health-timeout 3s
          --health-retries 10
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-go@v5
        with:
          go-version: '1.23'
          cache: true
      - run: go test -tags=integration ./internal/store/...
        env:
          DATABASE_URL: postgres://checkout:checkout@localhost:5432/checkout?sslmode=disable
```

Three things to notice:

1. The service is reached at `localhost:5432` **from the job**, because GitHub maps the port to the runner.
2. The `--health-*` options make the runner wait until Postgres actually accepts connections. Without them, the first test races the database startup and fails intermittently.
3. Integration tests are behind a build tag (`-tags=integration`), so `go test ./...` in the unit job stays fast and does not need a database.

:::tip Test against the same major version as production
`postgres:16-alpine` in CI, `postgres:16-alpine` in Compose, and a managed Postgres 16 in production. Testing against SQLite because it is convenient is how "works in CI" becomes a category of bug.
:::

## Cache the expensive things

Two caches carry most of the benefit:

- **Toolchain and modules** — `cache: true` on `setup-go` (or `actions/cache` with `go.sum` as the key).
- **Docker layers** — `cache-from: type=gha` / `cache-to: type=gha,mode=max` on `build-push-action`, covered on the next page.

Cache keys must include the lockfile (`go.sum`, `package-lock.json`, `poetry.lock`). A key that ignores dependencies serves stale modules and produces impossible failures.

Do **not** cache build output that the tests are supposed to produce. Caching a compiled binary across commits hides broken builds.

## Coverage is a signal, not a target

```sh
go tool cover -func=coverage.out | tail -1
```

A coverage percentage says which lines executed, not whether the assertions are meaningful. Two useful rules:

- **Fail on a drop**, not on an absolute number. "Coverage must not fall below the previous commit by more than 1%" is enforceable and honest.
- **Look at the diff.** New code without tests is a review comment; a global percentage is a dashboard nobody reads.

## Matrices: more coverage, more cost

```yaml
strategy:
  fail-fast: false
  matrix:
    go: ['1.22', '1.23']
    os: [ubuntu-latest]
```

- `fail-fast: false` lets every combination finish, so one failure does not hide others.
- Every added axis multiplies the bill. Test the versions you support, not every version that exists.
- Pin the primary version in one job; use the matrix for compatibility, not for the main signal.

## Flaky tests are pipeline debt

A test that fails 2% of the time trains everyone to re-run instead of read. The cost compounds: real failures get re-run too.

Rules that work:

1. **Quarantine immediately.** Move the test to a separate, non-blocking job and open an issue with the failure rate.
2. **Fix the cause** — shared state, time dependence, port collisions, ordering, external network.
3. **Never add blanket retries** to hide flakes. Retry only known-infrastructure steps (registry pulls, network installs), and log when a retry happens.
4. **Make time and randomness injectable.** A test that sleeps for two seconds is a test that fails on a loaded runner.

## Lab: make CI fail on purpose

1. Add the workflow above to a repository and open a pull request.
2. Break the code: change an assertion or delete a `return`, push, and watch the `test` job fail.
3. Fix it and confirm the run turns green without a re-run.
4. Break the integration test only (bad SQL) and confirm the `unit` job still passes — that proves the jobs are independent.
5. Check the run duration breakdown. Which job is the critical path?

## Checklist

- [ ] Lint, unit, and integration tests run as separate jobs.
- [ ] The first signal arrives in under two minutes.
- [ ] Unit tests run with the race detector (or the equivalent for your language).
- [ ] Integration tests use a real dependency, with a health check before tests start.
- [ ] Dependency caches are keyed on the lockfile.
- [ ] Reports are uploaded even when the job fails.
- [ ] Flaky tests are quarantined, not retried into silence.

Next: [build and push one image](/docs/devops/ci-cd/build-and-push-image).
