---
sidebar_position: 6
slug: /mlops/capstone/support-agent/stage-5-harden-it
title: "Stage 5 — Harden it"
description: Add API-key auth, per-client rate limits with 429 and Retry-After, provider timeouts and retries, a circuit breaker, a deterministic fallback, and graceful shutdown to support-agent.
---

<div className="stage-banner">
  <span className="stage-step">Stage 5 of 7 · reliability</span>
  <span>Assume the provider will fail and a client will misbehave. Decide what happens before it does.</span>
</div>

# Stage 5 — Harden it

The agent works when everything is healthy. Production is the other case. This
stage adds four controls and proves each one with a real failure:

1. **API keys** — only an authorized client can spend your model budget.
2. **Per-client rate limits** — one client cannot starve the rest.
3. **Timeouts, retries, and a circuit breaker** — a slow provider does not
   become a slow agent.
4. **A deterministic fallback** — when the provider is down, the agent still
   answers, and the answer says it is degraded.

<figure className="doc-map">
  <img
    src="/img/capstone/reliability-fallback.svg"
    alt="Reliability diagram: a question enters the ResilientLLM wrapper, which calls an OpenAI-compatible provider with a 20 second timeout, up to 2 retries, 0.25 then 0.5 second backoff, and a circuit breaker that opens after 5 failures for 30 seconds. While open, the provider is not called. After retries are exhausted, a deterministic FakeLLM composes a grounded answer marked degraded with fallback_reason provider_error or circuit_open. A verified outage run shows retries_total 4, provider_failures_total 2, circuit_opens_total 1, and fallbacks_total 2, while the order answer stays correct."
  />
</figure>

## 1. Require an API key

Set one or more comma-separated keys:

```bash
docker run -d --name sa-hardened -p 8000:8000 \
  -e AGENT_API_KEYS=secret-key \
  support-agent:1.0.0
```

Without a key:

```bash
curl -sS -i -X POST http://127.0.0.1:8000/ask \
  -H 'content-type: application/json' \
  -d '{"question":"Where is order A-1001?"}'
```

```text
HTTP/1.1 401 Unauthorized
www-authenticate: ApiKey
{"error":"unauthorized","message":"Missing or invalid X-API-Key header."}
```

With the key:

```bash
curl -sS -X POST http://127.0.0.1:8000/ask \
  -H 'content-type: application/json' \
  -H 'X-API-Key: secret-key' \
  -d '{"question":"Where is order A-1001?"}'
```

Keys are compared with `hmac.compare_digest`, so a wrong key does not leak
timing information. When `AGENT_API_KEYS` is empty, auth is disabled — that is
the default so the capstone runs offline with one command. **Set it for any
deployment reachable by someone else.**

`/healthz`, `/readyz`, and `/metrics` stay unauthenticated so orchestrators and
scrapers can reach them. If `/metrics` would expose business volume, block it at
the network edge or put it on an internal port.

## 2. Limit each client

`RATE_LIMIT_RPM` is a token bucket per API key (or per client IP when auth is
disabled). The bucket holds `rpm` tokens and refills at `rpm / 60` per second.

Start a container with a deliberately tiny limit:

```bash
docker run -d --name sa-limit -p 8001:8000 \
  -e RATE_LIMIT_RPM=2 \
  support-agent:1.0.0
```

Send three requests:

```bash
for i in 1 2 3; do
  curl -sS -o /dev/null -w "%{http_code}\n" -X POST http://127.0.0.1:8001/ask \
    -H 'content-type: application/json' \
    -d '{"question":"Where is order A-1001?"}'
done
```

```text
200
200
429
```

The third response carries the contract:

```text
HTTP/1.1 429 Too Many Requests
retry-after: 30
{"error":"rate_limited","message":"Too many requests. Retry after the indicated seconds.","retry_after_seconds":30}
```

Two tokens, a refill of `2/60` per second, and the client must wait 30 seconds
for the next token. `RATE_LIMIT_RPM=0` disables limiting.

**Honest limitation:** the bucket is in-process. With three replicas, each
replica enforces its own bucket, so the effective global limit is up to three
times the configured value. For a global cap, enforce it at the edge (nginx,
API gateway) or use a shared store such as Redis. The capstone keeps the local
limiter because it demonstrates the contract — `429` plus `Retry-After` — with
no external dependency. Stage 6 calls this out again.

## 3. Bound the provider call

`app/llm.py` gives the HTTP client a hard timeout (`LLM_TIMEOUT_S`, default 20
seconds). `app/resilience.py` wraps the OpenAI-compatible provider in:

| Control | Default | Behavior |
|---|---|---|
| Timeout | `20s` | A hung provider call is abandoned, not waited on forever |
| Retries | `2` | Up to three total attempts for transient failures |
| Backoff | `0.25s` | Waits 0.25s, then 0.5s (exponential, base configurable) |
| Failure threshold | `5` | Consecutive failed requests before the circuit opens |
| Cooldown | `30s` | How long the open circuit rejects before retrying the provider |

**Transient** means a timeout, connection error, HTTP 429, or HTTP 5xx. Those
retry. A validation error or a bad request does not: retrying it only wastes
time and money. The wrapper isolates every provider exception, so a provider
outage never crashes the request path.

When the retries are exhausted, or the circuit is open, the wrapper calls the
**deterministic fallback composer** (`FakeLLM`) with the same evidence and tool
results. The answer is still grounded and still cites chunks, but it is marked:

```json
{
  "model": "fake-policy-v1",
  "degraded": true,
  "fallback_reason": "provider_error:ConnectError"
}
```

