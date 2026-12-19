---
sidebar_position: 2
slug: pipeline-security
title: Securing the Pipeline
description: CI holds the credentials, runs code from pull requests, and can deploy. Securing it is a boundary problem, not a scanner problem.
image: /img/social/security.png
---

# Securing the Pipeline

The [DevOps track](/docs/devops) builds the delivery path: pull request, build, artifact, cluster, and the practices that keep it fast. It already covers the mechanics of hardening that path — pinned actions, digests instead of tags, SBOMs, signed images, plan review, admission policy.

This page is about the part that sits underneath those mechanics: **the pipeline is a production system with credentials**, and most teams never threat-model it as one.

![Four stages from pull request to cluster. The pull request is untrusted; the CI runner, registry, and cluster sit inside a dashed trust boundary where the credentials live. Each stage lists what it holds and who can change it. A footer band lists what the DevOps track does not give you: OIDC identity, a provenance gate, log and artifact hygiene, and tested break-glass.](/img/devsecops/pipeline-trust.svg)

## What the pipeline can do

A CI system, by design, holds more authority than almost anything else in your estate:

- credentials to push artifacts and deploy
- cloud roles, often broad, often long-lived
- network access from inside your VPC
- the ability to run arbitrary code, supplied by anyone who can open a pull request

That is not a bug in CI. It is what CI is for. The consequence is that **the workflow file is the most privileged code in the repository**, and the review that applies to application code usually does not apply to it.

The usual framing — "shift left" — describes a direction, not a control. Moving a scanner earlier does not reduce what the runner can do. Only identity, provenance, and policy do that.

## The four gaps

The DevOps track gives you the mechanics. These four are the layer above them, and they are where pipeline compromises actually happen.

### 1. Identity: OIDC instead of stored keys

A long-lived cloud key in a CI variable is a credential with no owner, no expiry, and no audience. It works from anywhere, which means a leaked log line is a breach.

Federated identity removes the secret entirely: the CI platform issues a short-lived token that asserts *this repository, this branch, this workflow, this environment*, and the cloud provider trusts that assertion for a role.

```yaml
# the shape, not the exact syntax
permissions:
  id-token: write        # mint the token
  contents: read
# then assume the role with a trust policy that names
# repo + branch (or environment), never "any repo in the org"
```

Two details decide whether this is a control or a gesture:

- **The trust policy must be specific.** `repo:org/*` is the same shared credential with extra steps. Bind to the environment or branch that deploys.
- **The role must be narrow.** Federation changes how the credential is obtained, not what it can do. Combine it with the scoping rules in [Agent Identity and Credentials](/docs/security/securing-ai-agents/agent-identity-and-credentials/the-shared-service-account).

### 2. Provenance: sign, then verify at the door

Signing an image is only useful if something refuses the unsigned one. The DevOps track covers cosign and deploy-by-digest; the gap is the **gate**:

- the admission policy verifies the signature, **and the identity of the builder** — not just that some key signed it
- the policy runs on every path into the cluster, including the one a human uses at 2 a.m.
- promoting an artifact means re-pointing a reference to a digest that already passed, not rebuilding in production

If you can deploy an image that your CI did not build, provenance is a dashboard, not a control.

### 3. Log and artifact hygiene

Secret masking is a denylist, and denylists lose. The leak paths that keep working:

| Path | What happens |
|---|---|
| `set -x` / verbose shells | the command line, with the token in it |
| failure dumps | environment variables printed by a crash |
| artifacts | coverage reports, screenshots, test fixtures, debug bundles |
| URLs | a token in a query string, logged by every proxy on the way |
| cross-branch caches | a poisoned cache entry restored by a trusted branch |

Treat CI logs and artifacts as **public within the org** and design accordingly: no secrets in environment variables at all, fetch at the last moment, scope the token to the single command that needs it, and keep artifacts to a known list.

### 4. Break-glass

The question that separates a plan from a hope: **if the CI system is compromised right now, what do you do?**

You need three things, written and rehearsed:

- **a freeze** — stop deploys without stopping the business, tested like a feature flag
- **a revocation** — invalidate the builder identity, registry credentials, and any tokens it minted
- **a rebuild path** — produce a known-good artifact from source on a trusted builder, without trusting the compromised one

