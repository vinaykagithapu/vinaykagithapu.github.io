---
sidebar_position: 4
slug: scaling-and-resilience
title: Scaling and Resilience
description: Scale checkout-api with the HPA on meaningful signals, add nodes when pods are pending, spread across zones, and protect availability with disruption budgets and graceful shutdown.
---

# Scaling and Resilience

A Deployment with three replicas survives one pod failure. It does not survive a traffic spike, a node drain, or an availability-zone loss on its own. Those need three different mechanisms: a horizontal pod autoscaler, node capacity, and disruption controls.

![Metrics feed an HPA that changes replica count; pending pods add nodes; a disruption budget and topology spread protect availability](/img/devops/k8s-scaling.svg)

## Requests are the scaling currency

The HPA computes utilization as a percentage of **requests**, not limits and not node capacity:

```text
desiredReplicas = ceil(currentReplicas × currentUtilization / targetUtilization)
```

With three replicas at 90% of a 250m request and a 65% target, the HPA wants `ceil(3 × 90 / 65) = 5` replicas. Without requests, the percentage has no denominator. That is why page 2 insisted on them.

```yaml title="k8s/hpa.yaml"
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: checkout-api
  namespace: checkout
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: checkout-api
  minReplicas: 3
  maxReplicas: 12
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 300
      policies:
        - type: Percent
          value: 50
          periodSeconds: 60
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 65
```

| Setting | Why this value |
|---|---|
| `minReplicas: 3` | Survives one pod loss and one zone loss during a rollout |
| `maxReplicas: 12` | A cost and dependency-protection ceiling, not a capacity plan |
| `averageUtilization: 65` | Leaves headroom for the next spike before new pods are Ready |
| `stabilizationWindowSeconds: 300` | Prevents a brief dip from shrinking the fleet |

The HPA has a default tolerance of 10%: it will not act on ratios close enough to the target. This is deliberate. A controller that reacts to every decimal place oscillates.

## CPU is a proxy, not a goal

CPU utilization is convenient and often wrong. An I/O-bound API waiting on Postgres may sit at 20% CPU while latency climbs. Better signals:

- **Requests per second** per pod, from an ingress or service mesh metric.
- **Queue depth**, for workers.
- **In-flight requests**, for concurrency-limited servers.

These require a metrics adapter (Prometheus Adapter or KEDA) and a custom metric in the HPA. Use CPU to start; move to the signal that actually predicts saturation.

Never autoscale on memory for a service with a possible leak: memory grows, replicas grow, the leak grows with them, and the bill follows. Fix the leak.

## Node capacity

The HPA adds pods. If no node has room, the new pods stay `Pending`:

```sh
kubectl get pods -n checkout
# checkout-api-7c9f...   0/1   Pending   0   45s
kubectl describe pod checkout-api-7c9f... -n checkout | sed -n '/Events/,$p'
# 0/6 nodes are available: 6 Insufficient cpu.
```

Two ways to add capacity:

| Option | Behaviour | Trade-off |
|---|---|---|
| **Cluster Autoscaler** | Scales an existing node group within min/max | Simple; tied to ASG groups |
| **Karpenter** | Provisions right-sized nodes for pending pods | Faster, more flexible; another controller to own |

Either way, set a maximum. An autoscaler with no ceiling will happily scale a retry storm into a large invoice. Use spot instances for stateless workers where the interruption budget allows it, and keep at least two nodes across zones.

## Spread across zones

A node group that spans three AZs does not automatically spread replicas across them. Add a topology constraint:

```yaml
spec:
  template:
    spec:
      topologySpreadConstraints:
        - maxSkew: 1
          topologyKey: topology.kubernetes.io/zone
          whenUnsatisfiable: ScheduleAnyway
          labelSelector:
            matchLabels:
              app.kubernetes.io/name: checkout-api
```

- `maxSkew: 1` keeps the difference between zones at one pod.
- `ScheduleAnyway` is a soft constraint: it prefers balance but still schedules during a surge. Use `DoNotSchedule` when strict zone balance matters more than pending pods.
- During scale-up, soft constraints plus a pending pod are what trigger the node autoscaler in the right zone.

## Disruption budgets

A **voluntary disruption** is a drain, an eviction, or a node consolidation. A PodDisruptionBudget tells the eviction API how much loss is tolerable:

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: checkout-api
  namespace: checkout
spec:
  minAvailable: 2
  selector:
    matchLabels:
      app.kubernetes.io/name: checkout-api
