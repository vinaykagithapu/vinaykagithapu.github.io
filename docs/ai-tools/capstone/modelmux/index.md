---
sidebar_position: 1
slug: /ai-tools/capstone/modelmux
sidebar_label: modelmux
title: "modelmux — AI Tools capstone"
description: An OpenAI-compatible model gateway for agents — hashed API keys with alias scopes, ordered provider fallbacks, a per-provider circuit breaker, integer-cent daily budgets with atomic reservations, a deterministic response cache, SSE streaming, and PII-free prompt-hash traces.
---

import RequestFlow from '@site/src/components/RequestFlow';

# modelmux — AI Tools capstone

**Source:** [`ai-tools/capstone/modelmux`](https://github.com/vinaykagithapu/capstones/tree/main/ai-tools/capstone/modelmux)
· **Track:** [AI Tools](/docs/ai-tools/)
· **Verified:** 129 tests · 15/15 evals · 25-request live smoke · 120-request load test · hardened Compose · CI job green

`modelmux` sits between AI agents and the model providers they call. It answers
the operational questions that show up the moment more than one agent shares a
model budget: **which model should serve this request, what happens when the
first provider is down, who is allowed to use which alias, how much has this
agent spent today, and what can we prove about the request afterwards without
storing the prompt?**

The gateway is built from FastAPI and a digest-pinned Docker image, with no
external services. Tests and evals are deterministic, and the smoke test
exercises the live container from authentication through cache, fallback,
budget, streaming, circuit breaker, traces, and metrics. Policy lives in code,
not in a prompt: agents ask for an alias, `modelmux` decides what runs and what
it costs.

It is one of four projects in the single
[`vinaykagithapu/capstones`](https://github.com/vinaykagithapu/capstones)
repository, which holds every track's capstone under
`<track>/capstone/<project>/`. This project lives at
`ai-tools/capstone/modelmux/`.

## System design at a glance

<figure className="doc-map">
  <img
    src="/img/capstone/modelmux-system.svg"
    alt="Animated high-level system design of modelmux. An agent with builder, edge, or probe credentials sends POST /v1/chat/completions with a Bearer key and an alias model, and an operator uses the CLI routes and summary commands plus /metrics and /readyz. Both reach the FastAPI service on port 8000, which compares SHA-256 key digests, applies a per-identity token bucket, rejects bodies over 64 KiB or nesting over 8 levels, writes one JSON access log per request, and fails closed. The request pipeline runs in fixed order: authenticate the hashed key and alias scope; validate input and check the per-identity response cache for temperature-zero non-streaming calls; reserve worst-case integer cents from the daily budget under a lock; route through ordered alias candidates while skipping open provider circuits and falling back on retryable errors; reconcile actual ceilinged cents or release on failure and append a JSONL trace with prompt_sha256 only, never prompt content; then emit Prometheus metrics and return the OpenAI response with modelmux metadata and SSE streaming when requested. Lower panels show the demo alias routes with prices, the provider circuit breaker with three failures and a 30-second cooldown plus one half-open trial, and the operations boundary: one worker with in-memory ledger, cache, circuit, and limiter state; hardened Compose as non-root uid 10001 with a read-only root filesystem, all capabilities dropped, and no-new-privileges; fake providers offline alongside an OpenAI-compatible HTTP adapter; and public demo keys that must be replaced in production. A footer records 129 tests, 15 of 15 eval cases, a live smoke test, a 120-request load test at 400.9 requests per second, a hardened Compose smoke, and a green CI job."
  />
</figure>

<RequestFlow flow="modelmux" />

Read it in one minute:

- **Aliases in, policy in code:** an agent calls
  `POST /v1/chat/completions` with a Bearer key and an alias such as `coding`
  or `fast`. Keys are stored and compared as SHA-256 digests, each key has an
  alias allowlist, and a per-identity token bucket caps request rate.
- **Spend is reserved before it happens:** each request reserves the
  worst-case integer-cent cost across its route candidates under a lock. On
  success the hold is reconciled to the actual ceilinged cost; on failure it is
  released. Identical `temperature: 0` requests can be served from a bounded
  per-identity cache at zero cost.
- **Routing degrades deliberately:** candidates are tried in order. Timeouts
  and retryable server errors fall through to the next provider, non-retryable
  `4xx` stops, and a provider with three consecutive failures opens a circuit
  for 30 seconds so calls skip it while it cools down.
- **Evidence without prompts:** every chat request appends one JSONL trace
  with metadata, cost, attempts, and `prompt_sha256` — never prompt text —
  updates Prometheus counters, and returns a request id the owning identity can
  look up.

## Decision gates: every call runs the same way

<figure className="doc-map">
  <img
    src="/img/capstone/modelmux-routing.svg"
    alt="Animated decision-gate diagram for modelmux. Gate 1 authenticates the hashed Bearer or X-API-Key key and applies the token bucket: 401 unauthorized, 403 model_scope_denied for an alias outside the key scope, or 429 rate_limited with Retry-After. Gate 2 validates strictly: bodies over 64 KiB return 413 payload_too_large, and bad JSON, NaN, nesting deeper than 8 levels, or unsupported parameters return 400 invalid_json or invalid_request. Gate 3 checks the deterministic response cache for non-streaming temperature-zero requests keyed by identity, alias, and canonical request: a hit returns 200 at zero cost; streaming, non-zero temperature, or X-ModelMux-No-Cache bypass it. Gate 4 reserves worst-case integer cents across all route candidates under a lock: an exhausted daily budget returns 402 budget_exceeded with a budget snapshot, while zero-price calls are still allowed at zero budget. Gate 5 routes through ordered candidates, skipping open circuits and falling back on timeouts and retryable server errors but stopping on non-retryable 4xx; if every candidate fails it returns 503 all_providers_failed, and if every circuit is open it returns 503 all_providers_unavailable. A lower-left panel lists the alias route table with prices per million tokens: coding goes orbit-pro 300/1500 to tessera-reason 500/2500 to local-small 0/0; fast goes orbit-lite 25/125 to local-small; reasoning goes tessera-reason to orbit-pro; local goes local-small. A lower-right panel records the live smoke: 401 missing key, edge models list only local, coding to orbit-pro at 1 cent, cache hit at 0 cents, no-cache bypass at 1 cent, fallback to local in 2 attempts, streaming 6 chunks plus a final usage chunk, 403 scope denial, 400 unsupported parameter, probe budget 1 of 1 then 402, a trace detail with prompt SHA-256, and three local failures opening the local circuit so fast returns 503 all_providers_unavailable. A footer records 129 tests, 15 of 15 evals, a 40-thread concurrency test where exactly 10 threads reserve a 10-cent budget, and 120 of 120 load requests at 400.9 requests per second with 120 cents spent and 120 trace events."
  />
</figure>

| The caller… | `modelmux` returns | What caught it |
|---|---|---|
| omits or sends a wrong Bearer key | `401 unauthorized` | hashed key digest + `hmac.compare_digest` |
| exceeds the per-identity token bucket | `429 rate_limited` + `Retry-After` | token bucket |
| sends a body over 64 KiB | `413 payload_too_large` | body-size limit |
| sends bad JSON, `NaN`, or nesting over 8 levels | `400 invalid_json` / `400 invalid_request` | strict parser |
| sends an unsupported parameter or non-string message | `400 invalid_request` | strict request validation |
| asks for an alias they don't have | `403 model_scope_denied` | per-key alias allowlist |
| asks for an alias that doesn't exist | `404 model_not_found` | configured route table |
| exhausts the daily budget | `402 budget_exceeded` + budget snapshot | atomic reservation |
| calls a failing primary provider | `200` from the next candidate, `fallback_used: true` | ordered fallback |
| hits a provider with three failures in a row | `503` and attempts marked `circuit_open` | per-provider circuit breaker |
| repeats a `temperature: 0` call | `200` with `cached: true`, `cost_cents: 0` | per-identity response cache |
| sends a non-streaming call twice with `X-ModelMux-No-Cache: 1` | `200` with `cached: false`, normal cost | cache bypass |
| streams a response | SSE `chat.completion.chunk` events + final usage chunk + `[DONE]` | SSE adapter |
| sends an unexpected server error | `500 internal_error` | fail-closed handler |

## Budget, cache, and trace lifecycle

<figure className="doc-map">
  <img
    src="/img/capstone/modelmux-budget.svg"
    alt="Animated sequence diagram for one budgeted chat completion. An agent sends POST /v1/chat/completions for alias coding with temperature zero and a Bearer key. modelmux authenticates the key, checks the cache, computes the worst-case cost across all route candidates, and reserves those integer cents atomically in the daily budget ledger under a lock. The gateway routes to orbit/orbit-pro, which returns a completion with usage of 10 prompt and 10 completion tokens. modelmux reconciles the reservation to the ceilinged actual cost of 1 cent, releases the hold, increments spent cents, writes one JSONL trace containing metadata and prompt_sha256 only, updates Prometheus counters, and caches the response for 300 seconds. The response returns with the OpenAI-compatible body, modelmux metadata, cost in cents, and request id headers, while /v1/usage and /v1/requests show the ledger and trace to the owning identity. A lower panel lists alternate outcomes: an exhausted budget returns 402 budget_exceeded before any provider call; provider failure or timeout releases the reservation; an interrupted stream releases the reservation, records stream_error, and counts a circuit failure; a cache hit costs zero and reserves nothing; zero-price local calls stay allowed at zero budget. A footer records the verified smoke where the probe key with a 1-cent budget got 200 then 402 with 1 cent spent and 0 remaining, the 120-request load test spent 120 of 500 cents with 0 reserved and 120 trace events, and the 40-thread concurrency test allowed exactly 10 one-cent reservations against a 10-cent budget."
  />
</figure>

The cost model is deliberately conservative:

- Prices are integer cents per million input/output tokens per model.
- Each call costs `ceil((prompt_tokens * input_price + completion_tokens *
  output_price) / 1_000_000)` whole cents; free models cost 0.
- Before any provider call, the gateway reserves the worst-case cost across
  all candidates for the alias — the highest candidate prices and the requested
  or largest default `max_tokens`.
- On success the reservation is reconciled to the actual cost; on failure or
  stream interruption it is released. Reservations are serialized on a lock,
  so concurrent requests cannot spend past the daily budget.
- Cache hits reserve nothing and cost 0. `X-ModelMux-No-Cache: 1`, `stream:
  true`, and non-zero temperature bypass the cache, and cache keys are scoped
  per identity so tenants cannot read each other's answers.
- Traces contain metadata, attempts, tokens, cost, and `prompt_sha256` only.
  Prompt text never reaches the JSONL trace, `/v1/requests/{id}`, or access
  logs.

## Verified at a glance

Every number here came from a real run on 2026-12-25. The exact platform, image
digest, frozen package set, and raw outputs are in
[`ENVIRONMENT.md`](https://github.com/vinaykagithapu/capstones/blob/main/ENVIRONMENT.md).

| Check | Verified result |
|---|---|
| Unit and integration tests | **129 passed** inside the pinned `python:3.13-slim` image |
| Eval gate | **15/15** routing and policy cases passed (`python -m evals.run_evals`) |
| Live HTTP smoke | 25 requests · 13 chat traces · 6 successes · 1 cache hit · 1 fallback · 1 budget rejection · 1 auth failure · 1 circuit open |
| Budget and CLI summary | Probe key with a 1-cent budget got `200` then `402 budget_exceeded`; `python -m app.cli summary` reported 13 requests, 5 cents spent, and no prompt text in the 13 trace lines |
| Concurrency | 40 threads reserving 1 cent against a 10-cent budget: exactly **10** succeed, spent 10, reserved 0 |
| Load test | **120/120** HTTP 200 in 0.299 s · **400.9 req/s** · mean 23.58 ms · p95 39.25 ms · max 54.35 ms · spent 120/500 cents · reserved 0 · 120 trace events |
| Hardened Compose | non-root `uid 10001`, read-only root filesystem, `cap_drop: ALL`, `no-new-privileges:true`, `init`, trace volume; smoke passed with the same 13-request summary |
| CI on GitHub Actions | [run 51781132612](https://github.com/vinaykagithapu/capstones/actions/runs/51781132612) on commit `220a1cd` — all five jobs success, including `modelmux — tests · evals · live smoke · load` |

## What is in the project folder

```text
capstones/ai-tools/capstone/modelmux/
├── app/
│   ├── budget.py      integer-cent daily ledger + atomic reservations
│   ├── cache.py       bounded TTL/LRU deterministic response cache
│   ├── circuit.py     per-provider circuit breaker with half-open trial
│   ├── cli.py         python -m app.cli routes | summary
│   ├── config.py      env/JSON settings, hashed keys, strict route validation
│   ├── errors.py      OpenAI-compatible error envelopes
│   ├── gateway.py     auth, scopes, routing, fallback, budget, cache, traces
│   ├── metrics.py     Prometheus text counters and gauges
│   ├── providers.py   deterministic fake + OpenAI-compatible httpx adapters
│   ├── ratelimit.py   per-identity token bucket
│   ├── server.py      FastAPI routes, middleware, fail-closed handler
│   ├── tokens.py      deterministic token estimate + integer-cent cost math
│   ├── traces.py      metadata-only JSONL traces + bounded recent index
│   └── validation.py  strict chat request validation
├── config/models.json synthetic providers, prices, and alias routes
├── evals/             15 routing/policy eval cases + CI runner + report
├── tests/             129 tests across config, cost, budget, cache, API, providers, CLI
├── scripts/
│   ├── smoke.sh       live end-to-end smoke against a running gateway
│   └── load_test.py   stdlib concurrency check + ledger/trace verification
├── Dockerfile         python:3.13-slim pinned by digest, non-root uid 10001
├── docker-compose.yml hardened single service + trace volume
├── Makefile           one command per check
└── requirements.txt   frozen packages shared with the other capstones
```

## How the project is built

- **Aliases are the contract.** Agents ask for `coding`, `fast`, `reasoning`,
  or `local`; the route table in `config/models.json` decides which ordered
  provider/model candidates serve it and what they cost. Callers never pin a
  provider directly.
- **The budget cannot race.** Reservations take the worst-case route cost
  under a lock before the provider call, then reconcile to actual ceilinged
  cents on success or release on failure. The 40-thread test proves a 10-cent
  budget admits exactly 10 one-cent reservations.
- **Resilience has a state machine.** Retryable errors and timeouts fall
  through to the next candidate; three consecutive failures open a provider
  circuit for 30 seconds; one half-open trial decides whether it closes or
  reopens. SSE falls back only before the first byte.
- **Caching is narrow on purpose.** Only non-streaming `temperature: 0`
  requests are cached, keyed by identity, alias, and the normalized request,
  with TTL and LRU bounds; `X-ModelMux-No-Cache` bypasses it and hits cost 0.
- **Traces are useful without holding prompts.** The smoke proves the JSONL
  contains `prompt_sha256`, attempts, tokens, and cost, and none of the prompt
  strings; `/v1/requests/{id}` is scoped to the owning identity.
- **Operations are part of the artifact.** The image runs as uid `10001` from
  a read-only root filesystem with all capabilities dropped and
  `no-new-privileges`; Compose adds an init process, a trace volume, and
  health probes. The CLI lists routes and summarizes traces without the server.

:::warning Know what this capstone does not solve
`modelmux` is a single-container project with in-memory budgets, cache,
circuit state, rate limits, and recent traces scoped to one uvicorn worker.
Restarting resets them, and replicas do not share them. The demo API keys are
public test credentials, fake providers are offline only, and the
OpenAI-compatible HTTP adapter is unit-tested against a mock transport rather
than a live third-party provider. Read the
[production boundary](/docs/ai-tools/capstone/modelmux/runbook/#production-boundary)
before adapting it to real traffic.
:::

## Next

Open the [runbook and production boundary](/docs/ai-tools/capstone/modelmux/runbook/)
for exact build, test, eval, smoke, Compose, and load commands, the API and
configuration reference, cost model, troubleshooting, and the honest production
limits.
