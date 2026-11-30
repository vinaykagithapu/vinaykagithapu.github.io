---
sidebar_position: 1
slug: designing-for-failure
title: Designing for Failure
description: Failure domains, shared fate, timeouts, retry budgets, circuit breakers, idempotency, and graceful degradation — the design decisions that decide how an outage feels.
---

# Designing for Failure

Every system fails. The design question is not whether, but **how much fails at once, for how long, and what users see while it does.**

Module 7 gave you the signals to notice failure. This module is about the decisions that determine the size of the failure before it happens.

![Three availability zones, one lost, with traffic served by the remaining two; a shared dependency needs timeouts, retries, a breaker, and degradation](/img/devops/failure-domains.svg)

## Failure domains

A **failure domain** is a set of components that fail together. Redundancy only counts when it crosses one.

| Domain | Fails together | Control |
|---|---|---|
| **Process** | One container | Replicas, readiness, restart policy |
| **Node** | Every pod on the node | Topology spread, PDB, drain |
| **Zone** | Every node and volume in the AZ | Multi-AZ, topology constraints |
| **Region** | Every zone in the region | Backups, DNS failover, a tested runbook |
| **Dependency** | Every replica that calls it | Timeout, breaker, degradation |
| **Control plane** | Every controller and API call | Managed control plane, cached reads |
| **Identity / DNS** | Every request that needs a token or name | Cache, fallback, separate provider |

Three replicas scheduled onto one node are one failure. Three nodes in one zone are still one failure. The EKS node group from module 5 spans zones; the topology constraint from page 4 of that module is what makes the replicas actually cross the boundary.

## Shared fate

The dangerous redundancy is the kind that shares a dependency nobody counted:

- A database with a standby in the same zone.
- A cache cluster whose replicas share one host.
- Two regions that both call the same global identity provider.
- A service mesh whose control plane is single-region.
- A DNS provider that serves both the primary and the failover record.

Write the dependency graph down, including the things you do not operate. Then ask, for each node: *if this fails, what else fails with it?*

## Timeouts and retries

A request with no timeout does not wait forever; it waits until something else gives up, usually a load balancer, a user, or a goroutine leak.

```go
// Every outbound call needs a deadline shorter than the caller's.
ctx, cancel := context.WithTimeout(ctx, 800*time.Millisecond)
defer cancel()

resp, err := client.Do(req.WithContext(ctx))
```

Rules that prevent retry storms:

- **Set a timeout on every hop**, and make the downstream timeout shorter than the upstream one so failures surface at the right layer.
- **Retry only idempotent operations**, or make the operation idempotent first.
- **Use exponential backoff with jitter.** Without jitter, every client retries at the same instant.
- **Cap attempts and total time**, not just per-attempt time.
- **Budget retries.** If 30% of requests are retries, the dependency sees 130% load during its worst moment.

```text
delay = min(cap, base × 2^attempt) × random(0.5, 1.5)
```

A retry is a bet that the next attempt will succeed. If the dependency is down, the bet loses and multiplies the load. Retries are for transient blips, not for outages.

## Circuit breakers and bulkheads

A circuit breaker stops calling a dependency that is failing, giving it room to recover and giving the caller a fast, predictable error.

| State | Behaviour | Transition |
|---|---|---|
| **Closed** | Calls pass, failures counted | Opens when the failure rate crosses a threshold |
| **Open** | Calls fail immediately | Half-open after a cool-down |
| **Half-open** | A few trial calls | Closes on success, reopens on failure |

A **bulkhead** isolates resource pools so one slow dependency cannot consume every connection or thread. Separate pools for payments, search, and the database mean a payment slowdown degrades checkout, not the whole API.

## Idempotency

Retries, at-least-once queues, and user double-clicks all send the same request more than once. The server must make duplicates harmless:

```http
POST /checkout
Idempotency-Key: 7c1f0f0e-6a5b-4c3d-9f2e-2b1a0c9d8e7f
```

```sql
-- The database enforces the guarantee, not the application's memory.
CREATE UNIQUE INDEX orders_idempotency_key
  ON orders (idempotency_key)
  WHERE idempotency_key IS NOT NULL;
```

The first request creates the order; the second returns the same result instead of charging the card twice. The key must be stored with the outcome, and it must expire eventually so the table does not grow forever.

## Graceful degradation

The best outage is the one users barely notice. Design a ladder:

| Level | Behaviour | Trigger |
|---|---|---|
| **Full** | All features, live dependencies | Normal |
| **Cached** | Serve stale reads, queue writes | Dependency slow or breaker open |
| **Read-only** | Browsing works, checkout paused with a clear message | Database primary unavailable |
| **Static** | Status page and last-known content | Cluster unreachable |

Degradation must be a product decision, not an emergency improvisation. Decide in advance which features can be disabled, what the UI says, and who can flip the switch. A feature flag with an owner beats a hotfix written during an incident.

## Capacity headroom

Reliability needs room to absorb a failure and a spike:

- **N+1 at the zone level**: losing one zone leaves enough capacity for the load.
- **Autoscaler headroom**: max replicas and node maximums sized for a realistic burst, not the average.
- **Queue buffers**: bounded queues that reject early rather than grow until memory exhaustion.
- **Load shedding**: when saturated, reject the least valuable requests explicitly instead of timing out everything.

Headroom costs money. Choose it deliberately, per service, based on the cost of an outage — not by setting every limit to the maximum.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| No timeouts | Thread and connection exhaustion | Deadline on every call |
| Retry storm | Dependency never recovers | Backoff, jitter, budget |
| Retrying non-idempotent writes | Double charges, duplicate orders | Idempotency keys |
| Replicas in one zone | Zone loss is a full outage | Topology spread, Multi-AZ |
| Shared fate across regions | Failover fails too | Independent dependencies |
| Unbounded queues | Memory pressure and cascading failure | Bounded queue plus load shedding |
| Degradation designed during the incident | Slow, inconsistent response | Pre-agreed feature flags |
| "It has never failed" | No evidence of a control | Test the failure |

## Lab: find your shared fate

1. Draw the request path for checkout, including DNS, identity, registry, and the payment provider.
2. Mark every component you do not operate.
3. For each, write what else fails when it fails.
4. Pick the dependency with the largest blast radius and add a timeout and a breaker in a test environment.
5. Kill one pod, then one node, then one zone in staging. Record what users would have seen.
6. Add an idempotency key to the order endpoint and replay the same request twice. Confirm one order.

## Checklist

- [ ] Failure domains are written down: process, node, zone, region, dependency.
- [ ] Redundancy crosses the domain it claims to protect.
- [ ] Shared dependencies are identified, including DNS, identity, and registry.
- [ ] Every outbound call has a timeout shorter than its caller's.
- [ ] Retries are bounded, jittered, budgeted, and limited to idempotent operations.
- [ ] Writes are idempotent under duplicate delivery.
- [ ] A degradation ladder exists with owners and feature flags.
- [ ] Capacity has N+1 headroom and load shedding at the limit.

Next: [make the service operable before it launches](/docs/devops/reliability/operational-readiness).
