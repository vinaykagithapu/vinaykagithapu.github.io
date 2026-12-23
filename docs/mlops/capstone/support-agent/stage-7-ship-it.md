---
sidebar_position: 8
slug: /mlops/capstone/support-agent/stage-7-ship-it
title: "Stage 7 — Ship it"
description: The CI/CD gates, full configuration reference, production checklist, runbook, rollback, and key-rotation procedure that turn support-agent from a working service into an operable one.
---

<div className="stage-banner">
  <span className="stage-step">Stage 7 of 7 · production</span>
  <span>A service is shipped when someone else can operate it without you.</span>
</div>

# Stage 7 — Ship it

The agent works, is safe, is observable, survives a provider outage, and scales
behind a load balancer. The last stage is about the things that decide whether
it stays that way on a Tuesday at 3 a.m.: automated gates, configuration you can
read, a checklist you can audit, and a runbook someone else can follow.

<figure className="doc-map">
  <img
    src="/img/capstone/delivery-gates.svg"
    alt="Animated delivery flow for Stage 7. A change from a push, pull request, or manual dispatch enters the CI workflow, which runs offline with contents read permission and no secrets using the deterministic fake composer. Three jobs must pass: support-agent tests, evals, and live smoke with 46 tests and 29 of 29 evals; checkout-api tests and live smoke with 9 tests; and support-agent 3 replicas behind nginx plus a 120-request load test with a round-robin check and RATE_LIMIT_RPM set to 6000. All three jobs are success in verified run 50583560412 on commit 958d2b7. Lower panels list what is not in the gate — no real provider call and no hard throughput threshold on shared runners — and what operating the artifact means: digest-pinned base image, non-root user, readiness healthcheck, runbook, rollback, key rotation, and smoke after deploy."
  />
</figure>

## 1. The CI gates

`.github/workflows/ci.yml` runs on every push to `main`, every pull request, and
on demand. Three jobs:

| Job | What it does | Why it is a gate |
|---|---|---|
| `support-agent — tests · evals · live smoke` | Builds the image, runs pytest, runs the eval gate, starts the service, runs `scripts/smoke.sh` | Unit tests can pass while the container is broken; the live smoke proves the deployed artifact |
| `support-agent — 3 replicas behind nginx + load test` | Starts nginx plus three replicas, waits for `/readyz`, asserts traffic reaches at least two replicas, runs the smoke test through nginx, then a 120-request load test | The scaling story is tested, not just documented |
| `checkout-api — tests + live smoke` | Builds the DevOps capstone image, runs its 9 tests, starts the container, and runs its smoke script | The second project in the shared repository stays green in the same workflow |

The workflow uses `permissions: contents: read` and no secrets. Every check runs
offline against the deterministic composer, so a pull request from a fork costs
nothing and leaks nothing.

