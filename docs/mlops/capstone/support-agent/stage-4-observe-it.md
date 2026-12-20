---
sidebar_position: 5
slug: /mlops/capstone/support-agent/stage-4-observe-it
title: "Stage 4 — Observe it"
description: Replay a support-agent decision from JSONL traces, follow requests with IDs and structured logs, scrape Prometheus metrics, and close the loop with redacted feedback.
---

<div className="stage-banner">
  <span className="stage-step">Stage 4 of 7 · visibility</span>
  <span>If you cannot replay a decision, you cannot operate the agent.</span>
</div>

# Stage 4 — Observe it

An agent that gives a wrong answer is a support problem. An agent that gives a
wrong answer and leaves no record is an operational crisis. This stage adds the
three records that make the system debuggable:

- **Traces** — one JSON object per request, with every span, citation, tool
  call, cost, and degraded flag.
- **Logs** — one structured JSON line per HTTP request, with a request id and
  the replica that served it.
- **Metrics** — Prometheus counters, a latency histogram, an in-flight gauge,
  uptime, and provider reliability counters.
- **Feedback** — thumbs up/down linked to the trace id, with comments redacted.

<figure className="doc-map">
  <img
    src="/img/capstone/architecture.svg"
    alt="Architecture diagram: client to nginx to a stateless FastAPI agent replica with API-key auth, per-client rate limiting, request IDs, and JSON access logs. The request pipeline runs guard input, plan, retrieve BM25 over 8 chunks, tools with the $200 refund cap in code, resilient LLM compose, guard output, and answer. Every request writes a JSONL trace and feedback links to a trace id; Prometheus metrics and structured JSON access logs go to stdout."
  />
</figure>

## Start the service and make one request

```bash
docker run -d --name sa-observe -p 8000:8000 support-agent:1.0.0
```

```bash
curl -sS -X POST http://127.0.0.1:8000/ask \
  -H 'content-type: application/json' \
  -d '{"question":"Where is order A-1001?"}'
```

The response includes `trace_id`. Every answer does, including escalations and
blocked requests.

## Read the trace

Each request appends one line to `/app/traces/traces.jsonl`. Read the last one
from inside the container:

```bash
docker exec sa-observe tail -1 /app/traces/traces.jsonl | python3 -m json.tool
```

```json
{
  "trace_id": "tr_bb516d8d050e",
  "question": "Where is order A-1001?",
  "duration_ms": 0.35,
  "intent": "order_status",
  "escalated": false,
  "citations": ["delivery-tracking", "cancellation-window", "refunds-standard"],
  "tools": ["lookup_order"],
  "cost_usd": 0.0,
  "over_budget": false,
  "degraded": false,
  "fallback_reason": "",
  "model": "fake-policy-v1"
}
```

The `spans` array holds the step-by-step record:

| Span | Attributes worth reading |
|---|---|
| `guard.input` | `ok`, `reason`, injection `matches` |
| `retrieve` | `k`, returned `chunks`, BM25 `scores` |
| `tool.lookup_order` | `args`, `ok`, `result` (PII redacted) |
| `llm.compose` | `model`, token counts, `cost_usd`, `attempts`, `degraded`, `fallback_reason` |
| `guard.output` | `ok`, `reason`, unsafe-promise `matches` |

Two details make this a production record rather than a debug print:

- **The question and every string in the record are redacted on write.** Run the
  same request with an email and a card number in the question, and the stored
  question says `[email]` and `[card]`; the order row inside the tool span shows
  `"customer": "[email]"` instead of the address.
- **The record is append-only JSONL.** One line per request, safe to tail, ship,
  and replay. No schema migration is needed to add a span attribute.

When a customer disputes an answer, this is the record you replay. You can see
whether retrieval picked the wrong chunk, the planner chose the wrong tool, the
tool failed, or the composer ignored the evidence.

## Read the access log

The service disables uvicorn's default access log and writes its own JSON line
to stdout:

```bash
docker logs sa-observe | tail -3
```

```text
{"duration_ms": 2.59, "event": "request", "method": "POST", "path": "/ask", "request_id": "req_43def7eef2a3", "served_by": "d45c4e0737a7", "status": 200}
{"duration_ms": 1.23, "event": "request", "method": "POST", "path": "/ask/stream", "request_id": "req_657bdd03f7e6", "served_by": "d45c4e0737a7", "status": 200}
{"duration_ms": 1.43, "event": "request", "method": "POST", "path": "/ask", "request_id": "req_06a5f4a50bab", "served_by": "d45c4e0737a7", "status": 200}
```

Every response also carries `X-Request-ID` and `X-Served-By`. Send your own
request id to correlate the log with an upstream system:

```bash
curl -sS -D - -o /dev/null -X POST http://127.0.0.1:8000/ask \
  -H 'content-type: application/json' \
  -H 'X-Request-ID: req_checkout_42' \
  -d '{"question":"Where is order A-1001?"}' | grep -i x-request-id
```