```

With three replicas and `minAvailable: 2`, a drain evicts one pod, waits for its replacement to become Ready, then continues. It will not take the service below two healthy pods.

| Setting | Meaning | Pitfall |
|---|---|---|
| `minAvailable: 2` | At least two pods stay up | If replicas drop to 2, drains block forever |
| `maxUnavailable: 1` | At most one pod down | Easier to reason about with autoscaling |
| No PDB | Every pod can be evicted at once | A drain becomes an outage |

The PDB does not protect against crashes, OOM kills, or a bad rollout. Those are handled by replicas, probes, and `maxUnavailable` in the Deployment. It also cannot conjure capacity: if only two pods exist and both are required, the drain waits until you scale up.

## Graceful shutdown

Removing a pod is a race: the endpoint is removed, SIGTERM is sent, and traffic may still be in flight. Handle both sides:

```yaml
spec:
  terminationGracePeriodSeconds: 30
  containers:
    - name: api
      lifecycle:
        preStop:
          exec:
            command: ["/bin/sh", "-c", "sleep 5"]
```

1. Kubernetes begins terminating the pod and removes it from Service endpoints; endpoint propagation is asynchronous.
2. `preStop` runs; the five-second sleep gives the load balancer and kube-proxy time to stop sending new requests.
3. The container receives `SIGTERM`; the application stops accepting, finishes in-flight requests, and closes the database pool.
4. After `terminationGracePeriodSeconds`, `SIGKILL` ends anything left.

The application must handle `SIGTERM`. A preStop sleep without signal handling only delays the problem. Match the load balancer's deregistration delay to this window; a 300-second ALB delay with a 30-second grace period is a mismatch that drops requests.

## Quotas and defaults

A namespace with no quota can consume the cluster. Set a ceiling and sensible defaults:

```yaml
apiVersion: v1
kind: ResourceQuota
metadata:
  name: checkout-quota
  namespace: checkout
spec:
  hard:
    requests.cpu: "8"
    requests.memory: 16Gi
    pods: "40"
```

A `LimitRange` can inject default requests and limits for pods that omit them, but defaults are a safety net, not a substitute for measured values.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| HPA without requests | Utilization is undefined or wrong | Set requests first |
| HPA on memory | A leak scales the leak | Scale on CPU, RPS, or queue depth |
| `minReplicas: 1` | Every rollout and node drain is an outage risk | At least two, ideally three |
| No maximum | A retry storm becomes a large bill | Cap replicas and nodes |
| Instant scale-down | Flapping and cold caches | Stabilization window |
| `minAvailable` equal to replicas | Drains block forever | Leave one pod of slack |
| No topology spread | All pods land in one zone | Spread across zones |
| No grace period or SIGTERM handling | Dropped requests on every deploy | preStop plus signal handling |
| PDB expected to stop crashes | It only covers voluntary eviction | Replicas and probes handle the rest |

## Lab: scale, drain, recover

You need metrics-server for the HPA; kind and EKS both provide an install path.

```sh
# 1. Generate load against the Service
kubectl run load --rm -it --image=fortio/fortio:1.63.0 -n checkout -- \
  load -c 20 -qps 0 -t 3m http://checkout-api.checkout.svc.cluster.local/

# 2. In another terminal, watch the HPA and pods
kubectl get hpa -n checkout -w
kubectl get pods -n checkout -w

# 3. Drain a node and observe the PDB
kubectl drain <node> --ignore-daemonsets --delete-emptydir-data

# 4. Confirm the service stayed available
kubectl get pods -n checkout -o wide
```

Then answer:

1. How many replicas did the HPA add, and how long did it take?
2. Did the new pods land in different zones?
3. Did the drain wait for a replacement before continuing?
4. What happened to latency during the scale-up window?

## Checklist

- [ ] Every workload has CPU and memory requests.
- [ ] The HPA scales on a signal that predicts saturation.
- [ ] `minReplicas` survives one pod and one zone failure.
- [ ] `maxReplicas` and node maximums are deliberate cost ceilings.
- [ ] Pending pods trigger node scaling, with a cap.
- [ ] Replicas spread across zones with a topology constraint.
- [ ] A PDB protects voluntary disruptions without blocking them forever.
- [ ] The app handles SIGTERM and the grace period matches the load balancer.

Next: [debug what breaks, from symptom to cause](/docs/devops/kubernetes/debugging-workloads).
