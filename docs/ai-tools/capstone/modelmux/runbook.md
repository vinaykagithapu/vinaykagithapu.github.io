---
sidebar_position: 2
slug: /ai-tools/capstone/modelmux/runbook
sidebar_label: Runbook
title: "modelmux — runbook and production boundary"
description: Build, test, eval, smoke, and load-test modelmux; call its OpenAI-compatible API by hand; read the routing and configuration reference; and understand the honest production boundary before adapting it.
---

# modelmux — runbook and production boundary

This page is the operator side of `modelmux`: exact commands, observed
outputs, API and configuration reference, cost model, and the production
boundary. For the system design and interactive sequence, start at
[the modelmux overview](/docs/ai-tools/capstone/modelmux/).

**Source:** [`ai-tools/capstone/modelmux`](https://github.com/vinaykagithapu/capstones/tree/main/ai-tools/capstone/modelmux)
· **Verified environment:** [ENVIRONMENT.md](https://github.com/vinaykagithapu/capstones/blob/main/ENVIRONMENT.md)

## Run it

Prerequisites: Git and Docker. The project pins
`python:3.13-slim@sha256:cf20bb3fefbf62d66eeab943c46dedc1f9258a34420d874a52e6316667b50d2d`.
The host, Docker version, and frozen package list are recorded in
[`ENVIRONMENT.md`](https://github.com/vinaykagithapu/capstones/blob/main/ENVIRONMENT.md).

```bash
git clone https://github.com/vinaykagithapu/capstones.git
cd capstones/ai-tools/capstone/modelmux
docker build -t modelmux:1.0.0 .
```

**1. Tests** — expected `129 passed, 1 warning` (the existing Starlette
`TestClient` deprecation notice):

```bash
docker run --rm modelmux:1.0.0 python -m pytest -o addopts="" -q
```

**2. Routing and policy eval gate** — boots the app with an isolated trace
file and runs 15 deterministic cases covering default routes, free local
routing, fallback, all-providers-failed, scope denial, unknown alias, budget
exhaustion, cache hit, cache isolation by identity, non-zero-temperature cache
bypass, trace privacy, circuit opening, and SSE streaming:

```bash
docker run --rm modelmux:1.0.0 python -m evals.run_evals
```

Observed tail:

```text
PASS  route-coding-default               status=200 route=orbit/orbit-pro cost=1
...
PASS  stream-sse-success                 status=200 route=orbit/orbit-lite cost=1

15/15 passed (100%) — report: /app/evals/report.json
```

**3. Live smoke against the container** — exercises health, missing and scoped
keys, primary routing, cache hit and bypass, fallback, SSE streaming, reasoning
routing, validation, a 1-cent budget denial, usage and trace visibility, a
three-failure circuit breaker, and metrics:

```bash
docker run -d --name modelmux-smoke -p 8000:8000 \
  -v modelmux-smoke-traces:/app/var modelmux:1.0.0
for i in $(seq 1 30); do
  curl -fsS http://127.0.0.1:8000/readyz >/dev/null 2>&1 && break; sleep 0.5
done
BASE_URL=http://127.0.0.1:8000 bash scripts/smoke.sh
docker exec modelmux-smoke python -m app.cli routes
docker exec modelmux-smoke python -m app.cli summary --path /app/var/traces.jsonl
docker rm -f modelmux-smoke && docker volume rm modelmux-smoke-traces
```

Observed smoke output, shortened to the key lines:

```text
== health and readiness
{"status":"ok","service":"modelmux","version":"1.0.0"}
ready: ['coding', 'fast', 'reasoning', 'local'] providers: ['orbit', 'tessera', 'local'] identities: 3

== unauthenticated call is rejected with an OpenAI-style envelope
ok   missing API key -> HTTP 401
error: unauthorized request_id: req_aec3cbddff73

== models lists only the aliases scoped to the key
ok   edge models -> HTTP 200
edge aliases: ['local']

== coding alias routes to the primary provider
ok   coding primary -> HTTP 200
route: orbit/orbit-pro cost_cents: 1 attempts: 1

== identical temperature-0 request is served from cache at zero cost
ok   coding cache hit -> HTTP 200
cache hit: cached: True cost_cents: 0

== X-ModelMux-No-Cache bypasses the cache
ok   coding cache bypass -> HTTP 200
cache bypass: cached: False cost_cents: 1

== primary failure falls back along the alias route
ok   fallback to local -> HTTP 200
fallback: local/local-small attempts: 2 cost_cents: 0

== streaming returns SSE chunks and a final usage chunk
ok   streaming SSE -> HTTP 200
stream: chunks: 6 content: [orbit/orbit-lite] stream a tiny poem cost_cents: 1

== reasoning alias routes to tessera
ok   reasoning primary -> HTTP 200
route: tessera/tessera-reason

== scope denial is explicit
ok   model_scope_denied -> HTTP 403

== validation rejects unsupported parameters
ok   unsupported parameter -> HTTP 400
error: invalid_request

== daily budget rejects the probe after its one-cent budget
ok   probe within budget -> HTTP 200
ok   budget_exceeded -> HTTP 402
budget: 1 / 1 remaining: 0

== usage and request traces are visible to the owning identity
ok   probe usage -> HTTP 200
usage: probe spent_cents: 1 remaining_cents: 0
ok   trace detail -> HTTP 200
trace: smoke-coding-primary outcome: success prompt_sha256: 7e5eec0470d34be1...
ok   cross-identity usage denied -> HTTP 403
ok   admin usage -> HTTP 200
admin identities: ['builder', 'edge', 'probe']

== circuit breaker opens after repeated provider failures
ok   local provider failure 1 -> HTTP 503
ok   local provider failure 2 -> HTTP 503
ok   local provider failure 3 -> HTTP 503
ok   circuit open rejects fast -> HTTP 503
circuit: all_providers_unavailable

== metrics expose counters and circuit state
modelmux_requests_total 25
modelmux_chat_requests_total{outcome="all_providers_failed"} 3
modelmux_chat_requests_total{outcome="all_providers_unavailable"} 1
modelmux_chat_requests_total{outcome="budget_exceeded"} 1
modelmux_chat_requests_total{outcome="cached"} 1
modelmux_chat_requests_total{outcome="invalid_request"} 1
modelmux_chat_requests_total{outcome="model_scope_denied"} 1
modelmux_chat_requests_total{outcome="success"} 6
modelmux_auth_failures_total 1
modelmux_budget_rejections_total 1
modelmux_cache_hits_total 1
modelmux_fallbacks_total 1
modelmux_provider_circuit_open{provider="local"} 1
modelmux_provider_circuit_open{provider="orbit"} 0
modelmux_provider_circuit_open{provider="tessera"} 0
modelmux_build_info{version="1.0.0"} 1

== smoke test passed
```

CLI routes in the same container:

```text
ALIAS          ROUTES (in/out $ per 1M tokens, default max_tokens)
coding         orbit/orbit-pro ($3.00/$15.00 per M, max 256) -> tessera/tessera-reason ($5.00/$25.00 per M, max 256) -> local/local-small ($0.00/$0.00 per M, max 128)
fast           orbit/orbit-lite ($0.25/$1.25 per M, max 128) -> local/local-small ($0.00/$0.00 per M, max 128)
reasoning      tessera/tessera-reason ($5.00/$25.00 per M, max 256) -> orbit/orbit-pro ($3.00/$15.00 per M, max 256)
local          local/local-small ($0.00/$0.00 per M, max 128)
```

CLI trace summary:

```text
trace: /app/var/traces.jsonl
requests: 13 (cached: 1, fallbacks: 1, errors: 6)
tokens: prompt 67 · completion 71 · total 138
cost: 5 cents ($0.05)
outcomes: all_providers_failed=3 all_providers_unavailable=1 budget_exceeded=1 cached=1 model_scope_denied=1 success=6
by alias:
  coding         requests=4 cost_cents=2 errors=1
  fast           requests=4 cost_cents=2 errors=1
  local          requests=4 cost_cents=0 errors=4
  reasoning      requests=1 cost_cents=1 errors=0
by provider:
  local          requests=1 cost_cents=0 errors=0
  none           requests=6 cost_cents=0 errors=6
  orbit          requests=5 cost_cents=4 errors=0
  tessera        requests=1 cost_cents=1 errors=0
```

The container runs as `uid=10001(app)`. The trace file has 13 lines / 6958
bytes; keys include `prompt_sha256`, `message_count`, `prompt_tokens`,
`completion_tokens`, `cost_cents`, `attempts`, and `outcome`; none of the prompt
strings (`parser`, `poem`, `probe one`, `local healthy`) appear anywhere in the
JSONL.

**4. Hardened Compose** — non-root, read-only root filesystem, all
capabilities dropped, `no-new-privileges`, an `init` process, and a named trace
volume:

```bash
PORT=8001 docker compose up -d --build
BASE_URL=http://127.0.0.1:8001 bash scripts/smoke.sh
docker compose exec -T modelmux python -m app.cli summary --path /app/var/traces.jsonl
docker compose down -v
```

Observed: `smoke test passed`; CLI summary `requests: 13 (cached: 1, fallbacks:
1, errors: 6)`, `cost: 5 cents ($0.05)`. Container inspection reported
`user=app cap_drop=[ALL] readonly=true no_new_privs=[no-new-privileges:true]
init=true`.

**5. Load and budget concurrency** — disable the rate limit for the test
container, send 120 unique `fast`-alias requests at concurrency 10, then verify
the response codes, the budget ledger, and trace events:

```bash
docker run -d --name modelmux-load -p 8000:8000 \
  -e MODELMUX_RATE_LIMIT_PER_MINUTE=0 modelmux:1.0.0
python3 scripts/load_test.py --url http://127.0.0.1:8000 --requests 120 --concurrency 10
docker exec modelmux-load python -m app.cli summary --path /app/var/traces.jsonl
docker rm -f modelmux-load
```

```json
{
  "requests": 120,
  "concurrency": 10,
  "status_counts": {
    "200": 120
  },
  "elapsed_s": 0.299,
  "rps": 400.9,
  "mean_ms": 23.58,
  "p95_ms": 39.25,
  "max_ms": 54.35,
  "spent_cents": 120,
  "budget_cents": 500,
  "reserved_cents": 0,
  "trace_events": 120
}
```

Load test printed `load test passed`; CLI summary: `requests: 120 (cached: 0,
fallbacks: 0, errors: 0)`, `tokens: prompt 960 · completion 1080 · total 2040`,
`cost: 120 cents ($1.20)`, `outcomes: success=120`. A pytest concurrency test
also runs 40 threads reserving one cent against a 10-cent budget: exactly 10
succeed, spent is 10 cents, and reserved is 0.

## API

All responses carry `X-Request-ID`, `X-Content-Type-Options: nosniff`, and
`Cache-Control: no-store`. Chat responses add `X-ModelMux-Alias`,
`X-ModelMux-Provider`, `X-ModelMux-Model`, `X-ModelMux-Fallback`,
`X-ModelMux-Cache` (`hit`, `miss`, or `bypass`), and
`X-ModelMux-Cost-Cents`. Demo keys are public test credentials
(`mm_agent_build_demo`, `mm_agent_local_demo`, `mm_agent_probe_demo`,
`mm_admin_demo`); production must inject real secrets.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/healthz` | none | Liveness: status, service, version |
| `GET` | `/readyz` | none | Readiness: aliases, providers, model/identity counts, cache entries, trace events, circuit states |
| `GET` | `/metrics` | none | Prometheus text metrics |
| `GET` | `/v1/models` | agent or admin | OpenAI-style model list, scoped to the key's aliases |
| `POST` | `/v1/chat/completions` | agent | OpenAI-compatible chat completions, non-stream or `stream: true` SSE |
| `GET` | `/v1/usage` | agent or admin | Own daily budget ledger; admin may pass `?identity=<id>` or list all |
| `GET` | `/v1/requests/{id}` | agent or admin | Recent metadata-only trace record (agents see only their own) |

Errors use an OpenAI-style envelope plus the request id:

```json
{
  "error": {
    "message": "Daily budget exhausted for this API key.",
    "type": "billing_error",
    "param": null,
    "code": "budget_exceeded"
  },
  "request_id": "req_...",
  "budget": {
    "identity": "probe",
    "period": "2026-12-25",
    "budget_cents": 1,
    "spent_cents": 1,
    "reserved_cents": 0,
    "remaining_cents": 0
  }
}
```

### Demo routing table

| Alias | Ordered candidates (in/out cents per 1M tokens) | Default `max_tokens` |
|---|---|---|
| `coding` | `orbit/orbit-pro` (300/1500) → `tessera/tessera-reason` (500/2500) → `local/local-small` (0/0) | 256 |
| `fast` | `orbit/orbit-lite` (25/125) → `local/local-small` (0/0) | 128 |
| `reasoning` | `tessera/tessera-reason` (500/2500) → `orbit/orbit-pro` (300/1500) | 256 |
| `local` | `local/local-small` (0/0) | 128 |

| Identity | Key | Aliases | Daily budget |
|---|---|---|---|
| `builder` | `mm_agent_build_demo` | `coding`, `fast`, `reasoning` | 500 cents ($5.00) |
| `edge` | `mm_agent_local_demo` | `local` | 100 cents ($1.00) |
| `probe` | `mm_agent_probe_demo` | `fast` | 1 cent ($0.01) |
| `admin` | `mm_admin_demo` | all (models, usage, traces only) | n/a |

The default providers are deterministic fakes so tests, evals, CI, and the
live smoke need no API keys or network. Fake providers fail when a user
message contains `[[fail:<provider>]]` (`[[fail:orbit]]`,
`[[fail:tessera]]`, `[[fail:local]]`). The `openai` provider type in
`config/models.json` calls any OpenAI-compatible `/chat/completions` endpoint
through `httpx` with `api_key_env`; it is covered by unit tests with
`httpx.MockTransport`, not a live third-party provider.

### Try it by hand

With the container running on port `8000`:

```bash
# Primary route: coding → orbit/orbit-pro, 1 cent
curl -sS -X POST http://127.0.0.1:8000/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer mm_agent_build_demo' \
  -d '{"model":"coding","messages":[{"role":"user","content":"write a parser for csv"}],"temperature":0}'

# Same body with temperature 0 is served from the per-identity cache at 0 cents
curl -sS -X POST http://127.0.0.1:8000/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer mm_agent_build_demo' \
  -d '{"model":"coding","messages":[{"role":"user","content":"write a parser for csv"}],"temperature":0}'

# Force a fresh provider call with the bypass header
curl -sS -X POST http://127.0.0.1:8000/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -H 'X-ModelMux-No-Cache: 1' \
  -H 'Authorization: Bearer mm_agent_build_demo' \
  -d '{"model":"coding","messages":[{"role":"user","content":"write a parser for csv"}],"temperature":0}'

# Primary failure falls back along the alias route
curl -sS -X POST http://127.0.0.1:8000/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer mm_agent_build_demo' \
  -d '{"model":"fast","messages":[{"role":"user","content":"[[fail:orbit]] try the fallback"}],"temperature":0.5}'

# Streaming SSE with a final usage chunk
curl -sS -N -X POST http://127.0.0.1:8000/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer mm_agent_build_demo' \
  -d '{"model":"fast","messages":[{"role":"user","content":"hello"}],"stream":true}'

# Inspect your own daily ledger and a request trace
curl -sS http://127.0.0.1:8000/v1/usage \
  -H 'Authorization: Bearer mm_agent_build_demo'
curl -sS http://127.0.0.1:8000/v1/requests/req_... \
  -H 'Authorization: Bearer mm_agent_build_demo'
```

| Request | Expected |
|---|---|
| Call without `Authorization` | `401 unauthorized` (OpenAI envelope + `request_id`) |
| Edge key asks for `coding` | `403 model_scope_denied` |
| Edge key calls `GET /v1/models` | `200`, list contains only `local` |
| Unsupported parameter or non-string message content | `400 invalid_request` |
| Body over 64 KiB | `413 payload_too_large` |
| Exhaust the per-identity token bucket | `429 rate_limited` + `Retry-After` |
| `coding` with `temperature: 0` | `200`, `orbit/orbit-pro`, `cost_cents: 1` |
| Identical request again | `200`, `cached: true`, `cost_cents: 0`, `X-ModelMux-Cache: hit` |
| Same with `X-ModelMux-No-Cache: 1` | `200`, `cached: false`, `cost_cents: 1`, `X-ModelMux-Cache: bypass` |
| Message containing `[[fail:orbit]]` on `fast` | `200`, `local/local-small`, `attempts: 2`, `fallback_used: true`, `X-ModelMux-Fallback: true` |
| Probe key after its 1-cent budget is spent | `402 budget_exceeded` with `budget` snapshot |
| Probe or edge key calls `GET /v1/usage?identity=probe` | `403 admin_required`; admin key returns `200` |
| Three consecutive retryable provider failures | circuit opens for 30 s; subsequent calls skip it, then `503 all_providers_unavailable` if none remain |
| Unknown alias | `404 model_not_found` |
| Unexpected server error | `500 internal_error` (fail closed) |

## Configuration

| Environment variable | Default | Meaning |
|---|---|---|
| `MODELMUX_CONFIG` | `config/models.json` | Providers, model prices, and alias route table |
| `MODELMUX_API_KEYS` | demo map | JSON object: `{"identity":{"key":"...","aliases":["fast"],"budget_cents":10}}`; when set, demo keys are not accepted |
| `MODELMUX_ADMIN_KEY` | `mm_admin_demo` | Admin API key (must differ from every agent key) |
| `MODELMUX_TRACE_LOG` | `/app/var/traces.jsonl` (local: `var/traces.jsonl`) | Append-only metadata trace path |
| `MODELMUX_RATE_LIMIT_PER_MINUTE` | `60` | Token refill rate per identity (`0` disables limiting) |
| `MODELMUX_RATE_LIMIT_BURST` | `10` (Compose default `30`) | Token bucket capacity |
| `MODELMUX_PROVIDER_TIMEOUT_MS` | `10000` | Per-attempt provider timeout |
| `MODELMUX_CIRCUIT_FAILURE_THRESHOLD` | `3` | Consecutive retryable failures before opening a provider circuit |
| `MODELMUX_CIRCUIT_COOLDOWN_SECONDS` | `30` | Open-circuit cooldown before one half-open trial |
| `MODELMUX_CACHE_TTL_SECONDS` | `300` | Deterministic response cache TTL (`0` disables caching) |
| `MODELMUX_CACHE_MAX_ENTRIES` | `256` | Response cache LRU capacity |
| `MODELMUX_MAX_BODY_BYTES` | `65536` | Maximum request body |

When `MODELMUX_API_KEYS` is set, the demo agent keys are not accepted. Always
override `MODELMUX_ADMIN_KEY` as well; the two key sets must not share a value.
Provider secrets are read from the environment variable named by each `openai`
provider's `api_key_env`, never from the JSON config.

## Cost model

- Prices are integer cents per million tokens per model.
- Each call's cost is `ceil((prompt_tokens * input_price + completion_tokens *
  output_price) / 1_000_000)` in whole cents; free models cost 0.
- Token counts come from provider-reported usage when present, otherwise a
  deterministic ~4-chars/token estimate for offline fake providers.
- Before a provider call, `modelmux` reserves the worst-case cost of the
  alias's route using the most expensive candidate's input/output prices and
  `max_tokens` (or the largest candidate default). Concurrent requests are
  serialized on the reservation under a lock, so they cannot spend past the
  daily budget.
- On success the reservation is reconciled to actual cost; on failure or
  stream interruption it is released. Cache hits reserve nothing and cost 0.
- Budgets reset at UTC midnight. State is in-process; see the boundary below.

## Production boundary

`modelmux` is honest about what the single-container capstone does not solve:

- **In-memory state.** Daily budget ledgers, cache entries, circuit state,
  rate-limit buckets, and recent trace records live in the process. Run one
  uvicorn worker per container (as the Dockerfile does). Restarting resets
  budgets and cache; replicas do not share them. Production requires a
  transactional ledger (for example Postgres) for budgets and reservations, a
  shared cache and limiter (for example Redis), and shared circuit state, or
  sticky routing.
- **Trace sink.** The JSONL trace file is a local append-only metadata log with
  no shipped retention or rotation. Production should ship traces to a central
  log store with retention limits. `prompt_sha256` is a hash, not anonymization
  of the response or of provider-side logs; providers still see prompt text.
- **Prompt content in memory.** Prompts are validated, sent to the provider,
  and discarded; the response cache stores response text (not prompts) for
  `temperature: 0`, so treat the cache as sensitive data and scope and expire
  it accordingly (it is identity-scoped and bounded here).
- **Cache correctness.** Only non-streaming `temperature: 0` requests are
  cached, keyed by identity, alias, and the normalized request fields. This
  assumes a deterministic upstream for `temperature: 0`; providers that ignore
  the parameter or change models behind the same name can return stale answers
  until TTL expiry. `X-ModelMux-No-Cache` bypasses it.
- **Auth and transport.** One static key per identity, no key rotation, expiry,
  or per-key revocation API. TLS, mTLS, network policy, and WAF/edge rate
  limits belong to the platform. `--proxy-headers --forwarded-allow-ips=*`
  trusts proxy headers only because the container is expected behind a trusted
  proxy; restrict it otherwise.
- **Provider adapters.** Fake providers are for deterministic verification. The
  OpenAI-compatible HTTP adapter supports non-stream and SSE chat completions
  with bearer auth and usage parsing, and is unit-tested with a mock transport;
  verify it against your chosen live provider before relying on it. Tool calls
  are accepted and forwarded in requests, but the fake provider never emits
  tool-call deltas.
- **Metrics and health.** `/healthz`, `/readyz`, and `/metrics` are
  unauthenticated so orchestrators and Prometheus can scrape them; restrict
  them at the network layer in production. Metrics expose provider/model
  labels only, no identities or prompts.
- **Data.** `config/models.json` contains synthetic providers, aliases, and
  prices. Do not put real API keys or customer records in the repository.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `docker: command not found` | Install Docker; the pinned image is the supported path |
| `port is already allocated` | Publish another host port, for example `-p 18000:8000` |
| Container exits immediately | Check `docker logs <name>`; confirm the trace volume is writable by uid 10001 |
| `401 unauthorized` on a call | Check `Authorization: Bearer <key>`; if `MODELMUX_API_KEYS` is set, demo keys are rejected by design |
| `403 model_scope_denied` | The alias is outside the key's allowlist; use a key scoped to that alias or update config |
| `402 budget_exceeded` | The identity spent its daily cents; wait for UTC midnight or raise `budget_cents` in `MODELMUX_API_KEYS` |
| `429 rate_limited` during local testing | Wait for `Retry-After`, raise `MODELMUX_RATE_LIMIT_PER_MINUTE`, or set it to `0` for the load test only |
| Second identical call is not cached | Only non-streaming `temperature: 0` requests are cached; check `X-ModelMux-No-Cache`, `stream`, and that the body and alias match exactly |
| `503 all_providers_unavailable` after provider errors | A circuit is open for the 30 s cooldown; wait or restart the container, and inspect `/readyz` `circuits` |
| `503 all_providers_failed` | Every candidate was attempted and failed; inspect `attempts` in the trace and the provider error code |
| Trace file missing prompt text | Expected: traces store metadata and `prompt_sha256` only, never prompt content |
| Eval gate fails | Run `python -m evals.run_evals` for the failing case names; the report is written to `evals/report.json` |

## CI

The shared
[`.github/workflows/ci.yml`](https://github.com/vinaykagithapu/capstones/blob/main/.github/workflows/ci.yml)
has a `modelmux — tests · evals · live smoke · load` job that builds the image,
runs the 129 tests, runs the 15-case eval gate, runs the live smoke and CLI
route/summary checks, runs the 120-request load test with ledger and trace
verification, and smoke-tests the hardened Compose stack.

Verified run:
[51781132612](https://github.com/vinaykagithapu/capstones/actions/runs/51781132612)
on commit `220a1cd` — all five jobs in the shared workflow succeeded.

---

**Back to:** [AI Tools capstones](/docs/ai-tools/capstone/) ·
[AI Tools track overview](/docs/ai-tools/) ·
[modelmux overview](/docs/ai-tools/capstone/modelmux/) ·
[capstones repository](https://github.com/vinaykagithapu/capstones)
