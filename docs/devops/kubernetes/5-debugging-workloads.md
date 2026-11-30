---
sidebar_position: 5
slug: debugging-workloads
title: Debugging Workloads
description: A symptom-first procedure for Kubernetes — status, events, logs, probes, network, and nodes — with the commands that answer each question and the anti-patterns that make incidents worse.
---

# Debugging Workloads

Most Kubernetes debugging is not clever. It is a fixed order of questions: **what is the object's state, what do its events say, what did the process log, and what changed?** Skipping to `kubectl delete pod` is how a five-minute fix becomes a recurring incident.

## The first five commands

```sh
kubectl get pods -n checkout -o wide
kubectl describe pod <pod> -n checkout
kubectl logs <pod> -n checkout --tail=100
kubectl logs <pod> -n checkout --previous
kubectl get events -n checkout --sort-by=.lastTimestamp
```

| Command | Question it answers |
|---|---|
| `get pods -o wide` | Which pods exist, on which node, with which IP and status? |
| `describe pod` | Why is it in this state? Conditions, mounts, and recent events |
| `logs` | What did the process say before it failed? |
| `logs --previous` | What did the **last** container instance say before it died? |
| `get events` | What did the scheduler, kubelet, and controllers report? |

`describe` puts the events at the bottom. Read them before changing anything.

## Establish the scope

Before touching a pod, answer three questions:

1. **Is it one pod or all of them?** One pod suggests a node or a bad replica; all pods suggest a template, config, or dependency.
2. **What changed?** `kubectl rollout history deployment/checkout-api -n checkout`, the last CI deploy, a ConfigMap edit, a certificate expiry.
3. **Is the cluster healthy?** `kubectl get nodes`, `kubectl get --raw='/readyz?verbose'`, and the cloud provider's control-plane status.

```sh
kubectl get deploy,rs,pods -n checkout
kubectl rollout status deployment/checkout-api -n checkout
kubectl rollout history deployment/checkout-api -n checkout
kubectl get events -n checkout --sort-by=.lastTimestamp | tail -20
```

A pod name contains the ReplicaSet hash. If two ReplicaSets exist, a rollout is in progress or stuck; do not assume the old pods are the problem.

## Triage by status

| Status | Usually means | First check |
|---|---|---|
| **Pending** | No node can satisfy the pod | `describe`: insufficient CPU/memory, taints, affinity, unbound PVC |
| **ImagePullBackOff** | The image cannot be pulled | Image name and digest, pull secret, registry rate limit |
| **ErrImagePull** | The first pull attempt failed | Same as above; the next retry becomes BackOff |
| **CreateContainerConfigError** | A referenced ConfigMap or Secret key is missing | `describe`: which object or key |
| **CrashLoopBackOff** | The process starts and exits repeatedly | `logs --previous`, exit code, command and args |
| **Running, 0/1 Ready** | Readiness is failing | Probe path, port, dependency, startup time |
| **OOMKilled** | The container exceeded its memory limit | `lastState.terminated.reason`, memory profile |
| **Evicted** | The node was under pressure | Node conditions, requests vs limits, disk |
| **Terminating (stuck)** | A finalizer, preStop, or grace period is blocking | Pod YAML, finalizers, `terminationGracePeriodSeconds` |
| **Completed** | The process exited 0 | Expected for a Job; suspicious for a Deployment |

Exit codes narrow the search:

- `137` — killed by SIGKILL, often OOM or a grace-period expiry.
- `143` — SIGTERM, a normal shutdown that arrived too early or was not handled.
- `1` — application error, bad config, failed migration.
- `0` — clean exit; for a server, that is still a crash loop.

## Events are the scheduler's log

Events expire, usually after an hour. During an incident, capture them early:

```sh
kubectl get events -n checkout --sort-by=.lastTimestamp
kubectl get events -A --field-selector reason=FailedScheduling
kubectl describe pod <pod> -n checkout | sed -n '/Events/,$p'
```

Common event messages and what they mean:

| Event | Meaning |
|---|---|
| `Insufficient cpu` | Requests exceed allocatable capacity; add nodes or lower requests |
| `node(s) had untolerated taint` | The node pool is cordoned or dedicated; add a toleration or a node |
| `FailedMount` | A Secret, ConfigMap, or volume is missing or unreadable |
| `FailedCreatePodSandBox` | CNI or runtime problem on the node |
| `Unhealthy: Readiness probe failed` | The probe is wrong or the app is not ready |
| `Back-off restarting failed container` | Crash loop; read the previous logs |
| `FailedScheduling ... volume node affinity conflict` | The PVC is bound to a zone the pod cannot reach |

## Logs, including the ones that died

```sh
kubectl logs <pod> -n checkout --tail=200 --timestamps
kubectl logs <pod> -n checkout --previous
kubectl logs <pod> -n checkout -c api --since=10m
kubectl logs -l app.kubernetes.io/name=checkout-api -n checkout --all-containers --tail=50
```

`--previous` is the most underused flag in Kubernetes. A crash-looping container's current logs may be empty because it died before logging; the previous instance usually has the stack trace.

If logs are empty, the process may be failing before it starts: check the command, entrypoint, mounted files, and `CreateContainerConfigError`. Distroless images have no shell; that is not a logging problem.

## Exec, ephemeral containers, and port-forward

