---
sidebar_position: 4
slug: guardrails-and-policy
title: Guardrails and Policy
description: Policy as code, admission control, image signing, secrets delivery, RBAC, and cost guardrails that let teams self-serve without making the cluster unsafe.
---

# Guardrails and Policy

Self-service without guardrails is just unsupervised access. The first team that ships a `:latest` image with cluster-admin and a public bucket ruins the model for everyone — not because they were careless, but because nothing stopped them.

A **guardrail** is a constraint that is enforced by the platform, not remembered by the developer. It should be visible, explainable, and cheap to satisfy.

## The guardrail ladder

Put each rule at the earliest layer that can enforce it. Earlier layers give faster feedback and cost less to operate.

| Layer | Mechanism | Feedback speed | Use for |
|---|---|---|---|
| **1. Documented** | README, ADR, checklist | Days | Conventions that need judgement |
| **2. Template** | Golden path default | At scaffold | The shape of a new service |
| **3. CI check** | Lint, scan, policy test | Minutes | Anything detectable before merge |
| **4. Admission, audit** | Policy engine logs violations | At deploy | Rolling out a new rule safely |
| **5. Admission, enforce** | Policy engine rejects | At deploy | Security and cost invariants |
| **6. Runtime** | Scanner, Falco, cost agent | Continuous | Drift and behaviour after deploy |

Do not start at layer 5. A new policy runs in **audit** mode first, so you can see what it would break before it breaks it. Then fix the template, announce the change, and enforce.

## Policy as code

Kyverno is a common choice because policies are Kubernetes resources, not a separate language. This policy covers three defaults every workload should inherit:

```yaml
apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: require-workload-baseline
spec:
  validationFailureAction: Enforce
  background: true
  rules:
    - name: require-requests-and-limits
      match:
        any:
          - resources:
              kinds: [Pod]
      validate:
        message: "Set CPU and memory requests and limits. See /docs/platform/resources."
        pattern:
          spec:
            containers:
              - resources:
                  requests:
                    cpu: "?*"
                    memory: "?*"
                  limits:
                    cpu: "?*"
                    memory: "?*"

    - name: disallow-latest-tag
      match:
        any:
          - resources:
              kinds: [Pod]
      validate:
        message: "Use an immutable tag or digest, not :latest."
        pattern:
          spec:
            containers:
              - image: "!*:latest"

    - name: require-digest
      match:
        any:
          - resources:
              kinds: [Pod]
      validate:
        message: "Pin images by digest: ghcr.io/acme/checkout-api@sha256:..."
        foreach:
          - list: "request.object.spec.containers"
            deny:
              conditions:
                any:
                  - key: "{{ element.image }}"
                    operator: NotMatches
                    value: "^.+@sha256:[a-f0-9]{64}$"
```

Three details make the difference between a guardrail and a wall:

- **The message tells the developer what to do**, with a link. "Validation failed" is not a guardrail; it is a riddle.
- **The rule has an owner and a source of truth.** The policy repository is reviewed like application code.
- **The policy is tested.** A small suite of manifests — one compliant, one violating — runs in CI before the policy reaches the cluster.

## Admission must not take down the cluster

A validating webhook sits in the request path for every pod creation. If it is unavailable and configured to fail closed, nothing schedules.

| Control | Setting |
|---|---|
| **Scope** | Exclude `kube-system`, the policy engine itself, and the CNI |
| **Failure policy** | `Ignore` for availability-related rules; `Fail` only for security invariants |
| **Timeout** | Short, and monitored |
| **Availability** | At least two replicas, PodDisruptionBudget, priority class |
| **Observability** | Latency and error rate of the webhook are platform SLOs |
| **Rollout** | Audit first, then enforce namespace by namespace |

The platform team is on call for the admission path. A policy engine outage is a production incident even when no application changed.

## Signatures and supply chain

Policy is stronger when it verifies **what** is deployed, not only how it is labelled. Sign the image in CI and verify it at admission.

```bash
# In CI, after the image is pushed by digest.
cosign sign ghcr.io/acme/checkout-api@sha256:6f1c...

# Anywhere, verify the identity that produced it.
cosign verify \
  --certificate-identity-regexp '^https://github.com/acme/checkout-api/.github/workflows/ci.yaml@refs/heads/main$' \
  --certificate-oidc-issuer https://token.actions.githubusercontent.com \
  ghcr.io/acme/checkout-api@sha256:6f1c...
```

```yaml
apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: verify-checkout-images
spec:
  validationFailureAction: Enforce
  rules:
    - name: verify-keyless-signature
      match:
        any:
          - resources:
              kinds: [Pod]
              namespaces: [checkout]
      verifyImages:
        - imageReferences:
            - "ghcr.io/acme/checkout-api*"
          attestors:
            - entries:
                - keyless:
                    subject: "https://github.com/acme/checkout-api/*"
                    issuer: "https://token.actions.githubusercontent.com"
```

The supply chain around the signature matters as much as the signature:

| Artifact | Tool | Stored with |
|---|---|---|
| **SBOM** | Syft | Attached attestation |
| **Provenance** | SLSA generator | Attached attestation |
| **Signature** | Cosign, keyless OIDC | Registry |
| **Vulnerability scan** | Trivy, Grype | CI results and admission |
| **Policy decision** | Kyverno, OPA Gatekeeper | Cluster events |

Signing an image that was built from an unreviewed branch proves only that the branch built it. Bind the identity to the protected branch and the workflow, and require review before merge.

## Secrets

The rule is simple: **no secret in Git, and no long-lived cloud key in the cluster.**

