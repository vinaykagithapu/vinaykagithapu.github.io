---
sidebar_position: 1
slug: why-gitops
title: Why GitOps
description: Move from push deployments and kubectl habits to a pull-based controller that reconciles the cluster against reviewed Git commits — and understand what that buys and what it does not.
---

# Why GitOps

Module 5 ended with a Deployment you apply by hand. That works until the second person, the second environment, or the first 3 a.m. rollback. The moment more than one human can change a cluster, "what is deployed?" stops having a reliable answer.

GitOps answers it with one rule: **the desired state of the system lives in Git, and a controller inside the cluster makes reality match it.** Deploys become commits. Rollbacks become reverts. Drift becomes a visible diff instead of a rumour.

![Git holds desired state, Argo CD pulls and applies it, and the cluster reports live state back for comparison](/img/devops/gitops-reconcile.svg)

## The problem with push deploys

The typical pipeline from module 3 ends with a step like this:

```sh
kubectl set image deployment/checkout-api api="$IMAGE" -n checkout
```

It works, and it hides four problems:

| Problem | What it looks like |
|---|---|
| **Credentials everywhere** | Every CI job that deploys holds a kubeconfig or cluster-admin token |
| **No record of intent** | The cluster is the only source of truth; nobody can say what *should* be running |
| **Silent drift** | A hotfix applied by hand survives every deploy and is discovered months later |
| **Fragile recovery** | Rebuilding the cluster means replaying pipeline runs and tribal knowledge |

None of these is a tooling failure in the narrow sense. They follow from putting the write permission and the record of intent in different places.

## The pull model

GitOps inverts the direction. CI builds and tests the artifact, then writes a commit that pins the new digest. A controller running **inside** the cluster watches the repository, renders the manifests, and applies them.

```text
CI:      build → test → scan → sign → push image → open PR with new digest
Human:   review and merge the PR
Argo CD: notice the commit → render → diff → apply → report health
```

Consequences that matter:

- **CI has no cluster credentials.** A compromised pipeline can open a pull request; it cannot delete a namespace.
- **The desired state is reviewable.** `git log` is the deployment history, with authors and reasons.
- **Reconciliation is continuous.** A manual edit is detected within the polling interval, not at the next deploy.
- **Recovery is a re-point.** A new cluster plus the same repository reconstructs the workloads.

That last point is the one teams underestimate. With push deploys, the cluster is a pet with a memory. With GitOps, it is a cache of a repository.

## What GitOps is not

| Misconception | Reality |
|---|---|
| "GitOps means CI runs `kubectl apply`" | That is push with extra steps. The controller must pull. |
| "GitOps stores secrets in Git" | It stores *references*; plaintext secrets in Git are an incident waiting for a clone |
| "GitOps replaces Terraform" | Terraform provisions the cluster and cloud resources; GitOps configures what runs in it |
| "GitOps replaces CI" | CI still builds, tests, scans, and signs; it just stops deploying |
| "GitOps makes rollback instant" | Rollback is fast for manifests; a bad migration is still not reversible by a revert |
| "GitOps works for everything" | Imperative one-offs, data restores, and certificate issuance still need runbooks |

The boundary with Terraform is worth stating precisely: **infrastructure that must exist before the cluster does belongs to Terraform; Kubernetes objects belong to GitOps.** The EKS module from module 5 creates the cluster; Argo CD configures what runs inside it. Do not manage the same object in both.

## Repo layout for `checkout-api`

Two reasonable shapes:

**Separate repositories** — the application repo holds source and tests; a `deploy` repo holds manifests for every service.

```text
checkout-api/                  # application repository
  src/
  Dockerfile
  .github/workflows/ci.yml

deploy/                        # configuration repository
  base/checkout-api/
    deployment.yaml
    service.yaml
    ingress.yaml
    kustomization.yaml
  overlays/dev/
  overlays/staging/
  overlays/prod/
```

**One repository with directories** — simpler for a small team, at the cost of coupling application and config history.

Either works. What does not work is one branch per environment. `env/prod` as a long-lived branch guarantees that a fix merged to `main` must be cherry-picked into three branches, and the branches diverge until promotion is a manual merge of unrelated history.

The rule: **environments are overlays over one base, not branches.**

```yaml title="deploy/base/checkout-api/kustomization.yaml"
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - deployment.yaml
  - service.yaml
  - ingress.yaml
```

```yaml title="deploy/overlays/staging/kustomization.yaml"
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: checkout
resources:
  - ../../base/checkout-api
images:
  - name: ghcr.io/vinaykagithapu/checkout-api
    newName: ghcr.io/vinaykagithapu/checkout-api
    digest: sha256:9c02…
patches:
  - target:
      kind: Deployment
      name: checkout-api
    patch: |-
      - op: replace
        path: /spec/replicas
        value: 3
```

The overlay changes the digest, the replica count, and anything else that genuinely differs. It does not fork the manifests.

## Argo CD and Flux

Both are CNCF projects that implement the same model:

| | **Argo CD** | **Flux** |
|---|---|---|
| Model | Central application controller with a UI/API | Set of composable controllers |
| Rendering | Kustomize, Helm, plain YAML, Jsonnet | Kustomize, Helm, OCI artifacts |
| Best fit | Teams that want a visible app catalogue | Teams that prefer small controllers and CLI |
| Progressive delivery | Argo Rollouts | Flagger |
| Multi-cluster | First-class, one control plane | Per-cluster or hub-and-spoke |

This module uses Argo CD because the application view makes the reconciliation model obvious. Nothing in the practices depends on the choice.

## What changes for the team

GitOps moves authority rather than removing it:

- **Nobody has standing cluster-admin.** Access is break-glass, logged, and followed by a revert.
- **Every environment change is a pull request.** Review is the control, not a Slack approval.
- **The diff is the deploy plan.** `argocd app diff` is what a review shows.
- **On-call reads sync status first.** "Synced and Healthy" is the baseline from which incidents are diagnosed.

It also adds obligations: the config repo needs owners, Argo CD is critical infrastructure that must be upgraded and backed up, and secrets need a real story. Page 5 covers those; do not adopt GitOps and skip them.

## Lab: audit your current deploy path

Before installing anything, map what you have:

1. List every place a `kubectl apply`, `helm install`, or cloud console change can reach production.
2. For each, record who or what holds the credential.
3. Find one resource that differs between what Git says and what the cluster runs.
4. Ask: if the cluster were deleted now, how long would a rebuild take, and what would be missing?

If step 4 has no confident answer, the rest of this module is the fix.

## Checklist

- [ ] The desired state of every workload is in a reviewed repository.
- [ ] A controller in the cluster pulls and applies it; CI does not hold cluster credentials.
- [ ] Environments are overlays, not long-lived branches.
- [ ] The boundary with Terraform is written down: cluster and cloud resources vs in-cluster objects.
- [ ] Rollback is defined as reverting a commit, and has been tested.
- [ ] Break-glass access exists, is logged, and is followed by reconciliation.
- [ ] Someone owns the config repository and the controller itself.

Next: [run Argo CD against a real cluster](/docs/devops/gitops/argocd-in-practice).
