---
sidebar_position: 1
slug: why-observability
title: Why Observability
description: Monitoring answers questions you thought to ask. Observability lets you answer new ones — with metrics, logs, and traces that share identity and stay affordable.
---

# Why Observability

Module 6 ended with a canary that aborts when the error rate crosses a threshold. That only works if the error rate exists, is labelled correctly, and is trustworthy. Observability is the discipline that makes those numbers real.

The distinction that matters:

- **Monitoring** asks whether known things are within known limits. CPU below 80%, the site responds, the disk has space.
- **Observability** lets you ask questions you did not anticipate. Why is checkout slow only for one payment method, only in one zone, only after a deploy?

You need both. Monitoring pages you; observability tells you what to do next.

![A checkout request through ingress, API, Postgres, and a payment provider, with metrics, traces, and logs answering different questions](/img/devops/observability-signals.svg)

## Three signals, three jobs

| Signal | Shape | Answers | Cost driver |
|---|---|---|---|
| **Metrics** | Numbers aggregated over time | Is it broken? How bad? Since when? | Active series and retention |
| **Traces** | Timed spans for one request | Where did the time go? Which call failed? | Spans sampled and retained |
| **Logs** | Discrete events with context | What exactly happened in that span? | Volume ingested and indexed |

The failure mode is treating them as interchangeable. A dashboard of logs is expensive and slow. A trace with no metrics has no denominator. Metrics alone tell you a dependency is slow but not which retry caused it.

The workflow is a funnel:

```text
alert: p99 latency above SLO          → metrics
  which requests? which route?        → metrics, split by route
  where is the time spent?            → one slow trace
  why did that span fail?             → logs for that trace id
```

Each step narrows the search. If a step cannot be answered, that is the instrumentation gap to fix — not a reason to read more dashboards.

## Instrument the request, not the host

Host metrics (CPU, memory, disk) describe capacity. They do not describe whether users can check out. Start from the request and work outward:

| Layer | Signal | Example |
|---|---|---|
| **User** | Success rate, latency, saturation | Checkout success, p99, queue depth |
| **Service** | RED: rate, errors, duration | `http_requests_total`, `http_request_duration_seconds` |
| **Dependency** | Client-side latency and error rate | Payment API calls, database queries |
| **Runtime** | Saturation and restarts | CPU vs limit, memory, GC pauses, OOM kills |
| **Host** | USE: utilisation, saturation, errors | Node CPU, disk I/O, network drops |

The **RED** method fits request-driven services like `checkout-api`. **USE** fits resources. The **four golden signals** — latency, traffic, errors, saturation — are a useful merge of the two when you are deciding what belongs on the first dashboard.

A dependency is only observable from your side if you instrument the call you make to it. The payment provider's dashboard is not your evidence at 3 a.m.

## One identity across signals

The single highest-value instrumentation decision is correlation. Every log line and span should carry:

- `trace_id` — the request, generated at the edge or accepted from the caller
- `span_id` — the unit of work
- `service` — a stable, low-cardinality name
- `deployment.environment` — dev, staging, prod

With those, a trace links to its logs, and a log links back to its trace. Without them, correlation is a timestamp guess across machines with skewed clocks.

Metrics cannot carry a trace id — that would be unbounded cardinality. They carry `service`, `route`, `method`, and `status_class`, and the trace id goes in the exemplar attached to a histogram bucket. That is how a latency spike on a graph leads to one slow request.

## Cardinality is the budget

Every unique label combination is a time series. A label with unbounded values is a memory leak with a bill attached.

| Bad label | Why | Better |
|---|---|---|
| `user_id` | Millions of series | Log field, not a metric label |
| `request_id` / `trace_id` | Unique per request | Exemplar or log field |
| Raw URL `/checkout/8f3c…` | Unique per resource | Route template `/checkout/{id}` |
| `error_message` | High cardinality, attacker-controlled | `error_type` enum |
| `pod_name` on a high-traffic service | Churns every deploy | Aggregate by service; keep pods for debugging only |

A useful test: if you cannot list the possible values on a whiteboard, it does not belong in a metric label.

## Telemetry is code

Instrumentation ships with the service, so it gets the same treatment:

- **Reviewed.** A new label or log field is a schema change with cost implications.
- **Tested.** A unit test can assert that a request increments the counter and records a duration.
- **Versioned.** Semantic convention versions and OTel SDK versions are pinned.
- **Owned.** The service team owns its dashboards and alerts, not only the platform team.

The OpenTelemetry SDK and OTLP protocol keep this portable. You can change backends without rewriting every call site — which is the difference between instrumentation and vendor lock-in.

## What good looks like

For `checkout-api`:

- A request produces one trace with spans for auth, database, payment, and rendering.
- Metrics exist per route and status class, with a histogram whose buckets resolve the SLO threshold.
- Logs are structured, redacted, and carry the trace id.
- A dashboard answers "is checkout healthy?" in under ten seconds.
- An alert fires on user-visible symptoms, links to a runbook, and has an owner.
- The canary in module 6 can compute success rate and p99 from these signals without a custom exporter.

## Lab: find the gap

Take a service you run and answer:

1. Can you state its error rate over the last hour without opening a terminal?
2. Can you find one slow request and see which dependency consumed the time?
3. Can you connect an error log to the request that produced it?
4. Which metric has the highest number of active series, and why?
5. If a user says "checkout is slow", what is your first query?

Every "no" is an instrumentation task for the next page.

## Checklist

- [ ] Monitoring covers known failure modes; observability work is planned for the unknown.
- [ ] Requests are instrumented before hosts.
- [ ] Metrics, logs, and traces share `service`, environment, and trace identity.
- [ ] Metric labels are bounded; high-cardinality values live in logs or exemplars.
- [ ] Instrumentation is reviewed, tested, and versioned like application code.
- [ ] Telemetry uses an open protocol (OTLP) rather than a proprietary agent API.
- [ ] Each service has an owner for its dashboards and alerts.

Next: [collect metrics that can actually alert](/docs/devops/observability/metrics-and-prometheus).