```yaml
apiVersion: external-secrets.io/v1
kind: ExternalSecret
metadata:
  name: checkout-db
  namespace: checkout
spec:
  refreshInterval: 1h
  secretStoreRef:
    name: aws-secrets-manager
    kind: ClusterSecretStore
  target:
    name: checkout-db
  data:
    - secretKey: DATABASE_URL
      remoteRef:
        key: prod/checkout/db
        property: url
```

The External Secrets Operator runs with a workload identity that can read only the paths it needs. The application's ServiceAccount does not need AWS credentials at all; it receives a Kubernetes Secret that is refreshed and rotated.

| Control | Why |
|---|---|
| **Workload identity (IRSA)** | No static access keys in the cluster |
| **Path-scoped read policy** | A compromised operator reads one service, not all |
| **Short refresh interval** | Rotation reaches pods without a redeploy |
| **Encrypted etcd** | A control-plane compromise does not expose secrets |
| **No secrets in env vars of debug pods** | `kubectl exec` and crash dumps leak them |
| **Audit on `get secrets`** | Detect unusual access |

SOPS with a KMS key is a reasonable alternative for GitOps-managed configuration, provided the decryption key is itself managed and audited. What does not work is a base64 string in a public repository with a comment saying "encrypted".

## RBAC and tenancy

Self-service means teams can act without asking. It does not mean they can act on each other.

```bash
# What can this workload actually do?
kubectl auth can-i --list \
  --as=system:serviceaccount:checkout:checkout-api \
  -n checkout
```

| Role | Scope | Grant |
|---|---|---|
| **Service account** | Its namespace | Read config, write its own resources |
| **Developer** | Team namespaces | `edit`, no RBAC or namespace deletion |
| **Tech lead** | Team namespaces | `admin`, including role bindings |
| **Platform** | Cluster | Break-glass, audited, time-bound |
| **CI** | Registry and Git | Push images, open promotion PRs, no cluster write |

Avoid shared kubeconfigs and long-lived cluster-admin tokens. Use short-lived credentials from the identity provider, and make elevation visible in audit logs. A platform that cannot answer "who deleted that namespace?" is not ready for self-service.

## Cost guardrails

Cost is a reliability property: the bill is the one alert nobody routes to an on-call engineer until it is too late.

- **Label every workload** with team, service, environment, and cost centre.
- **Quota the namespaces**, as in module 3, so a preview cannot consume the cluster.
- **Alert on budget burn** per team and per environment, not only account-wide.
- **Show back** the cost in the catalogue or a dashboard the team already uses.
- **Review idle resources** — unattached volumes, old images, over-provisioned requests — on a schedule.

```yaml
metadata:
  labels:
    app.kubernetes.io/name: checkout-api
    platform.acme.io/team: payments
    platform.acme.io/environment: production
    platform.acme.io/cost-center: "cc-4412"
```

A label that is not enforced will be missing on the workload that matters. Add it to the template and to the admission policy.

## Exceptions without fragmentation

Every policy needs an escape hatch, or teams will route around the platform entirely. Make the exception a first-class object with an owner and an expiry:

```yaml
apiVersion: kyverno.io/v2beta1
kind: PolicyException
metadata:
  name: checkout-gpu-workload
  namespace: checkout
spec:
  exceptions:
    - policyName: require-workload-baseline
      ruleNames: [require-requests-and-limits]
  match:
    any:
      - resources:
          kinds: [Pod]
          namespaces: [checkout]
```

The exception is reviewed, visible in the cluster, and expires when the namespace or the review date passes. A permanent exception is a policy change waiting to be written.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| Enforce 50 new policies at once | Mass breakage, platform trust lost | Audit, fix templates, then enforce |
| Vague rejection messages | Developers guess or give up | Actionable message with a link |
| Webhook fails closed for everything | Cluster-wide scheduling outage | Scope, replicas, PDB, `Ignore` where safe |
| Secrets in Git "because SOPS" | Key management becomes the weak point | Managed identity and audited store |
| Shared cluster-admin | No attribution, maximum blast radius | Scoped roles, short-lived elevation |
| Policies with no owner | Stale rules block legitimate work | Policy repo, review, expiry |
| Cost labels optional | Showback is fiction | Template and admission enforcement |

## Lab: enforce one default end to end

1. Write a policy requiring resource requests and limits. Run it with `validationFailureAction: Audit`.
2. Deploy `checkout-api` without requests. Find the violation in the policy report.
3. Add the defaults to the service template, then re-run the audit. Confirm zero violations for new services.
4. Switch the policy to `Enforce`. Try to deploy a pod without limits and read the error as a developer would.
5. Sign the image in CI with keyless OIDC and verify it with `cosign verify`.
6. Add an admission rule that rejects unsigned images in the `checkout` namespace.
7. Create a `PolicyException` for one legitimate workload, with an owner and a review date.
8. Break the policy engine on purpose in a test cluster. Confirm workloads still schedule according to the failure policy.

## Checklist

- [ ] Every guardrail is enforced at the earliest viable layer.
- [ ] New policies start in audit mode and have an owner.
- [ ] Rejection messages say what to change and link to the fix.
- [ ] Admission webhooks are scoped, replicated, and monitored.
- [ ] Images are signed, and signatures are verified at admission.
- [ ] SBOM and provenance are attached to the image.
- [ ] No static cloud credentials or plaintext secrets live in the cluster.
- [ ] RBAC is namespace-scoped, and elevation is audited.
- [ ] Workloads carry team, service, environment, and cost labels.
- [ ] Exceptions are visible, owned, and expire.

Next: [measure the platform like the product it is](/docs/devops/platform-engineering/operating-the-platform).
