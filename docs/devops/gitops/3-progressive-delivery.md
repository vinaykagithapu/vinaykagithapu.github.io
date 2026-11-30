---
sidebar_position: 3
slug: progressive-delivery
title: Progressive Delivery
description: Replace all-at-once rollouts with canaries gated by real metrics — Argo Rollouts, Prometheus analysis, automatic abort, and the migration rules that keep it safe.
---

# Progressive Delivery

A rolling update with `maxUnavailable: 0` keeps pods available. It does not keep the *service* healthy. If the new image has a bug that passes readiness but corrupts checkouts, every pod is replaced within a minute and the blast radius is 100%.

Progressive delivery makes the exposure proportional: send a small slice of real traffic to the new version, measure it against the old version, and continue only if the numbers agree.

![Traffic splits 90/10 between stable and canary; an analysis run queries Prometheus and each passing step raises the weight](/img/devops/rollout-canary.svg)

## Canary or blue/green

| | **Canary** | **Blue/green** |
|---|---|---|
| Traffic | A percentage to the new version | All traffic switches at once |
| Resource cost | Small overlap | Double capacity during the switch |
| Blast radius | The canary share | Everyone, if the switch is wrong |
| Rollback | Set weight to 0 | Point the Service back |
| Database changes | Both versions run together | Only one version runs at a time |
| Best for | Most stateless services | Large version jumps, incompatible sessions |

Canary is the better default for `checkout-api`: it uses real traffic and real dependencies, and it costs one extra replica rather than a duplicate fleet. Blue/green is useful when the two versions cannot safely share traffic at all — but that usually signals a migration problem.

## Argo Rollouts

Argo Rollouts replaces the Deployment with a `Rollout` custom resource and adds a controller that understands traffic weights and analysis.

```sh
kubectl create namespace argo-rollouts
kubectl apply -n argo-rollouts -f https://github.com/argoproj/argo-rollouts/releases/download/v1.10.2/install.yaml
kubectl argo rollouts version
```

```yaml title="base/checkout-api/rollout.yaml"
apiVersion: argoproj.io/v1alpha1
kind: Rollout
metadata:
  name: checkout-api
  namespace: checkout
spec:
  replicas: 4
  revisionHistoryLimit: 3
  selector:
    matchLabels:
      app.kubernetes.io/name: checkout-api
  strategy:
    canary:
      canaryService: checkout-api-canary
      stableService: checkout-api-stable
      trafficRouting:
        alb:
          ingress: checkout-api
          servicePort: 80
      analysis:
        templates:
          - templateName: checkout-success
        startingStep: 1
        args:
          - name: service-name
            value: checkout-api
      steps:
        - setWeight: 10
        - pause: { duration: 5m }
        - setWeight: 25
        - pause: { duration: 5m }
        - setWeight: 50
        - pause: { duration: 10m }
        - setWeight: 100
  template:
    metadata:
      labels:
        app.kubernetes.io/name: checkout-api
    spec:
      containers:
        - name: api
          image: ghcr.io/vinaykagithapu/checkout-api@sha256:9c02…
          ports:
            - name: http
              containerPort: 8080
          readinessProbe:
            httpGet:
              path: /readyz
              port: http
          resources:
            requests:
              cpu: 250m
              memory: 256Mi
```

Two Services are required: `stable` and `canary`. The rollout controller moves pod labels between them, and the ingress or mesh shifts traffic according to the step weight.

| Field | Effect |
|---|---|
| `setWeight: 10` | Send 10% of traffic to the canary Service |
| `pause: { duration: 5m }` | Wait before evaluating or advancing |
| `pause: {}` | Wait indefinitely for a manual `promote` |
| `analysis.startingStep` | Which step first runs the analysis |
| `trafficRouting.alb` | Weighted target groups on an ALB |
| `trafficRouting.nginx` | Canary annotations on ingress-nginx |
| `trafficRouting.plugins` | Gateway API and service meshes |

Without traffic routing, the rollout falls back to replica-count canarying, which is cruder: 1 of 4 pods is 25% of capacity, not 10% of traffic. Use real traffic routing when the ingress supports it.

## Analysis that can actually fail

```yaml title="base/checkout-api/analysis.yaml"
apiVersion: argoproj.io/v1alpha1
kind: AnalysisTemplate
metadata:
  name: checkout-success
  namespace: checkout
spec:
  args:
    - name: service-name
  metrics:
    - name: success-rate
      interval: 1m
      count: 5
      successCondition: result[0] >= 0.995
      failureLimit: 2
      provider:
        prometheus:
          address: http://prometheus.monitoring.svc.cluster.local:9090
          query: |
            sum(rate(http_requests_total{
              service="{{args.service-name}}",
              code!~"5.."
            }[2m]))
            /
            sum(rate(http_requests_total{
              service="{{args.service-name}}"
            }[2m]))

    - name: p99-latency
      interval: 1m
      count: 5
      successCondition: result[0] < 400
      failureLimit: 2
      provider:
        prometheus:
          address: http://prometheus.monitoring.svc.cluster.local:9090
          query: |
            histogram_quantile(0.99,
              sum(rate(http_request_duration_seconds_bucket{
                service="{{args.service-name}}"
              }[2m])) by (le)
            ) * 1000
```