The reason is either `provider_error:<ExceptionName>` or `circuit_open`. The
same fields land in the `llm.compose` span and the trace, and
`fallbacks_total` increments. **Degradation is visible, not silent.**

The circuit breaker does three things a retry loop alone cannot:

- It stops calling a provider that is already failing, so requests fail fast
  instead of waiting through every timeout.
- It opens only after repeated failures, so one blip does not trip it.
- It resets after the cooldown, and a successful call clears the failure count.

### Reproduce the outage

Point the provider at an unreachable port and lower the thresholds:

```bash
docker run -d --name sa-outage -p 8002:8000 \
  -e AGENT_API_KEYS=secret-key \
  -e RATE_LIMIT_RPM=2 \
  -e LLM_PROVIDER=openai \
  -e LLM_API_BASE=http://127.0.0.1:9/v1 \
  -e LLM_MODEL=gpt-4o-mini \
  -e LLM_MAX_RETRIES=2 \
  -e LLM_BACKOFF_BASE_S=0.02 \
  -e LLM_FAILURE_THRESHOLD=2 \
  -e LLM_COOLDOWN_S=30 \
  support-agent:1.0.0
```

First call, with the key:

```bash
curl -sS -X POST http://127.0.0.1:8002/ask \
  -H 'content-type: application/json' \
  -H 'X-API-Key: secret-key' \
  -d '{"question":"Where is order A-1001?"}'
```

Verified result:

```text
{'intent': 'order_status', 'degraded': True, 'fallback_reason': 'provider_error:ConnectError',
 'model': 'fake-policy-v1', 'escalated': False}
Order A-1001 (Trail Runner 2) is shipped. Carrier: BlueDart. …
```

The provider was down. The customer still got the correct order status, and the
response admits it came from the fallback.

Second call — the circuit opens after the configured threshold:

```text
{'intent': 'refund', 'degraded': True, 'fallback_reason': 'provider_error:ConnectError', ...}
I drafted a refund of $45.00 for A-1002. …
```

Third call — the rate limiter answers before the agent runs:

```text
HTTP/1.1 429 Too Many Requests
retry-after: 30
```

Metrics from that run:

```text
support_agent_requests_total 2
support_agent_rate_limited_total 1
support_agent_auth_failures_total 1
support_agent_fallbacks_total 2
support_agent_provider_failures_total 2
support_agent_retries_total 4
support_agent_circuit_opens_total 1
```

Read the retry math: two served requests, each with two retries, is four
retries. Each exhausted request increments `provider_failures`, so two
failures open the circuit at threshold 2. The next call would short-circuit with
`fallback_reason=circuit_open` and `attempts=0`; it never touches the provider.

## 4. Shut down gracefully

The container stops on `SIGTERM` (`STOPSIGNAL SIGTERM`) and uvicorn is given 10
seconds to finish in-flight work:

```bash
docker stop -t 15 sa-outage
docker inspect -f 'exit={{.State.ExitCode}} status={{.State.Status}}' sa-outage
```

```text
exit=0 status=exited
```

The log ends with the lifespan shutdown event:

```text
{"event": "shutdown", "service": "support-agent"}
```

Graceful shutdown matters behind a load balancer: a replica that exits cleanly
after draining lets nginx move traffic without cutting a streaming answer in
half.

## Configuration added in this stage

| Variable | Default | Meaning |
|---|---|---|
| `AGENT_API_KEYS` | empty | Comma-separated keys; when set, `/ask`, `/ask/stream`, `/feedback` require `X-API-Key` |
| `RATE_LIMIT_RPM` | `60` | Per-key/client requests per minute; `0` disables |
| `LLM_TIMEOUT_S` | `20` | Provider call timeout in seconds |
| `LLM_MAX_RETRIES` | `2` | Retries for transient provider failures |
| `LLM_BACKOFF_BASE_S` | `0.25` | Exponential backoff base: 0.25s, 0.5s, … |
| `LLM_FAILURE_THRESHOLD` | `5` | Consecutive failures before the circuit opens |
| `LLM_COOLDOWN_S` | `30` | Seconds the circuit stays open |

## What the tests cover

`tests/test_resilience.py` runs the wrapper with scripted providers and a fake
clock:

- transient failures retry with the exact backoff sequence, then succeed;
- persistent failures fall back and mark `degraded`, with the right reason and
  attempt count;
- non-transient errors are not retried;
- the circuit opens after the threshold, short-circuits without calling the
  provider (`attempts=0`), and recovers after the cooldown;
- the agent writes `degraded` and `fallback_reason` into the answer, the
  `llm.compose` span, and the trace.

`tests/test_ratelimit.py` covers burst, refill, and per-key isolation.
`tests/test_server.py` covers `401`, `429` with `Retry-After`, auth on feedback,
and the metrics counters. No network is required for any of them.

## What to carry into your own service

- **Authenticate the expensive endpoint.** An unauthenticated LLM endpoint is a
  billing incident waiting to happen.
- **Rate limit the client, not the process.** Keys or IPs, with a documented
  `Retry-After`.
- **Bound every network call.** Timeout first; retries only for transient
  failures.
- **Break the circuit.** Fast failure beats a queue of timeouts.
- **Fall back honestly.** A grounded deterministic answer marked `degraded` is
  better than a hang or a confident lie.
- **Drain on shutdown.** Let the load balancer move traffic before the process
  exits.

---

**Next:** [Stage 6 — Scale it →](/docs/mlops/capstone/support-agent/stage-6-scale-it/)