Most teams have the first, assume the second, and have never tried the third.

## The route map

Each risk below is already implemented somewhere in this site. This table says which page does the mechanics, and what to add on top.

| Risk | Mechanics | What to add |
|---|---|---|
| Untrusted code runs with credentials | [Pipeline Hardening](/docs/devops/ci-cd/pipeline-hardening) — action pinning, script injection, CI as a service | who can edit a workflow, and what that identity reaches |
| A tag is not an artifact | [Registries and the Supply Chain](/docs/devops/containers/registries-and-supply-chain) — digests, SBOM, cosign | builder identity in the admission decision |
| Infrastructure changes are code changes | [Drift and Policy](/docs/devops/iac/drift-and-policy) — plan review, destruction guard | the deployer is subject to the same policy |
| The cluster has its own trust boundary | [Guardrails and Policy](/docs/devops/platform-engineering/guardrails-and-policy) — admission, signing, secrets delivery, RBAC | the agent is a principal, not a workload ([Module 5](/docs/security/securing-ai-agents/agent-identity-and-credentials/the-shared-service-account)) |
| Promotion and rollback | [Promotion and Rollback](/docs/devops/gitops/promotion-and-rollback) | rolling back a *compromised* artifact, not just a bad one |
| Something is wrong at 2 a.m. | [Incident Response](/docs/devops/reliability/incident-response) | the pipeline is a suspect, and possibly the vector |

The last row is the one teams skip. During an agent incident, the pipeline that built the agent is part of the blast radius: it holds the credentials that provisioned the agent's identity, and it can rebuild the agent. [Module 7](/docs/security/securing-ai-agents/running-an-agent-security-program/what-a-program-owns) puts it in the registry for exactly this reason.

## Five questions for a ten-minute review

Ask these about the pipeline that ships your most sensitive service. Each one has a wrong answer that is very common.

1. **If I can edit one workflow file, what can I reach?** Read the secrets, roles, and tokens that job gets. If the answer is "the production cloud account", the workflow file is production access.
2. **Where do long-lived credentials still exist?** Every one is a candidate for federation, and every one that stays needs an owner and an expiry.
3. **Can I deploy something the CI did not build?** Try it on a staging cluster. If it works, the provenance gate does not exist.
4. **What is in my logs and artifacts that I would not paste into a ticket?** Open the last failed run and the last uploaded artifact and look.
5. **Who can freeze deploys, and have they done it?** A name and a date, or it is a hope.

## Common mistakes

- **Treating scanners as the program.** SAST and SCA find defects in code; they do not bound what the runner can do.
- **Federating to a wildcard trust policy.** `repo:org/*` is a shared credential with better marketing.
- **`pull_request_target` plus a checkout of PR code.** The job runs with the base repo's secrets and the PR's code. This is the classic CI compromise, and it is still common.
- **Interpolating untrusted strings into `run:`.** A branch name is attacker-controlled text that becomes shell.
- **Signing but not verifying.** A signature nobody checks is a sticker.
- **Giving the runner cluster-admin to unblock a deploy.** You have traded a permissions problem for a permanent one.
- **Masking secrets and calling the logs safe.** Masking fails on encoded, split, or derived values.
- **A break-glass plan nobody has run.** The first execution should not be the incident.

## Checklist

- [ ] Every deploy credential is federated or short-lived, with a specific trust policy.
- [ ] Admission verifies the builder identity, not just a signature.
- [ ] Workflow files require review by someone who understands what the job can reach.
- [ ] No long-lived cloud keys exist in CI variables or repository secrets.
- [ ] Logs and artifacts are treated as org-readable, and reviewed for leaks.
- [ ] Caches are scoped so an untrusted branch cannot poison a trusted one.
- [ ] A deploy freeze and a builder-identity revocation were tested this year.
- [ ] The pipeline that ships an agent is in that agent's blast radius.

Next: [the Securing AI Agents track map](/docs/security/securing-ai-agents/track-map) takes the same boundary thinking to the system the pipeline now deploys.
