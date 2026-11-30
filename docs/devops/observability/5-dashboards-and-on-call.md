---
sidebar_position: 5
slug: dashboards-and-on-call
title: Dashboards and On-Call
description: Design a dashboard that answers "is checkout healthy?" in ten seconds, wire alerts to runbooks, and run an on-call rotation that people can sustain.
---

# Dashboards and On-Call

A dashboard that nobody reads during an incident is decoration. An on-call rotation that pages for things nobody can fix is a resignation letter with extra steps. Both are designed, not accumulated.

This page assembles the signals from the previous three into an operating picture, then sets the human process around it.

## One dashboard per question

Do not build a wall of every metric. Build layers:

| Dashboard | Question | Audience | Refresh |
|---|---|---|---|
| **Service overview** | Is `checkout-api` healthy right now? | Everyone, first screen | 30s |
| **SLO** | Are we spending budget, and how fast? | Team, product | 1m |
| **Dependencies** | Which downstream is slow or failing? | On-call | 30s |
| **Runtime** | Is the pod saturated, restarting, or throttled? | On-call | 30s |
| **Delivery** | What deployed, when, and did it stick? | Team | 1m |

The service overview is the only one that must be instantly legible. Everything else is a drill-down linked from it.

## The first screen

Six panels, arranged so the answer is visible before scrolling:

| Panel | Query | Why it is first |
|---|---|---|
| **Availability** | 1 − error ratio, last 1h vs 24h | The headline number |
| **Latency** | p50, p95, p99 against the 400ms line | Users feel the tail |
| **Error budget** | Remaining percentage, 30d | Turns health into a trend |
| **Traffic** | Requests per second by route | Distinguishes "broken" from "idle" |
| **Saturation** | CPU/memory vs requests and limits | Leading indicator |
| **Deploys** | Annotation of recent syncs | Correlates change with symptoms |

```promql
# Availability, last hour
sum(rate(http_requests_total{service="checkout-api",code!~"5.."}[1h]))
/
sum(rate(http_requests_total{service="checkout-api"}[1h]))

# Latency against the objective
histogram_quantile(0.99,
  sum by (le) (rate(http_request_duration_seconds_bucket{service="checkout-api"}[5m])))
```

A useful rule: if the first screen requires a legend to interpret, it is a debugging dashboard, not an overview.

## Annotate deploys

The single most useful correlation is "what changed". Argo CD already knows:

```sh
argocd app history checkout-api-prod
kubectl annotate deployment/checkout-api -n checkout \
  kubernetes.io/change-cause="promote sha256:9c02… (PR #412)"
```

Send the sync event to Grafana as an annotation, either from Argo CD Notifications or a small job:

```sh
curl -s -X POST https://grafana.example.com/api/annotations \
  -H "Authorization: Bearer $GRAFANA_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "text": "checkout-api promoted to sha256:9c02",
    "tags": ["deploy", "checkout-api", "prod"],
    "time": '"$(date +%s000)"'
  }'
```

Now a latency spike at 14:02 has a visible cause at 14:01. Without annotations, every incident starts with "did anything change?" and a trip to another system.

## Reading an incident from telemetry

A repeatable sequence beats intuition:

1. **Scope it.** Is the error rate global, one route, one zone, one client version?
2. **Time it.** When did the slope change? Align with deploys, config changes, certificate expiry, dependency status.
3. **Localise it.** Which span or dependency owns the latency? Is it our code or a downstream?
4. **Confirm it.** Read the log for that trace id; check whether the failure is an error, a timeout, or a retry storm.
5. **Act.** Roll back, abort the canary, scale, or fail over. Record the time.

The dashboard should answer steps 1–3 without a query. If it cannot, that is the next dashboard change — after the incident, not during it.

## Runbooks that work at 3 a.m.

Every page links to a runbook. A runbook is not a wiki page about the service; it is a decision procedure:

```markdown
# checkout-api — high error rate

## Confirm
- Grafana: Checkout / Service overview
- Check whether burn is global or one route: `topk(5, sum by (route) (rate(http_requests_total{service="checkout-api",code=~"5.."}[5m])))`

## First three checks
1. Recent deploy? `argocd app history checkout-api-prod`
2. Dependency status: payment provider status page, RDS events, node conditions
3. Saturation: HPA at max? Pending pods? OOM kills?

## Act
- Bad deploy → `kubectl argo rollouts abort checkout-api -n checkout`, then revert the promotion PR
- Dependency down → enable the circuit breaker / degrade gracefully, notify support
- Saturation → raise HPA max within cost guardrail; add nodes if pending

## Escalate
- 15 minutes without a cause → platform on-call
- Data loss or corruption suspected → stop writes, page the database owner

## After
- Record timeline, impact, and the commit or config that fixed it
```

Keep it short enough to read while stressed. Link the dashboards and commands directly; do not make the on-call search for them.

## On-call as a system

| Severity | Meaning | Response | Channel |
|---|---|---|---|
| **P1** | Users cannot complete checkout, or data is at risk | Immediate, 24/7 | Page |
| **P2** | Degraded experience, workaround exists | Within business hours, or next rotation | Page/ticket |
| **P3** | Internal impact, no user symptom yet | Next business day | Ticket |
| **P4** | Cosmetic or informational | Backlog | Dashboard only |

Operating rules:

- **The pager is for P1 and agreed P2s.** Everything else is a ticket. A pager that fires for P3 trains people to ignore it.
- **One primary, one secondary.** The secondary is not optional; it is the backup when the primary is on a call, asleep, or stuck.
- **Escalation is automatic.** No answer in 10 minutes → secondary; 20 → engineering manager. Do not rely on someone noticing.
- **Handoff is written.** Open incidents, recent changes, silences that expire, and anything the next person must not touch.
- **Compensation and recovery time are part of the design.** An on-call rotation that is unsustainable will be abandoned, quietly.

Track pages per shift and the fraction that led to action. If more than a small share are noise, the rotation is failing even if nobody complains yet.

## Telemetry hygiene

| Risk | Control |
|---|---|
| PII in logs or spans | Redact at the boundary; review new fields |
| Runaway cost | Retention per stream, sampling, cardinality limits |
| Dashboards nobody owns | Owner label and quarterly review |
| Alerts with no runbook | CI check on alert rules |
| Secrets in span attributes | Deny-list in the collector |
| Long retention of debug logs | 7 days hot, archive only what is required |

Observability data is production data. Treat access to it with the same care as access to the database, because logs frequently contain more than the database does.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| One dashboard with 80 panels | Nobody finds the answer | Layer by question |
| Averages on latency | Hides the tail users feel | p95/p99 and a threshold line |
| No deploy annotations | Every incident begins with "what changed?" | Annotate syncs |
| Alerts without runbooks | On-call improvises under pressure | Link a procedure |
| Paging on P3 | Fatigue, ignored pages | Route to tickets |
| No secondary on-call | Single point of human failure | Two-person rotation |
| Dashboards built once | Rot and wrong queries | Owner and review |
| Logging everything | Cost and privacy exposure | Sample, redact, retain deliberately |

## Lab: dashboard and game day

1. Build the six-panel service overview with the queries above.
2. Add a deploy annotation and confirm it lines up with a rollout.
3. Inject a 20% error rate on one route for five minutes.
4. Starting only from the dashboard, find the route, the time, and the trace.
5. Follow the runbook; abort or roll back.
6. Time the whole exercise. If it exceeds your SLO budget for a single incident, fix the slowest step.
7. Review pages from the last month: which were actionable, and which should become tickets?

## Checklist

- [ ] There is one service overview that answers "healthy?" in seconds.
- [ ] Availability, latency, budget, traffic, saturation, and deploys are visible.
- [ ] Deploy annotations are automatic and time-aligned.
- [ ] Every alert links to a runbook with confirmation, action, and escalation.
- [ ] Severity routing matches the pager; only P1/P2 page.
- [ ] Primary and secondary rotations exist, with automatic escalation.
- [ ] Handoffs and post-incident reviews are written.
- [ ] Telemetry access, retention, and PII controls are reviewed.

---

Module 7 makes module 6's canary analysis real: success rate and p99 now come from instrumentation you own, and the alerts page on user impact rather than host statistics. Module 8 takes the next step — the human system around failure: runbooks under pressure, incident command, and postmortems that change the system.