The details that decide whether this protects you:

- **`failureLimit: 2`** tolerates two bad samples before aborting. One noisy scrape should not roll back a good release.
- **`successCondition`** uses a measured number, not "the query returned". A query that returns `NaN` is not a pass.
- **Compare like with like.** A canary at 10% of traffic sees 10% of the requests; absolute error counts are misleading. Rate and ratio metrics are comparable.
- **Minimum traffic.** Add a query guard so an idle canary is inconclusive rather than perfect. A 10-request sample with zero errors is not 100% success.
- **Warm-up.** Start analysis after the first pause so JIT compilation, connection pools, and caches have settled.

This analysis is only as good as module 7's instrumentation. If the service does not emit `http_requests_total` with a `service` label, the first task is metrics, not rollouts.

## Abort, promote, retry

```sh
kubectl argo rollouts get rollout checkout-api -n checkout --watch
kubectl argo rollouts promote checkout-api -n checkout
kubectl argo rollouts abort checkout-api -n checkout
kubectl argo rollouts retry rollout checkout-api -n checkout
kubectl argo rollouts set image checkout-api \
  api=ghcr.io/vinaykagithapu/checkout-api@sha256:9c02… -n checkout
```

On failure, the controller sets the canary weight to zero, restores the stable Service, and keeps the failed ReplicaSet for inspection. Nothing pages a human at 3 a.m. to stop the bleed; a human reviews afterwards.

`abort` is for a human decision — a support report, a business concern, a dependency behaving oddly. The automatic analysis covers the metrics you thought to write; a human covers the ones you did not.

## Ingress specifics for EKS

The AWS Load Balancer Controller creates a weighted target group per Service. The Rollout annotates the Ingress and the controller adjusts weights.

```yaml
annotations:
  alb.ingress.kubernetes.io/actions.weighted-routing: |
    {"type":"forward","forwardConfig":{"targetGroups":[
      {"serviceName":"checkout-api-stable","servicePort":"80","weight":90},
      {"serviceName":"checkout-api-canary","servicePort":"80","weight":10}
    ]}}
```

Two practical notes:

- A single ALB per environment keeps target-group management tractable. A new ALB per rollout exhausts quotas.
- Sticky sessions distort a canary: a user who stays on the canary is not an independent sample. For an API with no sessions this is a non-issue; for a browser app, decide deliberately.

## Migrations during a canary

This is where progressive delivery breaks teams:

- **Both versions serve traffic simultaneously.** The schema must support the old and new code at once: expand/contract, again.
- **A PreSync migration runs before the canary.** It must be backward compatible, or 90% of traffic hits a schema that no longer matches.
- **Destructive changes wait.** Drop the old column in a later release, after the previous version is fully gone.
- **Background jobs are different.** A queue consumer with no traffic weight cannot be canaried by percentage; use a separate consumer group or a dry-run mode.

If the release requires a coordinated breaking change, progressive delivery is the wrong tool. Use a maintenance window and a blue/green switch with explicit downtime.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| Canary with no analysis | It is a slow rolling update | Gate every step on a metric |
| Analysis that only checks the canary | A dependency regression is invisible | Compare canary and stable |
| `count: 1` | One sample decides the release | Several intervals, tolerating one failure |
| Query returns 0 rows | `NaN` comparison passes silently | Fail on empty results |
| Canary at 100% by step 2 | The blast radius is the release | Hold 10% long enough to matter |
| Long-lived canary | Permanent double cost | Time-box to minutes, then promote or abort |
| No minimum traffic | An idle canary looks perfect | Require a request count |
| Canarying a breaking migration | Old and new code cannot coexist | Expand/contract or a maintenance window |

## Lab: make a canary fail safely

1. Deploy the Rollout with `setWeight: 10` and a 5-minute pause.
2. Start a load generator against the Service; confirm the analysis has data.
3. Deploy a new image with an injected 20% error rate on one endpoint.
4. Watch the analysis fail and the rollout abort: weight returns to zero, stable stays healthy.
5. Read the failed ReplicaSet's logs; the pods are still there.
6. Deploy a good image and step through promote to 100%.

```sh
kubectl argo rollouts get rollout checkout-api -n checkout --watch
kubectl get analysisrun -n checkout
kubectl describe analysisrun <name> -n checkout
```

Write down how long the bad version received traffic before the abort. That number is the real value of the feature.

## Checklist

- [ ] The release strategy is a canary with explicit weights and pauses.
- [ ] Traffic routing is real (ingress or mesh), not replica-count approximation.
- [ ] Every step is gated by a metric that predicts user impact.
- [ ] Analysis compares canary against stable and fails on empty data.
- [ ] A minimum request volume prevents false confidence.
- [ ] Abort returns all traffic to stable without human intervention.
- [ ] Migrations are expand/contract and safe for two versions running together.
- [ ] The team has practised a failing canary, not just a passing one.

Next: [promote one immutable digest through every environment](/docs/devops/gitops/promotion-and-rollback).