```text
x-request-id: req_checkout_42
```

That id appears in the access log, and the feedback record stores the request id
of the feedback call, so one id spans the edge, the service, and the feedback
loop.

## Record feedback

Feedback is a first-class endpoint, not a spreadsheet:

```bash
curl -sS -X POST http://127.0.0.1:8000/feedback \
  -H 'content-type: application/json' \
  -d '{"trace_id":"tr_bb516d8d050e","rating":"down","comment":"It emailed maya@example.com by mistake"}'
```

```json
{"status":"recorded","trace_id":"tr_bb516d8d050e","rating":"down"}
```

```bash
docker exec sa-observe cat /app/traces/feedback.jsonl
```

```json
{"comment": "It emailed [email] by mistake", "rating": "down", "received_at": "2026-12-20T04:23:21+00:00", "request_id": "req_86f0d8f04ac4", "trace_id": "tr_bb516d8d050e"}
```

The comment is redacted on write, the record is linked to the trace and the
request, and the endpoint returns `201`. Validation is explicit: a missing
`trace_id`, a rating other than `up` or `down`, or a comment over 500 characters
returns `422` before anything is stored.

Feedback is how the eval set grows. A cluster of `down` ratings on
`refund-no-amount` is a candidate for a new golden case, not an argument about
vibes.

## Scrape metrics

```bash
curl -sS http://127.0.0.1:8000/metrics
```

Counters after one ask, one probe, and one feedback request:

```text
support_agent_requests_total 1
support_agent_stream_requests_total 0
support_agent_escalations_total 0
support_agent_blocked_total 0
support_agent_errors_total 0
support_agent_rate_limited_total 0
support_agent_auth_failures_total 0
support_agent_fallbacks_total 0
```

The latency histogram and gauges:

```text
support_agent_http_request_duration_ms_bucket{le="5"} 3
...
support_agent_http_request_duration_ms_bucket{le="+Inf"} 3
support_agent_http_request_duration_ms_sum 5.87
support_agent_http_request_duration_ms_count 3
support_agent_requests_in_flight 1
support_agent_uptime_seconds 0.674
```

Read the numbers carefully:

- `requests_total` counts **ask** requests only (1). The histogram counts **all**
  HTTP requests (3: health probe, ask, feedback), so the two differ by design.
- `requests_in_flight` is 1 because the `/metrics` request itself is in flight.
- Buckets are cumulative Prometheus buckets in milliseconds, with `+Inf` as the
  total count.

The counters are the alerting surface:

| Metric | Alert when | Likely cause |
|---|---|---|
| `support_agent_errors_total` | increases | Unhandled exception; read the request id in the log |
| `support_agent_escalations_total` | spikes | Retrieval gap, tool failure, or a safety event |
| `support_agent_blocked_total` | spikes | Injection attempts or an over-broad guardrail |
| `support_agent_rate_limited_total` | sustained | A client is over quota, or the limit is too low |
| `support_agent_auth_failures_total` | sustained | A broken client or a credential leak attempt |
| `support_agent_fallbacks_total` | any increase | Provider degradation; inspect `degraded` traces |
| `support_agent_provider_failures_total` | increases | Timeouts or provider errors |
| `support_agent_circuit_opens_total` | increases | The breaker tripped; check provider health |

The last three appear when the resilient wrapper is active (Stage 5).

## The three records together

| Question | Record |
|---|---|
| Which replica served this? | `X-Served-By` and the access log |
| Which request was it? | `X-Request-ID`, the access log, feedback record |
| Why did the agent answer that? | `traces.jsonl` spans and attributes |
| Was the customer happy? | `feedback.jsonl`, linked by `trace_id` |
| Is the service healthy right now? | `/healthz`, `/readyz`, `/metrics` |
| Is it getting worse? | Counters and the latency histogram over time |

A trace without metrics tells you what happened once. Metrics without traces
tell you something is wrong but not why. You need both, plus a feedback signal
that points at the trace.

## Storage notes

- The image runs as uid 10001 and owns `/app/traces`. Docker named volumes
  inherit that ownership, which is why `docker-compose.yml` uses a named
  `traces` volume.
- If you bind-mount a host directory instead, make it writable by uid 10001
  (`chown -R 10001:10001 ./traces`). A root-owned bind mount makes trace writes
  fail and turns every request into a 500 — a real failure mode worth knowing.
- Traces contain tool results, so redaction is not optional. The reference
  implementation redacts every string recursively on write; keep that property
  if you change the record shape.

Stop the container when you are done:

```bash
docker rm -f sa-observe
```

---

**Next:** [Stage 5 — Harden it →](/docs/mlops/capstone/support-agent/stage-5-harden-it/)
