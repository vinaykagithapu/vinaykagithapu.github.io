---
sidebar_position: 1
slug: /capstone
sidebar_label: Start here
title: The LLMOps Capstone
description: One complete, production-grade capstone project — support-agent — in seven stages from first run to load-balanced production, with verified tests, evals, auth, resilience, metrics, and load numbers.
---

# The LLMOps Capstone

One project. Seven stages. From a single customer question to a load-balanced
service with auth, rate limits, retries, a circuit breaker, traces, metrics,
and CI.

The capstone is **`support-agent`**, a customer-support LLM agent for a
fictional retailer. It answers questions about orders, delivery, refunds,
warranty, and policy — grounded in a small policy corpus, allowed to use a
fixed set of tools, and blocked or escalated whenever a request goes beyond
what the code permits. It is the running example from the
[LLMOps track](/docs/mlops/llmops/track-map/) turned into something you can
build, test, break, and run.

Everything lives in one repository:
[`vinaykagithapu/support-agent-capstone`](https://github.com/vinaykagithapu/support-agent-capstone).

<figure className="doc-map">
  <img
    src="/img/capstone/roadmap.svg"
    alt="Animated seven-stage roadmap for support-agent: Stage 1 Run it builds the pinned image and runs 46 tests and 29 evals; Stage 2 Ground it retrieves policy chunks with citations; Stage 3 Safe actions enforces the $200 refund cap in code with guardrails; Stage 4 Observe it writes JSONL traces, JSON access logs, Prometheus metrics, and feedback; Stage 5 Harden it adds API keys, rate limits, retries, a circuit breaker, and deterministic fallback; Stage 6 Scale it runs nginx and 3 stateless replicas at 162.6 requests per second; Stage 7 Ship it covers CI/CD, runbook, and production checklist. Footer records 46 tests passed, 29 of 29 evals, 6 orders, 8 policy chunks, and a 3-replica load test at 162.6 requests per second with p95 2.2 seconds."
  />
</figure>

## Start here: the seven stages

Each stage builds on the last. Do them in order the first time — every stage
ends with a working system, tests, and a verified command you can run.

<div className="stage-grid">

<a className="stage-card" href="/docs/capstone/stage-1-run-it/">
  <span className="stage-num">Stage 1 · basics</span>
  <span className="stage-title">Run it</span>
  <span className="stage-desc">Build the pinned Docker image, run 46 tests and the 29-case eval gate, ask a question, stream the answer, and read the first trace.</span>
  <span className="stage-more">Start Stage 1 →</span>
</a>

<a className="stage-card" href="/docs/capstone/stage-2-ground-it/">
  <span className="stage-num">Stage 2 · knowledge</span>
  <span className="stage-title">Ground it</span>
  <span className="stage-desc">How BM25 retrieval over 8 policy chunks works, why every claim carries a chunk citation, and how 29 golden cases guard the answers in CI.</span>
  <span className="stage-more">Start Stage 2 →</span>
</a>

<a className="stage-card" href="/docs/capstone/stage-3-safe-actions/">
  <span className="stage-num">Stage 3 · safety</span>
  <span className="stage-title">Make actions safe</span>
  <span className="stage-desc">Allowlisted tools, a $200 refund cap enforced in code, input injection blocks, PII redaction, output guards, and when the agent must escalate.</span>
  <span className="stage-more">Start Stage 3 →</span>
</a>

<a className="stage-card" href="/docs/capstone/stage-4-observe-it/">
  <span className="stage-num">Stage 4 · visibility</span>
  <span className="stage-title">Observe it</span>
  <span className="stage-desc">Replay a decision from JSONL traces, follow requests with IDs and structured logs, scrape Prometheus metrics, and close the loop with feedback.</span>
  <span className="stage-more">Start Stage 4 →</span>
</a>

<a className="stage-card" href="/docs/capstone/stage-5-harden-it/">
  <span className="stage-num">Stage 5 · reliability</span>
  <span className="stage-title">Harden it</span>
  <span className="stage-desc">API-key auth, per-client rate limits with 429 and Retry-After, timeouts and retries, a circuit breaker, and an honest deterministic fallback.</span>
  <span className="stage-more">Start Stage 5 →</span>
</a>

<a className="stage-card" href="/docs/capstone/stage-6-scale-it/">
  <span className="stage-num">Stage 6 · scale</span>
  <span className="stage-title">Scale it</span>
  <span className="stage-desc">Put nginx in front of 3 stateless replicas, run the load test, and read real throughput and latency numbers for 1 replica versus 3.</span>
  <span className="stage-more">Start Stage 6 →</span>
</a>

<a className="stage-card" href="/docs/capstone/stage-7-ship-it/">
  <span className="stage-num">Stage 7 · production</span>
  <span className="stage-title">Ship it</span>
  <span className="stage-desc">CI/CD gates, the full configuration reference, graceful shutdown, a runbook for the failures you will actually see, and a production checklist.</span>
  <span className="stage-more">Start Stage 7 →</span>
</a>

</div>

Also in this section: [all scenarios and use cases](/docs/capstone/scenarios/) and
[the verified environment](/docs/capstone/environment/).

## Verified at a glance

Every number on these pages came from a real run recorded on 2026-12-19. The
exact platform, image digest, package list, and outputs are in
[ENVIRONMENT.md](https://github.com/vinaykagithapu/support-agent-capstone/blob/main/ENVIRONMENT.md)
and on the [Environment page](/docs/capstone/environment/).

| Check | Verified result |
|---|---|
| Unit and integration tests | **46 passed** inside the pinned `python:3.13-slim` image |
| Eval gate (`evals/run_evals.py`) | **29/29 passed (100%)**, exits 1 on any regression |
| Offline operation | deterministic `fake` composer, no API key needed |
| Live HTTP smoke | order status, refund escalation, injection block, SSE stream, feedback, metrics |
| Auth and rate limit | 401 without key, 200 with key, 429 + `Retry-After` on the third call at 2 rpm |
| Provider outage | retries → deterministic fallback, `degraded: true`, circuit opens after threshold |
| 3 replicas behind nginx (0.5 CPU each) | **162.6 req/s**, 400/400 HTTP 200, p95 **2.2 s**, split 122–147 per replica |
| CI on GitHub Actions | workflow run success: tests, evals, live smoke, and 3-replica load test |

## What is in the repository

```text
support-agent-capstone/
├── app/
│   ├── agent.py        guard → plan → retrieve → act → compose → guard → trace
│   ├── planner.py      deterministic intent routing and tool plan
│   ├── retrieval.py    BM25 over data/policies.jsonl
│   ├── guardrails.py   injection guard, PII redaction, unsafe-promise guard
│   ├── tools.py        lookup_order, draft_refund (cap in code), escalate
│   ├── llm.py          offline fake composer + OpenAI-compatible composer
│   ├── resilience.py   timeout, retries, circuit breaker, fallback wrapper
│   ├── tracing.py      spans, JSONL trace sink, feedback writer
│   ├── metrics.py      Prometheus counters, latency histogram, uptime
│   ├── ratelimit.py    per-client token bucket
│   ├── server.py       FastAPI API, auth, streaming, access logs, probes
│   ├── config.py       environment-driven configuration
│   └── cli.py          terminal entry point (--demo, --json)
├── data/
│   ├── orders.json     6 orders, including one at the $200 refund cap
│   └── policies.jsonl  8 policy chunks for retrieval
├── evals/
│   ├── golden.jsonl    29 golden cases
│   └── run_evals.py    eval gate (exit 1 on regression, writes report.json)
├── tests/              46 tests across agent, tools, guardrails, retrieval, resilience, rate limit, and HTTP server
├── scripts/
│   ├── smoke.sh        end-to-end HTTP smoke test
│   └── load_test.py    async load test with latency percentiles and X-Served-By counts
├── deploy/
│   ├── nginx.conf      load balancer config with Docker DNS re-resolution
│   └── compose.bench.yml  optional 0.5 CPU cap for fair laptop benchmarks
├── Dockerfile          digest-pinned python:3.13-slim, non-root user
├── docker-compose.yml  agent + nginx + shared traces volume
├── Makefile            one command per stage
├── requirements.txt    frozen package list
├── ENVIRONMENT.md      exact platform, packages, outputs, load numbers
└── .github/workflows/ci.yml  tests, evals, smoke, 3-replica scale-load job
```

## How the project is built

- **The planner and tools decide what is true and what is allowed.** The model
  only turns evidence into prose. Swapping models changes wording, not
  behavior, so the evals keep holding.
- **Every safety rule lives in code, not in the prompt.** The refund cap is
  checked inside `draft_refund`; injection is blocked before planning; PII is
  redacted before storage and output.
- **Every request is observable.** One JSONL trace per request, one structured
  access log line, Prometheus counters, a latency histogram, and a feedback log
  linked by `trace_id`.
- **Every failure path is tested.** Attacks, over-cap refunds, missing
  evidence, bad payloads, auth misses, rate limits, provider timeouts, open
  circuits, and 500s all have assertions.
- **The service is stateless.** One image, one process per container, no
  session state in memory — scale out with `--scale agent=3`.

## Next

Open [Stage 1 — Run it](/docs/capstone/stage-1-run-it/) to build the image and
get your first answer.
