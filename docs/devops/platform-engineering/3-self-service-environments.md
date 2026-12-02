---
sidebar_position: 3
slug: self-service-environments
title: Self-Service Environments
description: Namespaces, quotas, preview environments, disposable data, and time-to-live cleanup — how to give every team and every branch an isolated place to run without a ticket.
---

# Self-Service Environments

The staging cluster is the most contested real estate in the company. Three teams share one namespace, a fourth deployed over the top on Friday, and the database contains a partial copy of production that nobody is allowed to reset.

Environment self-service replaces that with a **product**: a team asks for an environment the same way it asks for a service — declaratively, in Git — and gets an isolated, bounded, temporary place to run.

## Three kinds of environment

Not every environment deserves the same lifetime or the same controls.

| Kind | Lifetime | Data | Access | Purpose |
|---|---|---|---|---|
| **Preview** | Hours to days, tied to a branch | Seeded fixtures, own schema | Team plus reviewers | Test a pull request end to end |
| **Shared dev / staging** | Weeks, continuously deployed | Anonymised or synthetic | Team, sometimes org | Integrate before production |
| **Production** | Permanent | Real, protected | Scoped roles, audited | Serve customers |

The mistake is treating all three as one long-lived cluster with different names. Preview environments should be cheap and disposable; production should be slow to change and heavily observed. The controls differ because the risk differs.

![Pull request to preview environment flow: ApplicationSet generates a namespace, Argo CD deploys the branch, the URL is posted for review, and the environment is deleted on merge, close, or expiry](/img/devops/preview-environments.svg)

## The namespace is the unit

Kubernetes already gives you the boundary: a namespace with a quota, a limit range, a network policy, and a role binding. Generate all four together so a team cannot get one without the others.

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: checkout-pr-1842
  labels:
    platform.acme.io/team: payments
    platform.acme.io/environment: preview
    platform.acme.io/ttl: "72h"
---
apiVersion: v1
kind: ResourceQuota
metadata:
  name: preview-quota
  namespace: checkout-pr-1842
spec:
  hard:
    requests.cpu: "4"
    requests.memory: 8Gi
    limits.cpu: "8"
    limits.memory: 16Gi
    pods: "20"
    persistentvolumeclaims: "2"
---
apiVersion: v1
kind: LimitRange
metadata:
  name: preview-limits
  namespace: checkout-pr-1842
spec:
  limits:
    - type: Container
      defaultRequest: { cpu: 100m, memory: 128Mi }
      default: { cpu: 500m, memory: 512Mi }
      max: { cpu: "2", memory: 2Gi }
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny
  namespace: checkout-pr-1842
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: team-access
  namespace: checkout-pr-1842
subjects:
  - kind: Group
    name: payments
    apiGroup: rbac.authorization.k8s.io
roleRef:
  kind: ClusterRole
  name: edit
  apiGroup: rbac.authorization.k8s.io
```

The quota is the guardrail that makes self-service safe. Without it, one runaway preview can evict production pods on the same nodes.

## Generating previews from pull requests

Argo CD's ApplicationSet controller can watch a repository's pull requests and generate one Application per branch:

```yaml
apiVersion: argoproj.io/v1alpha1
kind: ApplicationSet
metadata:
  name: checkout-previews
  namespace: argocd
spec:
  goTemplate: true
  goTemplateOptions: ["missingkey=error"]
  generators:
    - pullRequest:
        github:
          owner: acme
          repo: checkout-api
          tokenRef:
            secretName: github-token
            key: token
        requeueAfterSeconds: 60
  template:
    metadata:
      name: 'checkout-pr-{{.number}}'
      labels:
        platform.acme.io/environment: preview
    spec:
      project: previews
      source:
        repoURL: https://github.com/acme/checkout-api.git
        targetRevision: '{{.head_sha}}'
        path: deploy/overlays/preview
      destination:
        server: https://kubernetes.default.svc
        namespace: 'checkout-pr-{{.number}}'
      syncPolicy:
        automated:
          prune: true
          selfHeal: true
        syncOptions:
          - CreateNamespace=true
```

The overlay sets the image digest for that commit and a hostname derived from the pull request number. The same manifests run in preview and production; only the overlay values differ. That is environment parity in practice, not a slogan.

Post the URL where reviewers already are:

```yaml
- name: Comment preview URL
  uses: actions/github-script@v7
  with:
    script: |
      github.rest.issues.createComment({
        ...context.repo,
        issue_number: context.issue.number,
        body: `Preview: https://checkout-pr-${context.issue.number}.preview.acme.dev`
      })
