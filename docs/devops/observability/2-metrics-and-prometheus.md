---
sidebar_position: 2
slug: metrics-and-prometheus
title: Metrics and Prometheus
description: Instrument checkout-api with counters and histograms, write PromQL that answers real questions, and keep cardinality and retention under control.
---

# Metrics and Prometheus

Prometheus scrapes numeric time series over HTTP and stores them with labels. That simple model is why it is the default for Kubernetes — and why an unbounded label can take down the monitoring system it was meant to protect.

This page instruments `checkout-api` so that module 6's canary queries and module 7's SLOs have real data behind them.

## The exposition format

A Prometheus client exposes metrics as text:

```text
# HELP http_requests_total Total HTTP requests handled.
# TYPE http_requests_total counter
http_requests_total{service="checkout-api",route="/checkout",method="POST",code="200"} 18432
http_requests_total{service="checkout-api",route="/checkout",method="POST",code="500"} 41

# HELP http_request_duration_seconds Request duration.
# TYPE http_request_duration_seconds histogram
http_request_duration_seconds_bucket{service="checkout-api",route="/checkout",le="0.1"} 15210
http_request_duration_seconds_bucket{service="checkout-api",route="/checkout",le="0.2"} 17890
http_request_duration_seconds_bucket{service="checkout-api",route="/checkout",le="0.4"} 18395
http_request_duration_seconds_bucket{service="checkout-api",route="/checkout",le="0.8"} 18460
http_request_duration_seconds_bucket{service="checkout-api",route="/checkout",le="+Inf"} 18473
http_request_duration_seconds_sum{service="checkout-api",route="/checkout"} 3122.4
http_request_duration_seconds_count{service="checkout-api",route="/checkout"} 18473
```

Two rules make this useful rather than decorative:

- **`route` is a template**, not a raw path. Use `/checkout/{id}`, never `/checkout/8f3c…`.
- **The histogram buckets bracket the SLO.** If the latency objective is 400ms, there must be a bucket at `0.4`; otherwise `histogram_quantile` interpolates across a wide gap and reports a number that cannot support the alert.

## Metric types

| Type | Behaviour | Use for | Example |
|---|---|---|---|
| **Counter** | Only increases (resets on restart) | Requests, errors, bytes sent | `http_requests_total` |
| **Gauge** | Goes up and down | Queue depth, replicas, temperature | `checkout_queue_depth` |
| **Histogram** | Buckets observations, emits `_bucket`, `_sum`, `_count` | Latency, request size | `http_request_duration_seconds` |
| **Summary** | Client-side quantiles | Rarely; cannot aggregate across pods | Avoid for services |

Histograms are the right default for latency because quantiles can be aggregated across replicas and recomputed for any window. Summaries cannot: averaging two p99 values is not a p99.

### Naming and units

- Suffix counters with `_total`.
- Use base units: `_seconds`, `_bytes`, `_meters`.
- Keep the metric name stable; put dimensions in labels.
- Do not encode the value in the name (`errors_500_total` becomes `code="500"`).

## PromQL for the questions you actually ask

### Is it failing?

```promql
sum(rate(http_requests_total{service="checkout-api",code=~"5.."}[5m]))
/
sum(rate(http_requests_total{service="checkout-api"}[5m]))
```

This treats 4xx as good. Decide deliberately: either count them as successful requests, or exclude the documented codes from both sides of the ratio — never from only one.

Always use `rate()` on counters over a window at least four scrape intervals long. A raw counter is meaningless; a rate over 30 seconds with a 30-second scrape is noise.

### How slow is it?

```promql
histogram_quantile(
  0.99,
  sum by (le) (
    rate(http_request_duration_seconds_bucket{service="checkout-api"}[5m])
  )
)
```

`sum by (le)` aggregates across pods correctly. Do **not** average per-pod p99 values; that is not a p99.

### Which route is responsible?

```promql
topk(5,
  sum by (route) (
    rate(http_requests_total{service="checkout-api",code=~"5.."}[5m])
  )
)
```

The `route` label turns "the API is failing" into "`POST /checkout` is failing".

### Is it saturated?

```promql
sum by (pod) (
  rate(container_cpu_usage_seconds_total{namespace="checkout",container="api"}[5m])
)
/
sum by (pod) (
  kube_pod_container_resource_limits{namespace="checkout",container="api",resource="cpu"}
)
```

