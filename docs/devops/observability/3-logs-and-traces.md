---
sidebar_position: 3
slug: logs-and-traces
title: Logs and Traces
description: Emit structured logs that correlate with traces, propagate context across services, sample without losing the interesting requests, and keep log volume from becoming the largest line item.
---

# Logs and Traces

Metrics tell you that `POST /checkout` got slower at 14:02. They cannot tell you that the payment provider returned a 502, that the client retried once, and that the retry added 340 milliseconds. Traces and logs do.

![A trace waterfall where two payment attempts consume 600 of 820 milliseconds, with a log line sharing the trace id](/img/devops/trace-waterfall.svg)

## Structured logs

A log line is an event, not a sentence for humans to parse with regex. Emit one JSON object per line:

```json
{
  "timestamp": "2026-11-30T14:02:11.482Z",
  "level": "warn",
  "service": "checkout-api",
  "env": "prod",
  "msg": "payment attempt failed",
  "trace_id": "4f2c9a1d8b7e4c60",
  "span_id": "a91f3c2d7e05b148",
  "route": "POST /checkout",
  "http_status": 502,
  "payment_provider": "payments.example",
  "attempt": 1,
  "duration_ms": 260,
  "retryable": true
}
```

The fields that make it useful:

| Field | Why |
|---|---|
| `timestamp` | RFC 3339 with milliseconds and timezone |
| `level` | `debug`, `info`, `warn`, `error` — used for routing and retention |
| `service` / `env` | Low-cardinality identity for filtering |
| `msg` | Stable, short, human-readable summary |
| `trace_id` / `span_id` | Joins the log to the trace |
| `route` | Template, not raw URL |
| `duration_ms` | Turns a log into a timing signal |

Use `error` for something a human must act on, `warn` for a degraded path that recovered, and `info` for lifecycle events. A service that logs every request at `info` with the full payload is both expensive and a privacy incident.

### Never log

- Passwords, tokens, API keys, session cookies
- Card numbers, CVVs, full bank details
- Full request or response bodies containing personal data
- Raw `Authorization` headers, even truncated
- Internal hostnames and IPs at `info` in a public-facing service

Redact at the logging boundary, not at the storage layer. Once the line is written, it is copied to backups and replicas.

## Trace context propagation

A trace is only useful if every hop continues it. The W3C `traceparent` header does that:

```text
traceparent: 00-4f2c9a1d8b7e4c60a1b2c3d4e5f60718-a91f3c2d7e05b148-01
```

- The HTTP client injects it on outbound requests.
- The server extracts it and starts child spans.
- Message producers attach it to the message; consumers continue the trace.
- Database and cache clients record spans with the query type, not the full statement.

With OpenTelemetry, most of this is automatic for common frameworks. What is not automatic is your business logic: the payment retry, the background worker, the queue consumer.

```sh
OTEL_SERVICE_NAME=checkout-api
OTEL_RESOURCE_ATTRIBUTES=deployment.environment=prod,service.version=1.9.0
OTEL_EXPORTER_OTLP_ENDPOINT=http://otel-collector.observability.svc:4318
OTEL_TRACES_SAMPLER=parentbased_always_on
```

`parentbased_*` matters: without it, each service makes an independent sampling decision and traces arrive with missing spans. The root service decides; children obey. `always_on` here means every trace reaches the collector, where tail sampling makes the keeping decision.

## Spans worth having

```text
POST /checkout                      820ms
├── authz.check                         22ms
├── db.query SELECT cart                28ms
├── db.query INSERT order               36ms
├── payment.charge                     600ms
│   ├── attempt 1                      260ms  status=502
│   └── attempt 2                      340ms  status=200
└── render                              14ms
```

| Span | Attributes that earn their place |
|---|---|
| **HTTP server** | `http.request.method`, `http.route`, `http.response.status_code` |
| **HTTP client** | `peer.service`, `server.address`, `http.response.status_code`, `retry.count` |
| **Database** | `db.system`, `db.operation.name`, `db.collection.name` — never the SQL text with values |
| **Messaging** | `messaging.system`, `messaging.destination.name`, `messaging.operation` |
| **Business** | `checkout.step`, `cart.items`, `payment.attempt` — bounded values only |

