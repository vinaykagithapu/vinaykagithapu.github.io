---
sidebar_position: 5
slug: resilience-testing
title: Resilience Testing
description: Load, chaos, restore, and game-day exercises that prove the controls work — with hypotheses, blast-radius limits, and measured recovery time.
---

# Resilience Testing

A control that has never been exercised is a hypothesis. The topology constraint might spread pods; the backup might restore; the runbook might be followable; the failover might work. You do not know until you test it.

Four exercises answer four different questions.

![Load tests, chaos experiments, restore drills, and game days, each with a cadence, blast radius, and abort condition](/img/devops/resilience-testing.svg)

## Load testing

**Question:** where does the system break, and which resource saturates first?

A load test that only confirms the happy path at current traffic is a demo. A useful one ramps beyond peak and watches for the knee:

```js title="load/checkout.js"
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '2m', target: 50 },    // warm up
    { duration: '5m', target: 200 },   // current peak
    { duration: '3m', target: 400 },   // 2× peak
    { duration: '2m', target: 1000 },  // find the knee
    { duration: '3m', target: 0 },     // ramp down
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(99)<400'],
  },
}

export default function () {
  const payload = JSON.stringify({
    cart_id: 'load-test-cart',
    payment_token: 'tok_test',
  });

  const res = http.post(`${__ENV.BASE_URL}/checkout`, payload, {
    headers: { 'Content-Type': 'application/json' },
  });

  check(res, { 'checkout succeeded': (r) => r.status === 200 });
  sleep(1);
}
```

What to record:

| Observation | Why |
|---|---|
| **The knee** — where p99 turns upward | The real capacity limit |
| **First saturated hop** | CPU, connection pool, queue, database, or a dependency |
| **Error composition** | Timeouts, 5xx, or rejected requests |
| **Recovery time after ramp-down** | Whether queues drain or stay wedged |
| **Cost at peak** | Autoscaling can be correct and unaffordable |

Test the traffic mix, not one endpoint. Checkout is a write path with a payment dependency; a read-only test will find a different limit. Use synthetic data and an isolated environment; never point a load generator at production customer data.

## Chaos experiments

**Question:** does the redundancy actually work when a component disappears?

A chaos experiment has a steady-state hypothesis, an injection, an observation window, and an abort condition:

```yaml title="chaos/pod-kill.yaml"
apiVersion: chaos-mesh.org/v1alpha1
kind: PodChaos
metadata:
  name: checkout-pod-kill
  namespace: checkout
spec:
  action: pod-kill
  mode: one
  duration: '30s'
  selector:
    namespaces: [checkout]
    labelSelectors:
      app.kubernetes.io/name: checkout-api
```

Hypothesis: *with three replicas and a PDB of two, killing one pod causes no failed requests and recovery within 30 seconds.*

Guardrails:

- **Start in staging**, then a canary namespace, then one production zone. Do not begin with a region.
- **Abort on SLO burn**, not on a feeling. Define the threshold before starting.
- **Run with the on-call watching** and a rollback ready. A chaos experiment that causes an incident nobody is prepared for is just an outage.
- **Announce it internally.** Surprise is for the system, not for the humans.
- **Record the result either way.** A failed hypothesis is a finding, not a failed exercise.

Good first experiments:

1. Kill one pod; verify no failed requests.
2. Kill one node; verify pods reschedule and the PDB holds.
3. Add 2 seconds of latency to the payment client; verify the timeout and degradation path.
4. Block egress to the payment provider; verify the breaker opens and the UI degrades.

## Restore drills

**Question:** is the backup usable, and how long does recovery take?

A backup job that reports success has proven that bytes were written. It has not proven that the database starts, the schema is consistent, or the credentials work.

```sh
# Restore a snapshot to an isolated instance
aws rds restore-db-instance-from-db-snapshot \
  --db-instance-identifier checkout-restore-test \
  --db-snapshot-identifier checkout-staging-2026-11-29 \
  --db-instance-class db.t4g.medium \
  --no-publicly-accessible \
  --db-subnet-group-name checkout-private

# Verify, do not assume
psql "$RESTORE_URL" -c "select count(*) from orders;"
psql "$RESTORE_URL" -c "select max(created_at) from orders;"

# Clean up
aws rds delete-db-instance \
  --db-instance-identifier checkout-restore-test \
  --skip-final-snapshot
```

