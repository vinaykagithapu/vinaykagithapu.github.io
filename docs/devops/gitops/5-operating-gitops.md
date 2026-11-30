---
sidebar_position: 5
slug: operating-gitops
title: Operating GitOps
description: Bootstrap and recover a cluster from Git, scope tenants with projects and RBAC, handle secrets without plaintext, and monitor the controller that now sits on your deploy path.
---

# Operating GitOps

Argo CD is not a sidecar. It is the component that turns commits into running software, which makes it critical infrastructure with the same obligations as the cluster: bootstrap, access control, secrets, upgrades, monitoring, and disaster recovery.

This page is the operational half of the module. The happy path was page 2; this is what keeps it true in six months.

## Bootstrap from nothing

A cluster that requires manual Argo CD setup is not reproducible. Automate the first install and let it install everything else.

```text
infra/            # Terraform: VPC, EKS, RDS, IAM (module 4)
bootstrap/        # one-time: Argo CD install + root application
deploy/           # everything Argo CD manages
```

The bootstrap layer is intentionally small:

```sh
helm install argo-cd argo/argo-cd -n argocd --create-namespace \
  --version <pinned-chart-version> -f bootstrap/argo-values.yaml
kubectl apply -f bootstrap/root-app.yaml
```

The root application points at a directory of applications:

```yaml title="bootstrap/root-app.yaml"
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: root
  namespace: argocd
spec:
  project: default
  source:
    repoURL: https://github.com/vinaykagithapu/deploy.git
    targetRevision: main
    path: argocd/apps
  destination:
    server: https://kubernetes.default.svc
    namespace: argocd
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
```

This is the **app-of-apps** pattern: Argo CD manages the Applications that manage the workloads. Adding a service is a commit to `argocd/apps/`, not a `kubectl apply` against the Argo CD namespace.

For fleets, an `ApplicationSet` generates Applications from the repository structure:

```yaml title="argocd/apps/checkout.yaml"
apiVersion: argoproj.io/v1alpha1
kind: ApplicationSet
metadata:
  name: checkout
  namespace: argocd
spec:
  generators:
    - git:
        repoURL: https://github.com/vinaykagithapu/deploy.git
        revision: main
        directories:
          - path: overlays/*/checkout-api
  template:
    metadata:
      name: 'checkout-api-{{path[1]}}'
    spec:
      project: checkout
      source:
        repoURL: https://github.com/vinaykagithapu/deploy.git
        targetRevision: main
        path: '{{path}}'
      destination:
        server: https://kubernetes.default.svc
        namespace: checkout
      syncPolicy:
        automated:
          prune: true
          selfHeal: true
```

Be careful with `directories` generators and `prune`: a renamed directory can delete an Application and, with finalizers, its workloads. Preview the generated set before enabling automated sync on a new generator.

## Disaster recovery is the point

Test this before you need it:

1. Destroy a non-production cluster with Terraform.
2. Recreate it with the same Terraform root.
3. Install Argo CD from the pinned chart.
4. Apply the root application.
5. Measure how long until every Application is `Synced` and `Healthy`.
6. List what did **not** come back.

Step 6 is the honest part. Typically missing:

- **Secrets** held only in the cluster or a controller's memory
- **PVC data** not covered by a backup
- **DNS records** and certificates created out of band
- **External resources** (buckets, queues) created manually
- **Argo CD's own state** — projects, repository credentials, SSO config

Back up the Argo CD namespace with Velero or an equivalent, and store repository credentials and SSO secrets in a secret manager so bootstrap can retrieve them. The target is a documented RTO, not a hope.

| Tier | Rebuild method | Expected RTO |
|---|---|---|
| Workloads and config | Root application sync | Minutes |
| Cluster and network | Terraform apply | Tens of minutes |
| Database | Restore from snapshot | Depends on size; test it |
| Secrets | External secret store | Minutes, if accessible |

## Multi-tenancy without a second cluster

Shared clusters are cheaper and harder. The controls that make them defensible:

- **One AppProject per team**, with scoped `sourceRepos` and `destinations`.
- **No cluster-scoped resources** for application projects (`clusterResourceWhitelist: []`).
- **Namespaces owned by the platform**, created by Terraform or a namespace chart, not by applications.
- **ResourceQuota and LimitRange** per namespace, so one team cannot starve the others.
- **NetworkPolicy** default-deny, from module 5.
- **Argo CD RBAC** mapped to identity-provider groups, with project-scoped roles.

```yaml title="argocd-rbac-cm (excerpt)"
data:
  policy.csv: |
    p, role:checkout-dev, applications, get, checkout/*, allow
    p, role:checkout-dev, applications, sync, checkout/checkout-api-dev, allow
    p, role:checkout-dev, applications, sync, checkout/checkout-api-prod, deny
    g, checkout-developers, role:checkout-dev
  scopes: "[groups]"
```

A useful test: log in as a developer and try to sync another team's production application, create a ClusterRole, and read a Secret in a namespace you do not own. All three should fail.

Strict multi-tenancy may still call for separate clusters when teams have different upgrade cadences, compliance boundaries, or noisy-neighbour risk. GitOps makes many clusters manageable; it does not make sharing free.

## Secrets without plaintext

GitOps says configuration lives in Git. Secrets are configuration with a blast radius, and base64 is not encryption.