The verified run for the current `main` is
[50583560412](https://github.com/vinaykagithapu/capstones/actions/runs/50583560412):
all three jobs completed successfully after the repository was organized by
track folder. The run before the restructure was
[50580344983](https://github.com/vinaykagithapu/capstones/actions/runs/50580344983),
also green — which is the point of rerunning after a change instead of assuming.

The load-test job sets `RATE_LIMIT_RPM=6000`, because a CI load test from one IP
would otherwise hit the 429 path and measure the limiter instead of the service.

### What belongs in the gate, and what does not

In the gate:

- **Tests** for logic and failure paths.
- **Evals** for model and behavior drift. They exit non-zero, so they are a gate,
  not a dashboard.
- **A live smoke test** against the built container: health, readiness, a
  grounded answer, an escalation, a blocked injection, SSE, feedback, metrics.
- **A scale check** that proves the load balancer distributes traffic.

Not in the gate:

- **A real provider call.** It is slow, flaky, costs money, and needs a secret.
  Run it as a scheduled canary against staging instead.
- **A performance threshold on shared CI runners.** Runner CPU varies too much
  for a stable number; track throughput over time instead of failing on noise.

## 2. The configuration surface

Every knob is an environment variable, resolved in `app/config.py`. The
defaults run offline.

| Variable | Default | What it controls |
|---|---|---|
| `LLM_PROVIDER` | `fake` | `fake` (offline, deterministic) or `openai` (any OpenAI-compatible API) |
| `LLM_MODEL` | `fake-policy-v1` | Model name, also used for pricing lookup |
| `LLM_API_BASE` | — | Base URL for the provider; required when `LLM_PROVIDER=openai` |
| `LLM_API_KEY` | — | Bearer token for the provider |
| `LLM_TIMEOUT_S` | `20` | Hard deadline per provider call |
| `LLM_MAX_RETRIES` | `2` | Retries for transient provider failures |
| `LLM_BACKOFF_BASE_S` | `0.25` | Exponential backoff base: 0.25 s, 0.5 s, … |
| `LLM_FAILURE_THRESHOLD` | `5` | Consecutive failures before the circuit opens |
| `LLM_COOLDOWN_S` | `30` | Seconds the circuit stays open |
| `AGENT_API_KEYS` | — | Comma-separated keys; when set, `/ask`, `/ask/stream`, `/feedback` require `X-API-Key` |
| `RATE_LIMIT_RPM` | `60` | Per-key or per-IP requests per minute; `0` disables |
| `MAX_REFUND_CENTS` | `20000` | Hard refund cap enforced inside `draft_refund` |
| `REQUEST_BUDGET_USD` | `0.02` | Cost above this marks the trace `over_budget` |
| `TOP_K` | `3` | Policy chunks retrieved per request |
| `DATA_DIR` | `./data` | Orders and policy corpus location |
| `TRACE_DIR` | `./traces` | `traces.jsonl` and `feedback.jsonl` location |
| `PORT` | `8000` | Port uvicorn binds (used by compose) |

Three rules for changing these in production:

1. **Keys are secrets.** `AGENT_API_KEYS` and `LLM_API_KEY` come from your
   secret manager, not from a committed file. The repo has no `.env` with real
   values.
2. **Limits are policy.** `MAX_REFUND_CENTS` is a business decision. Change it
   with a review, because the evals and the order fixtures assume it.
3. **Timeouts are budgets.** `LLM_TIMEOUT_S × (LLM_MAX_RETRIES + 1)` is the worst
   case a request can spend waiting on the provider before the fallback runs.
   Keep that product below your own request timeout at the edge.

## 3. The production checklist

Before pointing real traffic at it:

**Access and money**

- [ ] `AGENT_API_KEYS` is set, stored in a secret manager, and rotated on a
      schedule.
- [ ] `/metrics` is reachable only from the monitoring network, or blocked at
      the edge.
- [ ] `MAX_REFUND_CENTS` matches the approved policy, and a human approver owns
      the above-cap queue.
- [ ] `REQUEST_BUDGET_USD` is set to a cost that would actually alarm you.

**Reliability**

- [ ] Readiness gates traffic on `/readyz`, not `/healthz`.
- [ ] More than one replica runs in more than one failure domain.
- [ ] The provider timeout, retry count, and breaker thresholds are set for your
      provider's real latency.
- [ ] Graceful shutdown drains longer than your slowest streaming answer.
- [ ] The fallback path has been exercised in staging, not just in tests.

**Data**

- [ ] Traces and feedback land on durable storage, not a container filesystem.
- [ ] Trace retention and access follow your privacy policy.
- [ ] Redaction is verified on a real question containing an email and a card
      number, including inside tool results.
- [ ] A backup or export path exists for `traces.jsonl` and `feedback.jsonl`.

**Operations**

- [ ] Dashboards show request rate, error rate, p95 latency, escalations,
      blocked requests, auth failures, fallbacks, and circuit opens.
- [ ] Alerts exist for error rate, p95 latency, fallback rate, and 401/429
      spikes.
- [ ] The runbook below is linked from the alert payloads.
- [ ] A rollback to the previous image is one command.

## 4. The runbook

Each row is a symptom you will actually see, the first thing to check, and the
usual cause.

| Symptom | Check first | Usual cause |
|---|---|---|
| `/readyz` fails or times out | `docker logs <container>`; `TRACE_DIR` permissions | Data or trace directory not readable/writable by uid 10001 |
| 401 spike | `auth_failures_total`, client key config | Rotated key not deployed, or a leaked key was revoked |
| 429 spike | `rate_limited_total`, `RATE_LIMIT_RPM` | One client over quota, or the limit is set for the wrong scale |
| p95 latency climbing, no errors | `llm.compose` span durations, provider status | Provider slow; retries are stacking |
| `fallbacks_total` increasing | `degraded` traces and `fallback_reason` | Provider errors or open circuit |
| `circuit_opens_total` increasing | Provider health, `LLM_FAILURE_THRESHOLD` | Sustained provider outage or too-aggressive threshold |
| Escalations spike | `escalate_reason` distribution | Retrieval gap (`no_evidence`), tool failure, or a safety event |
| Blocked spike | `guard.input` matches in traces | Injection attempt, or an over-broad pattern |
| 500s on `/ask` | Request id from the access log, then the trace | Unhandled exception; reproduce with the same question |
| Answers lose citations | `retrieve` span `chunks` and `scores` | Corpus changed, or the index failed to load |
| Trace file not growing | `TRACE_DIR`, volume mount, disk | Bind mount owned by root, or disk full |

### A worked incident

`fallbacks_total` is climbing and customers report slower answers.

1. **Scope it.** Read `/metrics`: if `requests_total` is steady and
   `fallbacks_total` is rising, the agent is up and the provider is not.
2. **Confirm the reason.** Pick a recent trace with `"degraded": true` and read
   `fallback_reason`. `provider_error:Timeout` points at latency;
   `circuit_open` means the breaker already tripped.
3. **Check the provider.** Status page, then a direct call from the same
   network. If the provider is down, the correct action is to wait — the agent is
   already answering from the deterministic fallback, and the answers are marked
   degraded.
4. **Decide.** If the fallback quality is acceptable for the duration, do
   nothing but communicate. If it is not, raise `LLM_TIMEOUT_S` (only if the
   provider is slow, not down) or fail over to a secondary provider base URL.
5. **Afterwards.** Add an eval case for any answer the fallback got wrong. The
   incident is only closed when the next one is cheaper.

## 5. Rollback and key rotation

Deploy by image tag, never by rebuilding in place:

```bash
docker build -t support-agent:1.0.1 .
docker tag support-agent:1.0.1 registry.example.com/support-agent:1.0.1
docker push registry.example.com/support-agent:1.0.1
# deploy 1.0.1, verify /readyz and the smoke test
```

Rollback is the previous tag:

```bash
docker tag registry.example.com/support-agent:1.0.0 registry.example.com/support-agent:current
# redeploy, then verify /readyz and one grounded answer
```

Key rotation, without downtime:

1. Add the new key alongside the old one:
   `AGENT_API_KEYS=old-key,new-key`.
2. Roll the deployment. Both keys are valid during the overlap.
3. Move clients to the new key and watch `auth_failures_total`.
4. Remove the old key and roll again.

The same overlap pattern works for `LLM_API_KEY`, except the provider issues the
second credential.

## 6. What "production-grade" means here

This capstone is small on purpose, and every production property is present in
a form you can read in an afternoon:

| Property | Where it lives |
|---|---|
| Grounded answers | BM25 retrieval, citations required, `no_evidence` escalates |
| Safe actions | Three allowlisted tools, refund cap in code, draft not pay |
| Input and output safety | Injection block, PII redaction, unsafe-promise guard |
| Observability | JSONL traces, JSON access logs, request ids, metrics, feedback |
| Reliability | Timeouts, retries, circuit breaker, deterministic fallback |
| Access control | API keys with constant-time comparison |
| Fair use | Per-client token bucket with `Retry-After` |
| Scalability | Stateless replicas behind nginx, measured |
| Operability | Probes, graceful shutdown, runbook, rollback, key rotation |
| Change safety | Tests, eval gate, live smoke, scale job in CI |

What it deliberately leaves out, and what you would add for a real deployment:

- **A real vector index** — swap `build_retriever()`; the interface is stable.
- **A shared rate-limit store** — Redis or an edge limiter for a global cap.
- **Durable trace storage** — ship JSONL to object storage or a tracing backend.
- **Autoscaling** — scale on RPS or p95 in Kubernetes instead of `--scale`.
- **Provider failover** — a second base URL and model behind the same wrapper.
- **Authn beyond API keys** — OAuth or mTLS for first-party clients.

Each of those is an extension of a boundary this project already has, which is
the point of building it in stages.

## The finished system

You started with `docker build` and one question. You now have:

- a grounded agent that cites policy and refuses to guess;
- tools with a business limit the model cannot override;
- traces, logs, metrics, and feedback that explain every answer;
- auth, rate limits, retries, a breaker, and an honest fallback;
- three replicas behind nginx at **162.6 req/s** with p95 **2.2 s**;
- CI that runs the tests, the evals, the live smoke, and the scale job.

That is the LLMOps loop: build it, ground it, constrain it, observe it,
harden it, scale it, and ship it so someone else can run it.

---

**Back to:** [Capstone overview](/docs/mlops/capstone/support-agent/) ·
[All scenarios](/docs/mlops/capstone/support-agent/scenarios/) ·
[Verified environment](/docs/mlops/capstone/support-agent/environment/)
