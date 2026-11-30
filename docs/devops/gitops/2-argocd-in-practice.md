---
sidebar_position: 2
slug: argocd-in-practice
title: Argo CD in Practice
description: Install Argo CD with SSO and Projects, define an Application for checkout-api, use sync waves and hooks, and operate sync, diff, health, and rollback without kubectl.
---

# Argo CD in Practice

Installing Argo CD is a single command. Making it safe is a set of decisions: who can log in, what each team may deploy, how a migration runs before the new pods, and what "healthy" means for this application. This page makes those decisions explicit for `checkout-api`.

## Install it like production software

```sh
helm repo add argo https://argoproj.github.io/argo-helm
helm repo update

helm install argo-cd argo/argo-cd \
  --namespace argocd \
  --create-namespace \
  --version <pinned-chart-version> \
  -f values.yaml
```

Pin the chart version. Argo CD is now on the critical path for every deploy; an unplanned upgrade is an unplanned outage. Read the release notes for the minor version you are moving to, and test in a non-production cluster first.

```yaml title="values.yaml"
server:
  replicas: 2
  ingress:
    enabled: true
    ingressClassName: alb
    hostname: argo.example.com
    annotations:
      alb.ingress.kubernetes.io/scheme: internal
      alb.ingress.kubernetes.io/listen-ports: '[{"HTTPS":443}]'
      alb.ingress.kubernetes.io/certificate-arn: arn:aws:acm:eu-west-1:123456789012:certificate/…

redis-ha:
  enabled: true

controller:
  replicas: 1

repoServer:
  replicas: 2
```

Three deliberate choices:

- **Internal ingress.** The Argo CD UI and API are not public. Access goes through SSO and the VPN or an identity-aware proxy.
- **Redis HA.** The cache is not the source of truth, but losing it during a deploy storm makes the UI unusable exactly when you need it.
- **Two repo-server replicas.** Rendering happens there; one replica is a single point of failure for synchronization.

### Replace the local admin

The initial `admin` password exists to bootstrap. In production:

1. Configure OIDC against your identity provider.
2. Map groups to Argo CD roles (`role:readonly`, or a project-scoped role).
3. Disable the local admin account and delete its secret.

```yaml title="argocd-cm (excerpt)"
data:
  url: https://argo.example.com
  dex.config: ""            # using an external OIDC provider instead
  oidc.config: |
    name: Okta
    issuer: https://example.okta.com
    clientID: argo-cd
    clientSecret: $oidc.okta.clientSecret
    requestedScopes: ["openid", "profile", "email", "groups"]
```

SSO is not only convenience. It means leavers lose access when their identity is disabled, and every action is attributable to a person rather than a shared local account.

## Projects before Applications

An `AppProject` is the boundary that stops one team from deploying into another team's namespace or creating cluster-scoped objects.

```yaml title="argocd/projects/checkout.yaml"
apiVersion: argoproj.io/v1alpha1
kind: AppProject
metadata:
  name: checkout
  namespace: argocd
spec:
  description: checkout-api and its supporting workloads
  sourceRepos:
    - https://github.com/vinaykagithapu/deploy.git
  destinations:
    - server: https://kubernetes.default.svc
      namespace: checkout
    - server: https://kubernetes.default.svc
      namespace: checkout-jobs
  clusterResourceWhitelist: []
  namespaceResourceBlacklist:
    - group: ""
      kind: ResourceQuota
  roles:
    - name: read-only
      policies:
        - p, proj:checkout:read-only, applications, get, checkout/*, allow
      groups:
        - checkout-developers
```

`clusterResourceWhitelist: []` means this project cannot create Namespaces, ClusterRoles, CRDs, or anything else cluster-scoped. If a team needs a CRD, that is a platform change, not an application deploy.

The project also scopes which repository can be a source. Without it, an Application in the `checkout` namespace could point at any repository the controller can read.

## An Application for `checkout-api`

```yaml title="argocd/apps/checkout-api-staging.yaml"
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: checkout-api-staging
  namespace: argocd
  finalizers:
    - resources-finalizer.argocd.argoproj.io
spec:
  project: checkout
  source:
    repoURL: https://github.com/vinaykagithapu/deploy.git
    targetRevision: main
    path: overlays/staging/checkout-api
  destination:
    server: https://kubernetes.default.svc
    namespace: checkout
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
    syncOptions:
      - CreateNamespace=false
      - ServerSideApply=true
      - PruneLast=true
    retry:
      limit: 3
      backoff:
        duration: 10s
        factor: 2
        maxDuration: 3m
```

Every field is a policy decision:

| Field | Meaning | Failure if wrong |
|---|---|---|
| `targetRevision: main` | Which commit is deployed | A branch per env, and drift between them |
| `path` | The overlay for this environment | Two environments accidentally sharing a path |
| `prune: true` | Delete resources removed from Git | Orphaned objects accumulate forever |
| `selfHeal: true` | Revert out-of-band edits | Drift persists silently |
| `ServerSideApply` | Use server-side apply | Field-manager conflicts on large objects |
| `CreateNamespace=false` | The namespace is platform-owned | An app silently creating its own tenancy |
| `resources-finalizer` | Deleting the Application deletes its resources | Ghost workloads remain after a cleanup |