Avoid putting user ids, emails, or raw URLs in span attributes. Trace backends index attributes and inherit the same cardinality problem as metrics, with a shorter retention.

## Sampling

You cannot keep every trace at scale, and you do not need to:

| Policy | Keeps | Use |
|---|---|---|
| **Head sampling** | A fixed percentage decided at the root | Cheap, simple, misses rare failures |
| **Tail sampling** | Decisions after the trace completes | Keeps errors and slow traces; needs a collector |
| **Probabilistic** | A stable hash percentage | Baseline volume, comparable rates |

A good default: keep **100% of errors and slow requests**, plus 5–10% of the rest. That requires the SDK to send everything and the collector to decide, which is why the head sampler is `always_on`.

```yaml title="otel-collector/config.yaml"
receivers:
  otlp:
    protocols:
      grpc:
      http:

processors:
  memory_limiter:
    check_interval: 1s
    limit_percentage: 75
    spike_limit_percentage: 20
  tail_sampling:
    decision_wait: 10s
    policies:
      - name: errors
        type: status_code
        status_code:
          status_codes: [ERROR]
      - name: slow
        type: latency
        latency:
          threshold_ms: 500
      - name: baseline
        type: probabilistic
        probabilistic:
          sampling_percentage: 10
  batch: {}

exporters:
  otlphttp:
    endpoint: https://tempo.example.com

service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [memory_limiter, tail_sampling, batch]
      exporters: [otlphttp]
```

Tail sampling must see all spans of a trace, so route by `trace_id` to the same collector instance. A load balancer that distributes spans of one trace across collectors produces partial traces and wrong decisions.

Document the sampling rate. A chart that says "1,200 errors" when only 10% of traces are kept is off by an order of magnitude unless you divide by the rate.

## Storing and querying logs

For Kubernetes, Loki or a managed equivalent is common: cheap object storage, labels for routing, a query language over the body.

| Design choice | Recommendation |
|---|---|
| Labels | `service`, `env`, `level`, `namespace` only |
| Body | The full JSON event, parsed at query time |
| Retention | 7–14 days hot for application logs; longer for audit |
| Ingestion | Collector or agent, with backpressure |
| Access | Read-only for most engineers; audit queries on sensitive namespaces |

Do not put `trace_id`, `pod`, or `request_id` in Loki labels. They are high-cardinality and will explode the index. Put them in the JSON body and filter with a parser.

## Cost, honestly

Log volume usually grows faster than traffic because someone adds a debug line in a hot loop. Controls:

- Sample or drop `debug` in production; keep it available at runtime behind a flag.
- Log once per request at the edge, not once per internal function.
- Prefer metrics for anything you will graph; logs are for explanation.
- Set retention per stream, not globally.
- Review ingestion cost per service quarterly, with the bill attributed to the team.

A useful budget: telemetry cost should be a small, known percentage of infrastructure cost — not a line item discovered at the end of the quarter.

## Lab: follow one request

1. Add structured logging with `trace_id` and `span_id` to a small service.
2. Send a request through an ingress and a downstream dependency.
3. Find the trace; confirm the waterfall shows both services.
4. Break the downstream service so it returns 500 and retries once.
5. Confirm the trace contains both attempts and the error status.
6. Search logs by `trace_id` and reconstruct the same sequence.
7. Enable tail sampling; verify errors are kept and successful fast traces are sampled.

```sh
# Depending on your backend
curl -s "http://tempo:3200/api/traces/<trace_id>" | jq '.batches | length'
logcli query '{service="checkout-api"} |= "<trace_id>"'
```

## Checklist

- [ ] Logs are structured JSON with service, env, level, and message.
- [ ] Every log line that describes a request carries `trace_id` and `span_id`.
- [ ] Sensitive fields are redacted before the line is written.
- [ ] Trace context propagates over HTTP, queues, and background jobs.
- [ ] Sampling is parent-based at the root and tail-based at the collector.
- [ ] Errors and slow traces are always kept; sampling rates are documented.
- [ ] Log labels are low-cardinality; identifiers live in the body.
- [ ] Retention and ingestion cost are set per stream and reviewed.

Next: [turn signals into an SLO and an alert that deserves a page](/docs/devops/observability/slos-and-alerting).
