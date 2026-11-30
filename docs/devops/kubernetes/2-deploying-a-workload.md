---
sidebar_position: 2
slug: deploying-a-workload
title: Deploying a Workload
description: A production-shaped Deployment for checkout-api — image by digest, probes, requests and limits, security context, ConfigMaps and external secrets, rollout strategy, and safe apply.
---

# Deploying a Workload

A Deployment is the unit of ownership for a stateless service. It declares the pod template, the replica count, and the rollout policy. The controllers turn that into ReplicaSets and Pods, and keep turning until the observed count matches.

This page writes the manifest you would actually review, not the three-line demo version.

## The manifest

```yaml title="k8s/deployment.yaml"
apiVersion: apps/v1
kind: Deployment
metadata:
  name: checkout-api
  namespace: checkout
  labels:
    app.kubernetes.io/name: checkout-api
    app.kubernetes.io/part-of: checkout
spec:
  replicas: 3
  revisionHistoryLimit: 5
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0
  selector:
    matchLabels:
      app.kubernetes.io/name: checkout-api
  template:
    metadata:
      labels:
        app.kubernetes.io/name: checkout-api
    spec:
      serviceAccountName: checkout-api
      terminationGracePeriodSeconds: 30
      securityContext:
        runAsNonRoot: true
        runAsUser: 10001
        fsGroup: 10001
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: api
          image: ghcr.io/vinaykagithapu/checkout-api@sha256:4b1e…
          imagePullPolicy: IfNotPresent
          ports:
            - name: http
              containerPort: 8080
          envFrom:
            - configMapRef:
                name: checkout-api
            - secretRef:
                name: checkout-api
          resources:
            requests:
              cpu: 250m
              memory: 256Mi
            limits:
              cpu: "1"
              memory: 512Mi
          startupProbe:
            httpGet:
              path: /healthz
              port: http
            periodSeconds: 2
            failureThreshold: 30
          readinessProbe:
            httpGet:
              path: /readyz
              port: http
            periodSeconds: 5
            failureThreshold: 2
          livenessProbe:
            httpGet:
              path: /healthz
              port: http
            periodSeconds: 10
            failureThreshold: 3
          lifecycle:
            preStop:
              exec:
                command: ["/bin/sh", "-c", "sleep 5"]
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
      imagePullSecrets:
        - name: ghcr-pull
```

Every block earns its place. The rest of this page is the why.

`runAsUser` must match a UID that can read the binary and configuration in your image. The example uses `10001`; a distroless image typically ships `65532`. Pick one and keep it consistent between the Dockerfile and the manifest.

## Image by digest, not tag

`image: ...@sha256:…` is the same discipline as module 3: the cluster runs the exact artifact that was scanned and signed. A tag like `:latest` or `:main` can move between the review and the pull, and then the running code is not the code you approved.

`imagePullPolicy: IfNotPresent` is correct for a digest: the content cannot change, so there is nothing to re-check. For a mutable tag, the default `Always` merely hides the race.

Private registries need a pull secret:

```sh
kubectl create secret docker-registry ghcr-pull \
  --namespace checkout \
  --docker-server=ghcr.io \
  --docker-username=vinaykagithapu \
  --docker-password="$GHCR_TOKEN"
```

That token is a credential. Store it in your secret manager and sync it with External Secrets or Sealed Secrets; do not keep the command in a shell history on a shared machine.

## Deployment, ReplicaSet, Pod

| Object | Role | Do you edit it? |
|---|---|---|
| **Pod** | Runs containers; has one IP and one lifecycle | No — controllers create them |
| **ReplicaSet** | Maintains a count of identical pods for one template hash | No — the Deployment owns it |
| **Deployment** | Declares the template, replicas, and rollout strategy | Yes |
| **StatefulSet** | Stable identity and storage per replica | Only for stateful workloads |
| **DaemonSet** | One pod per node (agents, log shippers) | When you need per-node work |
| **Job / CronJob** | Runs to completion, optionally on a schedule | For batch work |

`kubectl delete pod` is not a repair. The ReplicaSet immediately creates a replacement with the same broken template. Fix the Deployment, then let the rollout replace pods.

## Probes that mean something

| Probe | Question | On failure | Use for |
|---|---|---|---|
| **Startup** | Has the process finished booting? | Restart the container | Slow initialisation |
| **Readiness** | Should this pod receive traffic? | Remove from Service endpoints | Dependency or warm-up checks |
| **Liveness** | Is the process wedged? | Restart the container | Deadlocks, not dependency outages |

The endpoints matter:

- `/healthz` answers "is the process alive?" It must not check Postgres. If the database blips, a liveness check would restart every pod at once and turn a dependency slowdown into an outage.
- `/readyz` answers "can this pod serve requests?" It may check the database, migrations, or a warm cache. A failure removes the pod from the Service without restarting it.

Rules that avoid common self-inflicted incidents:

- Use a **startupProbe** for slow boots; otherwise liveness kills the container before it finishes starting.
- Set `failureThreshold` and `periodSeconds` so the total window is longer than a normal transient failure.
- Never point liveness at an external dependency.
- Make readiness cheap enough to run every few seconds.

## Requests, limits, and QoS

```yaml
resources:
  requests:
    cpu: 250m
    memory: 256Mi
  limits:
    cpu: "1"
    memory: 512Mi
```

| Setting | Meaning | Failure mode when wrong |
|---|---|---|
| **CPU request** | Guaranteed share for scheduling | Too high: pods stay Pending |
| **CPU limit** | Hard ceiling, enforced by throttling | Too low: latency spikes under load |
| **Memory request** | Scheduling reservation | Too low: node overcommit and eviction |
| **Memory limit** | Hard ceiling, enforced by OOM kill | Too low: `OOMKilled` restarts |

QoS classes follow from this:

- **Guaranteed** — requests equal limits for every resource. Last to be evicted, easiest to reason about.
- **Burstable** — requests below limits. Common and fine, but plan for throttling.
- **BestEffort** — no requests or limits. First to be evicted; avoid for production.

CPU limits are a genuine trade-off. A limit protects neighbours from a runaway process but causes throttling even when the node has spare capacity. Many teams set CPU requests and omit CPU limits, keeping memory limits. Pick deliberately and measure.

Page 4's autoscaler reads **requests**, not limits. A deployment without requests cannot be scaled sensibly.

## Configuration and secrets

```yaml title="k8s/configmap.yaml"
apiVersion: v1
kind: ConfigMap
metadata:
  name: checkout-api
  namespace: checkout
data:
  LOG_LEVEL: info
  HTTP_ADDR: ":8080"
  DB_HOST: checkout-staging.c9ak.eu-west-1.rds.amazonaws.com
  DB_NAME: checkout
```

Non-sensitive configuration can live in Git. Secrets should not:

```yaml title="k8s/external-secret.yaml"
apiVersion: external-secrets.io/v1beta1
kind: ExternalSecret
metadata:
  name: checkout-api
  namespace: checkout
spec:
  refreshInterval: 1h
  secretStoreRef:
    name: aws-secrets-manager
    kind: ClusterSecretStore
  target:
    name: checkout-api
  data:
    - secretKey: DB_PASSWORD
      remoteRef:
        key: rds/checkout-staging
        property: password
```

The operator syncs the value into a Kubernetes Secret named `checkout-api`, which the Deployment already references through `envFrom`. The application never reads AWS credentials directly, and rotating the database password does not require a new image.

`base64` in a Secret is encoding, not encryption. Anyone with `get secrets` in the namespace can decode it. Restrict that permission, enable encryption at rest for the API server, and prefer secret stores over committed YAML.

## Rollouts and rollback

```sh
kubectl diff -f k8s/
kubectl apply -f k8s/
kubectl rollout status deployment/checkout-api -n checkout
kubectl rollout history deployment/checkout-api -n checkout
kubectl rollout undo deployment/checkout-api -n checkout --to-revision=2
```

`maxUnavailable: 0` with `maxSurge: 1` means the old pods stay until new ones are Ready. It is the safe default for a service with a handful of replicas, but it needs room for one extra pod. If the cluster is full, the rollout stalls with a Pending surge pod; page 5 shows how to diagnose it.

`revisionHistoryLimit: 5` keeps five old ReplicaSets so `undo` has somewhere to go. Keeping fifty wastes etcd space and clutters `kubectl get rs`; keeping zero removes your fastest rollback.

Kubernetes rolls back the **template**, not the database. A migration that already ran is not reversed by `kubectl rollout undo`. Expand/contract migrations from module 1 remain the rule.

## Lab: deploy, break, recover

1. Create the namespace and a ConfigMap, then apply a Deployment using `nginx:1.27-alpine` with probes on `/`.
2. Watch `kubectl get pods -w` until three pods are Ready.
3. Delete one pod. Confirm a replacement appears with a new name.
4. Change the readiness path to `/missing`. Apply, then watch endpoints: pods become `0/1` and are removed from the Service without restarting.
5. Change the liveness path to `/missing`. Apply and watch restarts.
6. Roll back to the previous revision and confirm the pods recover.

```sh
kubectl get pods -w
kubectl get endpointslices -n checkout
kubectl describe pod <pod> | sed -n '/Events/,$p'
```

## Checklist

- [ ] The image is referenced by digest, not a moving tag.
- [ ] Startup, readiness, and liveness probes have distinct jobs.
- [ ] Liveness never depends on an external service.
- [ ] CPU and memory requests are set; limits are a deliberate choice.
- [ ] The container runs as non-root with a read-only root filesystem where possible.
- [ ] Secrets are synced from a secret store, not committed to Git.
- [ ] The rollout strategy keeps capacity available during an update.
- [ ] Rollback is tested and does not depend on reverting a migration.

Next: [make the workload reachable](/docs/devops/kubernetes/networking-and-exposure).