**`prune: true` deserves respect.** A bad path that resolves to the wrong directory can delete real workloads. Review the diff, and start with `prune: false` on the first Application if the repository layout is new.

## Sync waves and hooks

Some changes have an order. A database migration must finish before new pods start; a smoke test must run after they are Ready.

```yaml
metadata:
  annotations:
    argocd.argoproj.io/sync-wave: "-1"   # runs before wave 0
```

Lower waves run first. Negative waves are for prerequisites: namespace setup, CRDs, migration Jobs.

For work that is not a desired-state object, use a hook:

```yaml title="overlays/staging/checkout-api/migrate-job.yaml"
apiVersion: batch/v1
kind: Job
metadata:
  name: checkout-api-migrate
  annotations:
    argocd.argoproj.io/hook: PreSync
    argocd.argoproj.io/hook-delete-policy: BeforeHookCreation
spec:
  backoffLimit: 1
  template:
    spec:
      restartPolicy: Never
      containers:
        - name: migrate
          image: ghcr.io/vinaykagithapu/checkout-api@sha256:9c02…
          command: ["/app/migrate", "up"]
          envFrom:
            - secretRef:
                name: checkout-api
```

| Hook | Runs | Use for |
|---|---|---|
| **PreSync** | Before the sync | Migrations, backups, validation |
| **Sync** | Alongside resources | Extra objects that must exist together |
| **PostSync** | After resources are healthy | Smoke tests, cache warm-up, notifications |
| **SyncFail** | When the sync fails | Cleanup, alerting |
| **Skip** | Never automatically | Manual maintenance Jobs |

Migrations still follow expand/contract from module 1. A PreSync Job that drops a column will break the old pods that are still serving during the rollout. The hook orders the *deploy*, it does not make a destructive migration safe.

## Day-to-day commands

```sh
argocd login argo.example.com --sso

argocd app list
argocd app get checkout-api-staging
argocd app diff checkout-api-staging
argocd app sync checkout-api-staging --prune
argocd app wait checkout-api-staging --health --timeout 300
argocd app history checkout-api-staging
argocd app rollback checkout-api-staging 12
```

`argocd app diff` is the command to put in front of a reviewer. It shows exactly what will change in the cluster, rendered from the commit.

`argocd app rollback` exists, but it creates a local operation that the next sync overwrites. **The durable rollback is `git revert` of the promotion commit**; Argo CD then converges to the reverted state like any other change. Use the CLI rollback for an emergency, then make Git match it.

## Health is not sync

Two independent statuses:

- **Sync status** — does the live state match the desired state? `Synced`, `OutOfSync`, `Unknown`.
- **Health status** — are the resources actually working? `Healthy`, `Progressing`, `Degraded`, `Missing`.

An Application can be `Synced` and `Degraded`: the manifest is exactly what Git says, and the pods are crash-looping. It can also be `OutOfSync` and `Healthy`: someone manually scaled a Deployment and it is serving fine. Both are signals; neither is "deployed successfully".

Argo CD's built-in health checks cover standard resources and the Rollout CRD. For a custom resource without one, or a Job whose completion matters, define a health check in `argocd-cm`. A custom resource with no health check reports `Healthy` as soon as it exists, which is how a failed canary looks green.

## Lab: deploy, drift, self-heal

Use kind and a local fork of the config repo.

```sh
kind create cluster --name gitops
kubectl create namespace argocd
kubectl apply -n argocd -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
kubectl -n argocd port-forward svc/argocd-server 8081:443
```

1. Create the `checkout` namespace and an Application pointing at your config repo.
2. Sync manually, then set `automated.selfHeal: true`.
3. Change a replica count with `kubectl scale`. Watch it revert within the reconciliation interval.
4. Delete a Service. Watch Argo CD recreate it, and note that `prune` did not fight you.
5. Add a PreSync Job that sleeps for 20 seconds. Watch the wave order in the UI.
6. Break the image digest. Confirm the Application reports `Degraded` while remaining `Synced`.

The last two are the states that matter during an incident.

## Checklist

- [ ] Argo CD is installed with a pinned chart version and more than one repo-server replica.
- [ ] The UI is internal, behind SSO; the local admin account is disabled.
- [ ] Every team deploys through an `AppProject` with scoped repos and destinations.
- [ ] Cluster-scoped resources are not creatable by application projects.
- [ ] Applications enable `prune`, `selfHeal`, and a retry policy deliberately.
- [ ] Migrations run as PreSync hooks and are expand/contract compatible.
- [ ] Sync status and health status are both watched and alerted on.
- [ ] Rollback is a tested `git revert`, not only a CLI operation.

Next: [release gradually instead of all at once](/docs/devops/gitops/progressive-delivery).