Saturation is a leading indicator; errors are a lagging one. Both belong on the dashboard; only the symptom belongs in a page.

## Recording rules

Expensive queries should not run on every dashboard refresh or alert evaluation. Record them:

```yaml title="prometheus/rules/checkout.yaml"
groups:
  - name: checkout-sli
    interval: 30s
    rules:
      - record: slo:checkout_api:request_ratio_5m
        expr: |
          sum(rate(http_requests_total{service="checkout-api",code!~"5.."}[5m]))
          /
          sum(rate(http_requests_total{service="checkout-api"}[5m]))

      - record: slo:checkout_api:latency_ratio_5m
        expr: |
          sum(rate(http_request_duration_seconds_bucket{service="checkout-api",le="0.4"}[5m]))
          /
          sum(rate(http_request_duration_seconds_count{service="checkout-api"}[5m]))

      - record: slo:checkout_api:error_ratio_5m
        expr: 1 - slo:checkout_api:request_ratio_5m
```

Naming recorded series with a `level:metric:operation` convention makes it obvious that these are derived, not scraped.

## Scrape configuration

In Kubernetes, use a `ServiceMonitor` or `PodMonitor` rather than editing `prometheus.yml`:

```yaml title="k8s/monitoring/checkout-servicemonitor.yaml"
apiVersion: monitoring.coreos.com/v1
kind: ServiceMonitor
metadata:
  name: checkout-api
  namespace: monitoring
spec:
  namespaceSelector:
    matchNames: [checkout]
  selector:
    matchLabels:
      app.kubernetes.io/name: checkout-api
  endpoints:
    - port: http
      path: /metrics
      interval: 15s
      scrapeTimeout: 10s
```

The metrics endpoint is internal. Do not expose `/metrics` through the public ingress; it leaks route names, versions, and sometimes environment details.

| Setting | Guidance |
|---|---|
| `interval` | 15–30s for services; 60s for slow-changing infrastructure |
| `scrapeTimeout` | Less than the interval, with room for a slow response |
| Retention | 15–30 days locally; remote-write longer aggregates |
| Remote write | Send a reduced series set, not everything |
| HA | Two Prometheus replicas, deduplicated at query time |

## Cardinality control

Prometheus memory scales with active series. A single bad label can multiply the series count by the number of users.

| Symptom | Cause | Fix |
|---|---|---|
| Memory climbing after a release | New high-cardinality label | Remove or hash the label |
| `too many samples` ingestion errors | Series explosion | Relabel, drop, or aggregate at scrape |
| Slow dashboards | Expensive queries over raw series | Recording rules |
| Missing metrics | Scrape target down | Check `up`, service monitor selector, network policy |

Use `prometheus_tsdb_head_series` to watch the total, and a relabel rule to drop known-noisy targets before ingestion rather than after.

## Lab: instrument and query

1. Run `kube-prometheus-stack` in a kind cluster.
2. Add a `/metrics` endpoint to a small HTTP service with:
   - a counter labelled by route template and status class
   - a histogram with buckets at 50ms, 100ms, 200ms, 400ms, 800ms
3. Generate traffic, including some 500s and a slow endpoint.
4. Query error ratio, p99, and top routes by error rate.
5. Add a recording rule and confirm the derived series appears.
6. Add a label with a random value and watch `prometheus_tsdb_head_series` climb. Remove it.

```promql
sum by (route) (rate(http_requests_total{service="checkout-api"}[5m]))
histogram_quantile(0.99, sum by (le) (rate(http_request_duration_seconds_bucket{service="checkout-api"}[5m])))
```

## Checklist

- [ ] Every service exposes a request counter labelled by route template and status.
- [ ] Latency is a histogram with a bucket at the SLO threshold.
- [ ] Metrics carry `service` and environment; no user or request identifiers.
- [ ] `/metrics` is reachable only inside the cluster.
- [ ] Alerting and dashboard queries use recording rules where they are expensive.
- [ ] Scrape interval, timeout, and retention are deliberate.
- [ ] Cardinality is monitored, and a relabel policy drops known noise.
- [ ] The canary analysis from module 6 can run against these series unchanged.

Next: [add logs and traces that explain the numbers](/docs/devops/observability/logs-and-traces).