Measure:

- **RTO** — from "restore starts" to "the application can serve reads and writes".
- **RPO** — the age of the newest recoverable data. Snapshot frequency and point-in-time recovery set this.
- **Verification** — row counts, a recent record, foreign keys, and one real query from the application.

A restore that takes six hours against an SLO that promises four is a finding for the design, not a reason to write a faster runbook.

## Game days

**Question:** can the humans run the system under pressure?

A game day is a rehearsal of the whole response: detection, declaration, roles, communication, runbook, rollback, and handoff. It is the only exercise that tests the process rather than the infrastructure.

Design one:

1. Choose a scenario rooted in your risk register: dependency outage, bad deploy, zone loss, certificate expiry.
2. Define the expected user impact and the success criteria.
3. Tell participants an exercise will occur, not what it is.
4. Use a staging environment or a synthetic service; never real customers.
5. Have an observer record timestamps and friction points.
6. Stop at a fixed time, debrief immediately, and file actions.

The most common finding is not a technical gap. It is that the runbook references a dashboard nobody can find, the status page owner is on holiday, or the rollback command needs a permission the on-call does not have.

## Disaster recovery strategies

| Strategy | RTO | RPO | Cost | Complexity |
|---|---|---|---|---|
| **Backup and restore** | Hours | Hours | Low | Low |
| **Pilot light** | Tens of minutes | Minutes | Medium | Medium |
| **Warm standby** | Minutes | Near zero | High | High |
| **Active-active** | Near zero | Zero | Very high | Very high |

Choose from the SLO and the cost of downtime, not from ambition. A backup-and-restore strategy with a tested four-hour RTO is honest; an active-active design that nobody has failed over is theatre.

Whichever you choose, test the whole path: DNS, certificates, secrets, IAM, quotas, and the application's ability to start with an empty cache.

## Capacity planning

Capacity is a forecast plus a margin:

```text
required capacity = forecast peak × safety factor
safety factor      = 1.5–2.0, plus one zone of N+1
```

Watch the ceilings that autoscaling cannot fix:

- Database connections and IOPS
- External API rate limits and quotas
- Load balancer target limits
- IP address exhaustion
- Node maximums and account quotas
- Cost budget alarms

When demand exceeds capacity, **shed load deliberately**: reject the least valuable requests with a clear response, protect the checkout path, and tell users what is happening. A controlled 503 with a retry hint is better than a fleet of requests timing out.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| Load test at current traffic only | No idea where the limit is | Ramp beyond peak to the knee |
| Chaos with no hypothesis | An outage with extra steps | Steady-state and abort condition |
| Chaos in production first | Customer impact, no learning | Staging → canary → one zone |
| Backup never restored | Discovery during data loss | Monthly restore drill |
| Restore over production | Worse than the original incident | Isolated account and identifier |
| Game day announced in detail | Rehearses the script, not the response | Announce only the window |
| DR plan never exercised | RTO is a guess | Full failover drill |
| Capacity plan ignores dependencies | Autoscaling hits a database ceiling | Plan every ceiling |

## Lab: prove four controls

1. **Load.** Run the k6 script against staging; find the knee and the first saturated resource.
2. **Chaos.** Kill one pod during the load test; confirm zero failed requests and measure endpoint recovery.
3. **Restore.** Restore yesterday's snapshot to an isolated instance; verify row counts and time the RTO.
4. **Game day.** Run a 45-minute dependency-outage scenario with a volunteer IC; record gaps in the runbook.
5. File one action per exercise, with an owner and a date.

## Checklist

- [ ] Load tests ramp beyond peak and identify the first saturated hop.
- [ ] Capacity has N+1 headroom and known ceilings outside the autoscaler.
- [ ] Chaos experiments have hypotheses, blast-radius limits, and abort conditions.
- [ ] Pod, node, and dependency failures have been exercised.
- [ ] A restore has been performed and verified recently, with RTO and RPO measured.
- [ ] The DR strategy matches the SLO and has been failed over end to end.
- [ ] Game days test roles, communication, and runbooks, not only technology.
- [ ] Every exercise produces a dated action, including the passing ones.

---

Module 8 closes the loop from module 7: the signals now drive SLOs, the SLOs drive alerts, the alerts drive a rehearsed response, and the postmortem feeds the next design. Module 9 turns all of it into a platform other teams can use without becoming experts in every layer.