```sh
# If the image has a shell
kubectl exec -it <pod> -n checkout -- sh

# If it does not, attach a debug container that shares the process namespace
kubectl debug -it <pod> -n checkout \
  --image=nicolaka/netshoot:0.13 --target=api -- sh

# Reach a Service from your laptop without exposing it
kubectl port-forward svc/checkout-api 8080:80 -n checkout

# Check resource use
kubectl top pod -n checkout
kubectl top node
```

An ephemeral container is not part of the pod spec and disappears with the pod. It is the right tool for a distroless image: you get `curl`, `dig`, `nc`, and `tcpdump` without rebuilding the application.

## Network and DNS

Most "the database is down" incidents are name resolution or policy:

```sh
# From a temporary pod in the same namespace
kubectl run tmp --rm -it --image=busybox:1.36 -n checkout -- \
  nslookup checkout-api.checkout.svc.cluster.local

# From inside the application's network identity
kubectl debug -it <pod> -n checkout --image=nicolaka/netshoot:0.13 --target=api -- \
  sh -c 'curl -v http://checkout-api:80/readyz; nc -zv <db-host> 5432'
```

Check, in order:

1. **DNS** — does the name resolve to the Service ClusterIP?
2. **Endpoints** — `kubectl get endpointslices -n checkout`; are ready pods listed?
3. **Selector** — does the Service selector match the pod labels?
4. **Port** — does `targetPort` match the container port name or number?
5. **Policy** — does a default-deny NetworkPolicy block DNS or the database port?
6. **TLS** — is the certificate valid and the trust chain present in the container?

A debug pod without the application's labels may be denied by policy even when the app is allowed. Test from an ephemeral container attached to the app pod when the policy is identity-based.

## Rollouts and rollbacks

```sh
kubectl rollout status deployment/checkout-api -n checkout
kubectl describe rs -n checkout | sed -n '/Events/,$p'
kubectl rollout undo deployment/checkout-api -n checkout --to-revision=2
kubectl annotate deployment/checkout-api -n checkout \
  kubernetes.io/change-cause="rollback: readiness failures after v1.8.2"
```

A rollout that hangs usually has a new pod that never becomes Ready. The old pods are still serving, which is good; the new ReplicaSet is the thing to inspect. `maxUnavailable: 0` protects availability but also means a broken template can sit there indefinitely without being noticed.

Record a change cause. `kubectl rollout history` without annotations is a list of revision numbers and timestamps, which is not an incident timeline.

## Node-level problems

If every pod on one node misbehaves, stop debugging the pod:

```sh
kubectl get nodes
kubectl describe node <node> | sed -n '/Conditions/,/Allocated resources/p'
kubectl top node
kubectl get pods -A --field-selector spec.nodeName=<node>
```

Look for `MemoryPressure`, `DiskPressure`, `PIDPressure`, and `Ready=False`. Evicted pods and `SystemOOM` events point to node capacity, not application code. The fix may be requests, a larger node pool, or image garbage collection — not a restart.

## Anti-patterns

| Anti-pattern | Why it hurts | Better |
|---|---|---|
| Deleting pods to "fix" a crash loop | The ReplicaSet recreates the same broken pod | Read `--previous` logs and events |
| Restarting the Deployment first | Destroys evidence and can widen the outage | Diagnose, then roll back if needed |
| Ignoring events | The scheduler already explained the problem | `describe` and `get events` |
| Forgetting `--previous` | The crash evidence is gone | Read the terminated instance |
| Debugging with `:latest` | The image is not the one that failed | Use the deployed digest |
| Exec into production without a record | No audit trail, mutable state | Prefer ephemeral containers and read-only checks |
| Changing limits directly in the cluster | Drift from Git; lost on the next apply | Change the manifest and deploy |
| Treating every crash as a platform bug | Masks config and code errors | Follow the status table |

## Lab: inject four failures

Start from a healthy Deployment with three Ready pods.

1. **Bad image.** Change the image tag to one that does not exist. Watch `ErrImagePull` become `ImagePullBackOff`; find the event and fix the tag.
2. **Missing config.** Remove a key from the ConfigMap referenced by `envFrom`. Observe `CreateContainerConfigError`; restore the key.
3. **Memory limit.** Set the memory limit to `32Mi`. Watch the container get `OOMKilled`; read `lastState.terminated.reason` with:

   ```sh
   kubectl get pod <pod> -n checkout \
     -o jsonpath='{.status.containerStatuses[0].lastState.terminated.reason}{"\n"}'
   ```

4. **Readiness.** Point readiness at the wrong path. Confirm the pod stays `Running` but `0/1`, and disappears from the endpoint slice without restarting.
5. **DNS.** Apply default-deny egress without allowing DNS. Observe timeouts, then add the DNS allowance and confirm recovery.

For each, write down the symptom, the command that identified the cause, and the smallest fix.

## Checklist

- [ ] The first response is status, events, logs, and recent changes — in that order.
- [ ] `--previous` is used for crash loops.
- [ ] Readiness failures are distinguished from liveness restarts.
- [ ] Endpoints and Service selectors are checked before blaming the network.
- [ ] Debug containers replace shell-less exec, not production rebuilds.
- [ ] Rollbacks are recorded with a change cause.
- [ ] Node conditions are checked when all pods on one node fail.
- [ ] Cluster changes go back through Git, not a live `kubectl edit`.

---

Module 5 is complete: `checkout-api` runs as a reviewed Deployment, is reachable through one ingress, scales on a real signal, and can be debugged from symptom to cause. Module 6 removes the remaining manual step — delivering these manifests from Git with Argo CD, canaries, and automatic rollback.
