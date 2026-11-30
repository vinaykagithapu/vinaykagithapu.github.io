---
sidebar_position: 4
slug: slos-and-alerting
title: SLOs and Alerting
description: Define SLIs that reflect user experience, set an SLO and an error budget, and page on burn rate instead of static thresholds.
---

# SLOs and Alerting

A dashboard is not a promise. An SLO is: **99.9% of checkout requests succeed over a rolling 30 days.** It turns reliability into a number with a budget, and the budget decides how much risk the team may spend on releases.

![A 99.9 percent SLO leaves 43 minutes of budget in 30 days; multiwindow burn-rate alerts page fast and slow failures differently](/img/devops/error-budget.svg)

## SLI, SLO, SLA

| Term | Meaning | Example |
|---|---|---|
| **SLI** | A measured indicator | Proportion of `POST /checkout` requests that return non-5xx within 400ms |
| **SLO** | A target for the SLI over a window | 99.9% over 30 days |
| **SLA** | A contract with consequences | 99.5% or service credits |

The SLA should be looser than the SLO. The SLO is the internal engineering target; the SLA is the commercial promise. Paging at the SLA threshold means you have already breached the contract before anyone is notified.

## A good SLI is request-based

```text
availability SLI = good checkout requests / valid checkout requests
good             = HTTP status not 5xx
valid            = all requests, unless a documented 4xx class is excluded
```

Rules:

- **Measure at the edge**, where the user experiences the result — ingress or load balancer, not a random pod.
- **Count requests, not hosts.** Ten healthy nodes with one broken route is still an outage.
- **Decide how to treat 4xx.** Counting them as good inflates the score; excluding them from the denominator can hide a broken client. Pick one rule, document it, and use the same rule in the SLI and the alert query.
- **Use a rolling window.** Calendar months reset the budget and make December forget November.
- **One SLI per user journey.** Checkout success and checkout latency are separate objectives.

| SLI type | Good event | Typical target |
|---|---|---|
| Availability | Non-5xx response | 99.9% |
| Latency | Response under threshold | 99% under 400ms |
| Freshness | Data younger than N minutes | 99% under 5 minutes |
| Correctness | Sampled result matches expected | 99.99% |

## Budget math

| SLO | Allowed failure per 30 days |
|---|---|
| 99% | 7h 12m |
| 99.5% | 3h 36m |
| 99.9% | 43m 12s |
| 99.95% | 21m 36s |
| 99.99% | 4m 19s |

Each additional nine costs roughly ten times the engineering effort. Choose the target the users need, not the one that sounds impressive. A 99.99% target on a service with a single-region database is a fiction that will be ignored by the first incident.

## The error budget policy

An error budget is only useful if running out has a consequence. Write the policy down:

- **Budget healthy (> 50%)** — ship normally; canaries and reviews as usual.
- **Budget low (10–50%)** — require a second review for risky changes; prioritise reliability work.
- **Budget exhausted (< 10%)** — feature freeze until the burn is understood; only fixes and rollbacks ship.
- **Budget repeatedly exhausted** — the SLO, the architecture, or the team's workload is wrong. Revisit all three.

The policy is an agreement between engineering and product, not a threat. Its value is that it removes the argument during an incident about whether to keep shipping.

## Burn rate, not static thresholds

A static alert like "error rate > 1% for 5 minutes" fires for a harmless blip and misses a 0.2% leak that exhausts the month.

**Burn rate** normalises the current error rate by the rate the budget allows:

```text
burn rate = observed error rate / (1 − SLO)
```

For a 99.9% SLO, the allowed error rate is 0.1%. An observed 1.44% error rate is a burn rate of 14.4, which consumes 2% of the 30-day budget in one hour.

| Burn rate | Window | Budget consumed | Action |
|---|---|---|---|
| 14.4× | 1h | 2% | Page immediately |
| 6× | 6h | 5% | Page (slower failure) |
| 1× | 3d | 10% | Ticket, investigate next business day |

Pair a **long window** (is the trend real?) with a **short window** (is it still happening?) so the alert stops when the incident does.