```

A wildcard DNS record and a wildcard certificate cover every preview hostname. Do not create a certificate per pull request; you will hit rate limits and expiry alerts.

## Data without copies of production

The fastest way to make preview environments unsafe is to restore a production dump into them. Customer records, tokens, and personal data follow.

Use one of these instead:

| Approach | How | Trade-off |
|---|---|---|
| **Seeded fixtures** | A deterministic seed script per service | Does not reproduce production quirks |
| **Schema per preview** | One database, one schema or database per PR | Cheap; needs migration discipline |
| **Template database** | Restore a sanitised snapshot on creation | Slower, but realistic |
| **Service virtualisation** | Mock the dependency at the network layer | Hides integration bugs |

Whichever you choose, run migrations as part of the deploy and make the seed idempotent. A preview that requires a manual database step is not self-service.

Never copy production data without anonymisation, and never copy it into a namespace that a contractor or a CI job can read.

## Expiry is a feature

Every preview must have a default death. Two mechanisms, belt and braces:

1. **Lifecycle-driven**: the ApplicationSet deletes the Application when the pull request closes or merges. Argo CD prunes the resources; the namespace is removed by the generator or a cleanup controller.
2. **Time-driven**: a scheduled sweep deletes anything older than its TTL, even if the pull request was forgotten.

```bash
# Delete preview namespaces older than 72 hours. RFC3339 UTC strings sort lexically.
cutoff="$(date -u -d '72 hours ago' +%Y-%m-%dT%H:%M:%SZ)"
kubectl get ns -l platform.acme.io/environment=preview \
  -o jsonpath='{range .items[*]}{.metadata.name}{" "}{.metadata.creationTimestamp}{"\n"}{end}' \
| awk -v cutoff="$cutoff" '$2 < cutoff {print $1}' \
| xargs -r -n1 kubectl delete ns
```

Run the sweep as a CronJob in the platform namespace, with a service account that can delete only labelled namespaces. Log what it deletes; a silent reaper is indistinguishable from a bug.

## Cost controls that do not block work

Preview environments are cheap individually and expensive in aggregate. Keep the default bounded:

- **Quota per namespace**, sized for the service, not the cluster.
- **Scale to zero when idle**, using KEDA's cron scaler or a scheduled replica change.
- **Nightly shutdown** for shared dev and staging, with an override label for teams that need it.
- **Budget alerts** on the preview project, not just the production account.
- **Labels on everything** — team, service, environment, owner — so showback is possible.

```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: checkout-api-hours
spec:
  scaleTargetRef:
    name: checkout-api
  minReplicaCount: 0
  maxReplicaCount: 4
  triggers:
    - type: cron
      metadata:
        timezone: Etc/UTC
        start: "0 7 * * 1-5"
        end: "0 20 * * 1-5"
        desiredReplicas: "2"
```

Cost control is not a separate programme. It is part of the environment product, because an environment that surprises finance gets shut down for everyone.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| One shared staging namespace | Teams deploy over each other | Namespace per team or preview |
| Manual namespace creation | Ticket queue returns | Generate from the service manifest |
| Production dump in preview | Data breach, compliance finding | Fixtures or sanitised snapshot |
| No quota | One preview starves the cluster | ResourceQuota and LimitRange |
| Environments never deleted | Cost creep and orphaned resources | TTL sweep plus PR lifecycle |
| Different manifests per environment | "Works in staging" lies | Same base, small overlays |
| Per-PR certificates | Rate limits and expiry pages | Wildcard DNS and certificate |
| Shared admin kubeconfig | No audit trail, no blast-radius limit | Scoped roles, short-lived credentials |

## Lab: one pull request, one environment

1. Add a `deploy/overlays/preview` overlay to `checkout-api` that derives its hostname and image tag from the commit.
2. Create the ApplicationSet with the pull request generator, scoped to a `previews` Argo CD project.
3. Open a pull request. Confirm a namespace, a deployment, and a reachable URL appear without manual steps.
4. Post the URL as a pull request comment from CI.
5. Seed a disposable database and run the migrations during sync.
6. Close the pull request. Confirm the Application and namespace are removed.
7. Open another pull request, then delete the branch without closing the PR. Confirm the TTL sweep removes it.
8. Set a deliberately small quota and observe the rejection message a developer sees.

## Checklist

- [ ] Teams can create an environment without a ticket.
- [ ] Every environment has a quota, a limit range, and a network policy.
- [ ] Preview environments are tied to a branch and deleted automatically.
- [ ] A TTL sweep catches abandoned environments.
- [ ] Preview data is synthetic or sanitised, never a raw production copy.
- [ ] The same manifests run in every environment, with small overlays.
- [ ] Preview URLs are posted where reviewers work.
- [ ] Idle environments scale down and budgets are alerted.
- [ ] Labels make cost and ownership attributable.

Next: [make the safe default the only default](/docs/devops/platform-engineering/guardrails-and-policy).