| Approach | How it works | Trade-off |
|---|---|---|
| **External Secrets Operator** | Git stores a reference; the operator pulls from AWS Secrets Manager or Vault | Requires access from the cluster; rotation is central |
| **SOPS + age/KMS** | Encrypted values committed to Git, decrypted at render time | Key management and rotation are yours |
| **Sealed Secrets** | A controller decrypts sealed values committed to Git | Cluster-bound keys; re-sealing for a new cluster |
| **Plain Secret manifest** | Committed base64 | Never; assume it is public |

For `checkout-api`, External Secrets is the cleanest fit: module 5 already references an `ExternalSecret`, and module 4's RDS password lives in Secrets Manager. The repository contains the reference, not the value.

Rules that apply to every option:

- The decrypting key or role is itself a secret; give it the narrowest scope that works.
- Rotate on a schedule, and test that a rotated credential reaches pods without a rebuild.
- Do not echo secrets in CI logs, sync output, or `kubectl describe`.
- A secret in a Helm values file is still a secret in Git history. Deleting it later does not remove it from the clone.

## Upgrade the controller deliberately

Argo CD has cluster-admin-equivalent reach by design. Treat its upgrade like a database upgrade:

1. Read the release notes for breaking changes and CRD updates.
2. Upgrade a non-production instance first.
3. Check the CRD versions applied with the chart; stale CRDs cause silent field loss.
4. Run a sync and a rollback in the test instance.
5. Upgrade production during a window, with the rollback command ready.

Pin the chart version in the bootstrap values. `helm upgrade --reuse-values` with a floating chart is how a Tuesday afternoon becomes an incident.

## Monitor the thing that deploys

If Argo CD stops reconciling, nothing looks broken until the next deploy — or until drift goes uncorrected.

Alert on:

| Signal | Why |
|---|---|
| Application `OutOfSync` for > 15 minutes | A commit did not apply, or drift is unreconciled |
| Application `Degraded` for > 5 minutes | The running state is unhealthy |
| Sync failed with repeated retries | Bad manifest, missing CRD, or permission |
| Controller/repo-server error rate or restarts | The control plane of delivery is sick |
| Reconciliation queue latency | Commits are queuing behind a problem |
| Certificate expiry for the Argo CD endpoint | The UI and CLI stop working |

Argo CD Notifications or your existing alerting stack can route these. Route production sync failures to the team that owns the service, not only to the platform team; the platform can fix Argo CD, but it cannot decide whether the manifest is correct.

## Monorepo or polyrepo

| | **Monorepo** | **Polyrepo** |
|---|---|---|
| Atomic change across services | Easy | Coordinated PRs |
| Access control | Coarse; path-based at best | Repo-level |
| CI cost | Needs path filters | Naturally scoped |
| Argo CD load | One large repo, many paths | Many repos, one credential each |
| Best fit | Small platform team, tightly coupled services | Many teams, independent lifecycles |

Neither is a GitOps decision. Pick based on ownership. What matters is that there is exactly one authority per object — if two repositories both define the `checkout` namespace, the last sync wins and nobody can explain the result.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| Argo CD installed by hand, undocumented | Cannot rebuild; drift in the controller itself | Bootstrap from a pinned chart |
| Local admin account in production | Shared credential, no attribution | SSO, disable admin |
| One project for everything | Any team can deploy anywhere | AppProject per team |
| Plaintext secrets in Git | Credential leak in every clone | External Secrets, SOPS, or Sealed Secrets |
| `prune: true` on an unvalidated generator | A rename deletes workloads | Preview the ApplicationSet |
| No DR rehearsal | RTO is a guess | Destroy and rebuild a cluster |
| Alerting only on app health | Argo CD failure is invisible | Alert on sync and controller health |
| Floating chart version | Unplanned upgrade | Pin, test, upgrade in a window |
| Two sources of truth | Objects flip between definitions | One owner per resource |

## Lab: rebuild from Git

1. Note every Application's sync and health status.
2. Save the Argo CD namespace with your backup tool.
3. Delete the kind cluster.
4. Recreate it, install the pinned Argo CD chart, and apply the root application.
5. Time the recovery to all Applications `Synced` and `Healthy`.
6. Compare the list to step 1; investigate anything missing.
7. Rotate one secret and confirm pods receive the new value without a rebuild.

```sh
argocd app list -o wide
kubectl get applications -n argocd -o custom-columns=NAME:.metadata.name,SYNC:.status.sync.status,HEALTH:.status.health.status
```

## Checklist

- [ ] Argo CD is bootstrapped from a pinned chart and a root application.
- [ ] A full cluster rebuild from Git has been timed, not estimated.
- [ ] Argo CD's own state and repository credentials are backed up.
- [ ] Each team has a scoped AppProject; applications cannot create cluster-scoped resources.
- [ ] Namespaces, quotas, and network policy are platform-owned.
- [ ] Secrets are references or encrypted values, never plaintext.
- [ ] The controller's version is pinned and its upgrade path is tested.
- [ ] Sync failures, drift, and controller health are alerted on.
- [ ] Exactly one repository owns each object.

---

Module 6 closes the loop from module 5: `checkout-api` is now delivered by commits, released gradually, and recoverable from Git. Module 7 makes the analysis meaningful — instrumenting the service, collecting metrics, logs, and traces, and defining SLOs that turn "healthy" into a number.