```yaml title="prometheus/rules/checkout-slo.yaml"
groups:
  - name: checkout-slo
    rules:
      # 4xx count as good here; exclude documented codes from both sides if not.
      - record: slo:checkout_api:request_ratio_5m
        expr: |
          sum(rate(http_requests_total{service="checkout-api",code!~"5.."}[5m]))
          /
          sum(rate(http_requests_total{service="checkout-api"}[5m]))

      - record: slo:checkout_api:request_ratio_1h
        expr: |
          sum(rate(http_requests_total{service="checkout-api",code!~"5.."}[1h]))
          /
          sum(rate(http_requests_total{service="checkout-api"}[1h]))

      - alert: CheckoutApiErrorBudgetFastBurn
        expr: |
          (1 - slo:checkout_api:request_ratio_5m) / 0.001 > 14.4
          and
          (1 - slo:checkout_api:request_ratio_1h) / 0.001 > 14.4
        for: 2m
        labels:
          severity: page
          service: checkout-api
        annotations:
          summary: "checkout-api is burning 2% of its 30-day budget per hour"
          description: "Error ratio is {{ $value | humanizePercentage }} of the allowance; page the on-call."
          runbook_url: "https://runbooks.example.com/checkout/high-error-rate"
```

The latency SLI uses the histogram, not an average:

```promql
sum(rate(http_request_duration_seconds_bucket{service="checkout-api",le="0.4"}[5m]))
/
sum(rate(http_request_duration_seconds_count{service="checkout-api"}[5m]))
```

`for: 2m` suppresses single-scrape spikes without hiding a real outage. A one-minute total failure still pages after two minutes; a canary mistake that self-heals does not wake anyone.

## Alerts that deserve a page

| Alert on | Not on | Why |
|---|---|---|
| Error budget burn | A single 500 in the logs | Users feel the aggregate, not one event |
| Latency above objective | CPU above 70% | CPU may be high while users are fine |
| Saturation predicted to exhaust capacity | Memory usage at a point in time | Capacity is a trend, not a snapshot |
| Certificate expiring in 14 days | Certificate exists | The expiry is the failure |
| Backup age above 26 hours | Backup job ran | A successful job that wrote nothing is not a backup |

Every page must have:

- **An owner** — the team that can fix it, not a shared alias.
- **A runbook** — the first three checks, the dashboards, the rollback command.
- **A symptom statement** — what users experience, not which component is unhappy.
- **A severity** — page, ticket, or dashboard-only.
- **A silence policy** — with an expiry and a reason.

## Routing and fatigue

```yaml
route:
  receiver: platform-oncall
  group_by: [alertname, service]
  group_wait: 30s
  group_interval: 5m
  repeat_interval: 4h
  routes:
    - matchers: [severity="page", service="checkout-api"]
      receiver: checkout-oncall
    - matchers: [severity="ticket"]
      receiver: checkout-tickets
```

Alert fatigue is measurable: if more than a small fraction of pages are non-actionable, the on-call stops trusting the pager. Track pages per shift, acknowledgement time, and the percentage that resulted in no change. Fix the noisy alerts rather than asking people to be more tolerant.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| Alerting on CPU or memory alone | Pages for healthy services; misses user pain | Alert on SLI burn |
| Static error threshold | Blips page; slow leaks never do | Burn rate over multiple windows |
| SLO defined by the infrastructure team alone | It measures the wrong thing | Define with the product owner |
| Budget with no policy | The number is decorative | Written freeze rule |
| One alert per symptom per service | Alert storm during an outage | Group and inhibit |
| 4xx counted as failure | A scanner exhausts the budget | Define valid requests |
| No runbook | On-call starts from zero at 3 a.m. | Link one from every alert |
| Same alert for every environment | Dev noise trains people to ignore prod | Separate severity and routing |

## Lab: build and break an SLO

1. Define an availability SLI for a small service and record it for a week.
2. Compute the burn rate for a 99.9% target.
3. Create the fast-burn alert with a 5m/1h pair.
4. Inject 5xx errors at 20% for five minutes; confirm one page, not fifty.
5. Stop the errors; confirm the alert resolves when the short window clears.
6. Inject 0.5% errors for an hour; confirm the slow-burn rule (or the ticket route) catches it while the fast rule does not.
7. Write the error budget policy and test it on the next release decision.

```promql
(1 - slo:checkout_api:request_ratio_5m) / 0.001
```

## Checklist

- [ ] Each user journey has an SLI measured at the edge.
- [ ] 4xx handled as valid or excluded explicitly.
- [ ] The SLO target is justified by user need, not ambition.
- [ ] The error budget and its policy are written and agreed.
- [ ] Pages fire on multiwindow burn rate, not static thresholds.
- [ ] Every alert has an owner, a runbook, and a severity.
- [ ] Alerts are grouped and inhibited to prevent storms.
- [ ] Page volume and actionability are reviewed after incidents.

Next: [build dashboards and an on-call practice people trust](/docs/devops/observability/dashboards-and-on-call).
