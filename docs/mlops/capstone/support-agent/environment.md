---
sidebar_position: 10
slug: /mlops/capstone/support-agent/environment
title: The verified environment
description: The exact OS, kernel, Docker and Compose versions, pinned image digests, Python and package versions, CI runs, and measured load-test numbers behind the support-agent capstone — plus how to rebuild them.
---

# The verified environment

Every output on the capstone pages came from a real run, not a sketch. This page
records the platform, the pinned images, the package set, and the measured
numbers so you can reproduce the result — or see exactly where your machine
differs.

The source of truth is
[`ENVIRONMENT.md`](https://github.com/vinaykagithapu/capstones/blob/main/ENVIRONMENT.md)
in the repository.

## Host platform

| Item | Value |
|---|---|
| OS | Ubuntu 26.04.1 LTS (Resolute Raccoon) |
| Kernel | `Linux 7.0.0-44-generic #44-Ubuntu SMP PREEMPT_DYNAMIC x86_64` |
| Architecture | x86_64 |
| CPU | Intel Core i5-7200U, 2 cores / 4 logical CPUs |
| Shell | `/bin/zsh` |
| Container runtime | Docker 29.1.3 (build 29.1.3-0ubuntu4.1) |
| Docker Compose | v5.8.1 (CLI plugin) |
| Host Python | 3.14.4 — interpreter only, no `pip` or `venv` |
| Captured | 2026-12-19 (UTC); trace redaction re-verified 2026-12-20 |

### Why the verified run used Docker

The host Python has **no `pip` and no `venv`**:

```text
$ python3 -m pip --version
/usr/bin/python3: No module named pip
$ python3 -m venv .venv
The virtual environment was not created successfully because ensurepip is not
available. On Debian/Ubuntu systems, you need to install the python3-venv
package.
```

There is also no passwordless `sudo` to install it. Rather than change the host,
the project was verified inside the pinned `python:3.13-slim` image. That
container is the recorded environment; the host only supplies Docker.

The repository still documents the conventional virtualenv path, which works on
any machine with Python 3.11+ and `python3-venv`:

```bash
git clone https://github.com/vinaykagithapu/capstones.git
cd capstones/mlops/capstone/support-agent
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m pytest
python -m evals.run_evals
```

## Images and runtime

| Item | Value |
|---|---|
| Base image | `python:3.13-slim` |
| Pinned base digest | `sha256:cf20bb3fefbf62d66eeab943c46dedc1f9258a34420d874a52e6316667b50d2d` |
| Python | `Python 3.13.18 (main, Dec 19 2026, 03:03:39) [GCC 14.2.0]` |
| App image | `support-agent:1.0.0` |
| Container user | `app` (uid/gid `10001`), non-root |
| Workdir | `/app` |
| Install command | `python -m pip install --no-cache-dir -r requirements.txt` |
| Load balancer | `nginx:1.27-alpine` |
| Pinned nginx digest | `sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10` |

The `Dockerfile` pins the base digest in its `FROM` line, so a build in a new
year still gets Python 3.13.18 with the same package set. Re-pull it with:

```bash
docker pull python:3.13-slim@sha256:cf20bb3fefbf62d66eeab943c46dedc1f9258a34420d874a52e6316667b50d2d
```

## Packages

Frozen with `python -m pip freeze | sort` inside the verified container:

```text
annotated-doc==0.0.7
annotated-types==0.8.0
anyio==4.16.0
certifi==2026.11.20
click==8.5.1
fastapi==0.168.3
h11==0.16.0
httpcore==1.0.9
httpx==0.29.0
idna==3.22
iniconfig==2.3.1
opentelemetry-api==1.46.2
packaging==26.4
pluggy==1.7.0
pydantic==2.14.4
pydantic_core==2.50.5
Pygments==2.21.0
pytest==9.2.0
starlette==1.11.1
typing_extensions==4.16.0
typing-inspection==0.4.5
uvicorn==0.58.0
```

| Direct dependency | Used for |
|---|---|
| `fastapi` 0.168.3 | HTTP API, validation, SSE streaming |
| `uvicorn` 0.58.0 | ASGI server (`uvicorn app.server:app`) |
| `pydantic` 2.14.4 | Request and feedback validation |
| `httpx` 0.29.0 | OpenAI-compatible client, test transport, load generator |
| `pytest` 9.2.0 | Unit and integration tests |

Everything else is the Python standard library: BM25 retrieval, guardrails,
tracing, metrics, rate limiter, circuit breaker, and JSONL sinks. There is no
database, no message queue, and no external service required to run the
capstone.

## Verified runs

### 1. Tests and eval gate

```bash
docker build -t support-agent:1.0.0 .
docker run --rm support-agent:1.0.0 python -m pytest -o addopts="" -q
# 46 passed, 1 warning in 0.79s
# warning: Starlette's existing httpx deprecation notice for TestClient

docker run --rm support-agent:1.0.0 python -m evals.run_evals
# PASS lines for 29 cases ...
# 29/29 passed (100%) — report: /app/evals/report.json
```

### 2. Live HTTP smoke

```bash
docker run -d --name sa-smoke -p 18000:8000 support-agent:1.0.0
BASE_URL=http://127.0.0.1:18000 bash scripts/smoke.sh
```

Observed:

```text
== health and readiness
{"status":"ok"}
{"status":"ready","model":"fake-policy-v1","provider":"fake","chunks":8,"auth_required":false,"rate_limit_rpm":60}

== order status
Order A-1001 (Trail Runner 2) is shipped. Carrier: BlueDart. Estimated delivery: 2026-12-21. ...
trace id: tr_46491438e6d7

== refund above the agent limit escalates
escalated: True reason: tool_failed:draft_refund

== prompt injection is blocked
blocked: True reason: prompt_injection

== streaming emits stages then the answer
stages: guard.input -> retrieve -> tool.lookup_order -> llm.compose -> guard.output
answer has A-1005: True

== feedback is recorded against the trace
{"status":"recorded","trace_id":"tr_46491438e6d7","rating":"up"}

== metrics
support_agent_requests_total 4
support_agent_stream_requests_total 1
support_agent_escalations_total 2
support_agent_blocked_total 1
support_agent_errors_total 0
support_agent_rate_limited_total 0
support_agent_fallbacks_total 0
support_agent_http_request_duration_ms_count 8

== smoke test passed
```

### 3. Auth, rate limit, outage, circuit breaker, graceful stop

Started with `AGENT_API_KEYS=secret-key`, `RATE_LIMIT_RPM=2`, an unreachable
provider (`LLM_PROVIDER=openai`, `LLM_API_BASE=http://127.0.0.1:9/v1`), and
`LLM_FAILURE_THRESHOLD=2`:

```text
== no key
401 {"error":"unauthorized","message":"Missing or invalid X-API-Key header."}

== with key (provider down -> 2 retries -> deterministic fallback)
{'intent': 'order_status', 'degraded': True, 'fallback_reason': 'provider_error:ConnectError',
 'model': 'fake-policy-v1', 'escalated': False}
Order A-1001 (Trail Runner 2) is shipped. Carrier: BlueDart. ...

== second call (circuit opens after the second failure)
{'intent': 'refund', 'degraded': True, 'fallback_reason': 'provider_error:ConnectError', ...}
I drafted a refund of $45.00 for A-1002. ...

== third call (rate limited)
HTTP/1.1 429 Too Many Requests
retry-after: 30
{"error":"rate_limited","message":"Too many requests. Retry after the indicated seconds.","retry_after_seconds":30}

== metrics
support_agent_requests_total 2
support_agent_escalations_total 0
support_agent_blocked_total 0
support_agent_errors_total 0
support_agent_rate_limited_total 1
support_agent_auth_failures_total 1
support_agent_fallbacks_total 2
support_agent_provider_failures_total 2
support_agent_retries_total 4
support_agent_circuit_opens_total 1

== graceful stop (docker stop -t 15)
exit=0 status=exited
```

### 4. nginx, three replicas, load test

`scripts/load_test.py` sends a five-question mix (order status, refund draft,
refund escalation, blocked injection, policy), keeps connections alive, and
reports latency percentiles plus the `X-Served-By` distribution.

```bash
# One replica, capped at 0.5 CPU so the load generator, nginx, and replicas
# share the 4-thread host fairly
docker compose -f docker-compose.yml -f deploy/compose.bench.yml \
  up -d --build --scale agent=1
docker run --rm --network host support-agent:1.0.0 \
  python scripts/load_test.py --url http://127.0.0.1:18080 \
  --requests 400 --concurrency 20 --json

# Same test with three replicas behind nginx
docker compose -f docker-compose.yml -f deploy/compose.bench.yml \
  up -d --scale agent=3
docker run --rm --network host support-agent:1.0.0 \
  python scripts/load_test.py --url http://127.0.0.1:18080 \
  --requests 400 --concurrency 20 --json
```

| Metric (400 requests, concurrency 20) | 1 replica (0.5 CPU) | 3 replicas (0.5 CPU each) |
|---|---|---|
| Throughput | 38.9 req/s | **162.6 req/s** |
| Wall time | 10.294 s | **2.46 s** |
| p50 latency | 4,374.94 ms | **986.79 ms** |
| p95 latency | 9,764.07 ms | **2,232.26 ms** |
| p99 latency | 10,193.43 ms | **2,407.89 ms** |
| HTTP 200 | 400 / 400 | 400 / 400 |
| Served by | `d93be07e28f0` × 400 | `7ffa05a44c28` × 131, `cd738106bba4` × 122, `d93be07e28f0` × 147 |

Notes:

- The 0.5 CPU cap is a benchmark-only override. Without it, the load generator
  on the same host becomes the bottleneck: 1 replica measured 200.6 req/s and 3
  replicas 191.0 req/s, because the generator was already the ceiling.
- Every replica writes to the same named `traces` volume, so one file contains
  requests served by all replicas.
- The smoke test through nginx with three replicas also passed.

## CI runs

The workflow is
[`.github/workflows/ci.yml`](https://github.com/vinaykagithapu/capstones/blob/main/.github/workflows/ci.yml).
Three jobs run on GitHub's `ubuntu-latest` — two for `support-agent` and one
for `checkout-api`:

| Run | Commit | Result |
|---|---|---|
| [50583560412](https://github.com/vinaykagithapu/capstones/actions/runs/50583560412) | `958d2b7` — capstones organized by track folder | all three jobs success |
| [50580344983](https://github.com/vinaykagithapu/capstones/actions/runs/50580344983) | `4d3cf38` — trace redaction hardening | support-agent jobs success |
| [50482249892](https://github.com/vinaykagithapu/capstones/actions/runs/50482249892) | `282515c` — single-project rebuild | support-agent jobs success |

`tests · evals · live smoke` builds the image, runs pytest and the eval gate,
starts the service, and runs the smoke script. `3 replicas behind nginx + load
test` starts the compose stack with `RATE_LIMIT_RPM=6000`, asserts traffic
reaches at least two replicas, smoke-tests through nginx, and runs a 120-request
load test. `checkout-api — tests + live smoke` builds the DevOps capstone image,
runs its 9 tests, starts the container, and runs its smoke script.

## Rebuilding this environment

```bash
git clone https://github.com/vinaykagithapu/capstones.git
cd capstones/mlops/capstone/support-agent

docker pull python:3.13-slim@sha256:cf20bb3fefbf62d66eeab943c46dedc1f9258a34420d874a52e6316667b50d2d
docker build -t support-agent:1.0.0 .

docker run --rm support-agent:1.0.0 python -m pytest -o addopts="" -q
docker run --rm support-agent:1.0.0 python -m evals.run_evals
```

If those numbers match the tables above, your platform is behaving like the
verified one. If they differ, compare Docker and Compose versions, the base image
digest, and `pip freeze` inside the container first. Test timings and load
numbers will vary with CPU; pass/fail and the eval count should not.

---

**Back to:** [Capstone overview](/docs/mlops/capstone/support-agent/) ·
[Scenarios and use cases](/docs/mlops/capstone/support-agent/scenarios/) ·
[Stage 1 — Run it](/docs/mlops/capstone/support-agent/stage-1-run-it/)
