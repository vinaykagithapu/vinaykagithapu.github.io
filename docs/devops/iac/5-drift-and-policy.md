---
sidebar_position: 5
slug: drift-and-policy
title: Drift and Policy
description: Detect drift with scheduled plans, reconcile it deliberately, gate infrastructure pull requests with plan review and policy checks, and make destruction hard on purpose.
---

# Drift and Policy

Code can be correct and the environment can still be wrong. Someone widens a security group during an incident, a provider changes a default, or a failed apply leaves half a change behind. **Drift** is the gap between the configuration and reality; **policy** is the set of rules that stops the next change from making it worse.

## How drift happens

| Cause | Example | Typical detection |
|---|---|---|
| Console hotfix | Opening port 5432 to the office IP | Next plan |
| Partial apply | Network updated, database update failed | Next plan |
| External automation | A cost tool deletes idle resources | Next plan |
| Provider change | A new default encryption setting | Provider upgrade plan |
| Manual state edit | Someone "fixes" an attribute in the bucket | Plan error or silent divergence |
| Resource replaced outside Terraform | A managed database restored to a new instance | Plan shows replacement |

Drift is not always an emergency. Sometimes the console change was correct and the code is stale. The danger is not the difference itself; it is not knowing which side is right.

## Detect with a scheduled plan

Terraform's exit codes make drift machine-detectable:

| Exit code | Meaning |
|---|---|
| `0` | Plan succeeded, no changes |
| `1` | Error (auth, syntax, provider, state lock) |
| `2` | Plan succeeded, changes are pending |

```yaml title=".github/workflows/infra-drift.yml"
name: infra-drift

on:
  schedule:
    - cron: '17 6 * * *'
  workflow_dispatch:

permissions:
  contents: read
  id-token: write

jobs:
  plan:
    runs-on: ubuntu-latest
    environment: production-readonly
    defaults:
      run:
        working-directory: infra/environments/production
    steps:
      - uses: actions/checkout@v4

      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: arn:aws:iam::123456789012:role/checkout-tf-plan
          aws-region: eu-west-1

      - uses: hashicorp/setup-terraform@v3
        with:
          terraform_version: '1.10.5'

      - run: terraform init -input=false

      - name: Plan
        id: plan
        run: |
          set +e
          terraform plan -input=false -lock-timeout=5m \
            -detailed-exitcode -out=drift.tfplan
          code=$?
          set -e
          echo "code=$code" >> "$GITHUB_OUTPUT"
          if [ "$code" -eq 1 ]; then
            echo "::error::terraform plan failed"
            exit 1
          fi
          if [ "$code" -eq 2 ]; then
            terraform show -no-color drift.tfplan > drift.txt
            echo "::warning::drift detected in production"
          fi

      - uses: actions/upload-artifact@v4
        if: steps.plan.outputs.code == '2'
        with:
          name: drift-plan
          path: infra/environments/production/drift.txt
          retention-days: 14

      - name: Fail the job on drift
        if: steps.plan.outputs.code == '2'
        run: exit 1
```

The read-only role is deliberate. A drift detector that can apply is a drift detector that can cause an incident.

A plan is not proof of drift by itself: a pending code change also produces exit code 2. Run drift detection from the **deployed commit** on a schedule, not from an open pull request, or compare against the last applied revision. Otherwise every unreleased change looks like drift.

## Reconcile on purpose

When a drift plan appears, decide which side is correct:

```text
Is the manual change intentional and desirable?
├─ Yes → codify it
│         update the configuration, import if needed,
│         plan until empty, merge through review
└─ No  → revert it
          apply the configuration, which restores the declared state
```

Two rules:

1. **Never blind-apply a drift plan.** It may contain a destroy you did not intend, especially if the manual change altered an immutable attribute.
2. **Never leave drift open for weeks.** Plans become noisy, reviewers stop reading them, and the code stops being a reliable description of production.

If the manual change was a legitimate emergency fix, the follow-up is a pull request within the same working day. "We will codify it later" is how the console becomes the real source of truth again.

## Gate the pull request

The infrastructure pipeline mirrors the application pipeline from module 3:

| Stage | Trigger | Output |
|---|---|---|
| Format, validate | Every PR | Fast syntax and type feedback |
| Plan | Every PR | A readable diff, attached as an artifact |
| Policy checks | Every PR | Pass/fail on plan JSON |
| Apply staging | Merge to `main` | Environment updated |
| Plan production | Merge to `main` | Diff for the promotion PR |
| Apply production | Approval | Environment updated |

```yaml title=".github/workflows/infra.yml (plan job)"
name: infra

on:
  pull_request:
    paths: ['infra/**']
  push:
    branches: [main]
    paths: ['infra/**']

permissions:
  contents: read
  id-token: write

jobs:
  plan:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: infra/environments/staging
    steps:
      - uses: actions/checkout@v4

      - uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: arn:aws:iam::123456789012:role/checkout-tf-plan
          aws-region: eu-west-1

      - uses: hashicorp/setup-terraform@v3
        with:
          terraform_version: '1.10.5'

      - run: terraform fmt -check -recursive
      - run: terraform init -input=false
      - run: terraform validate
      - run: terraform plan -input=false -lock-timeout=5m -out=tfplan
      - run: terraform show -no-color tfplan > plan.txt

      - uses: actions/upload-artifact@v4
        with:
          name: tfplan
          path: |
            infra/environments/staging/tfplan
            infra/environments/staging/plan.txt
          retention-days: 5
```

Two cautions about plan artifacts:

- A saved plan can contain sensitive values. Do not publish it from fork pull requests, and set short retention.
- Do not apply a plan artifact downloaded from an untrusted run. Apply jobs should plan and apply in the same trusted context, after the environment approval. The PR plan is evidence for the reviewer, not a file to execute later.

## Policy as code

Plan review catches what a reviewer notices. Policy catches the rules you never want to rely on memory for:

- No public S3 buckets or public database snapshots.
- Encryption at rest on storage and databases.
- No `0.0.0.0/0` ingress to administrative ports.
- Required tags: project, environment, owner.
- Allowed instance classes and regions.
- No deletion protection disabled in production.

`terraform show -json` turns a plan into data that policy engines can read:

```sh
terraform show -json tfplan > plan.json
conftest test plan.json --policy policy/
```

```rego title="policy/terraform.rego"
package terraform

deny[msg] {
  rc := input.resource_changes[_]
  rc.type == "aws_s3_bucket_public_access_block"
  not rc.change.after.block_public_acls
  msg := sprintf("%s must block public ACLs", [rc.address])
}

deny[msg] {
  rc := input.resource_changes[_]
  rc.type == "aws_security_group_rule"
  rc.change.after.cidr_blocks[_] == "0.0.0.0/0"
  rc.change.after.from_port <= 22
  rc.change.after.to_port >= 22
  msg := sprintf("%s exposes SSH to the internet", [rc.address])
}
```

Checkov, Trivy, and tfsec offer ready-made rule sets if writing Rego is too much at the start. The principle matters more than the engine: **policy runs on the plan, before apply, in CI, and its failures block the merge.**

Policy has a failure mode too. A rule that fires on every unrelated change gets an exception, then another, until it is disabled. Keep the rule set small, give each rule an owner, and publish the exception process.

## Make destruction hard

The most expensive mistakes are deletions, and they are usually one keystroke away:

- `prevent_destroy` on stateful resources. It fails the plan; it does not protect against replacement, so read plans.
- `deletion_protection = true` on the database in production.
- Versioning and object lock on the state bucket.
- A separate, rarely used role for destroy operations.
- A reviewed `terraform plan -destroy` before any teardown.
- Backups that do not live inside the stack being destroyed.

```sh
# Review before destroying anything
terraform plan -destroy -out=destroy.tfplan
terraform show destroy.tfplan
```

If the output is longer than you expected, stop. A destroy plan that includes a database, a bucket with artifacts, or the state bucket itself deserves a second reviewer and a maintenance window.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| Drift alert on every open PR | Alert fatigue; real drift ignored | Detect from the deployed commit |
| Applying drift plans automatically | A console mistake becomes permanent | Human decision, then codify or revert |
| Policy rules with no owner | Rules get disabled one by one | Owner, rationale, exception path |
| Plan artifacts applied across workflows | Untrusted file executes with production credentials | Plan and apply in one trusted job |
| Detector role with write access | Detection becomes a change vector | Read-only role |
| `ignore_changes` used to silence drift | The difference is now invisible | Fix the config or the automation |
| Destroy from a laptop with admin rights | No review, no record, no undo | Gated workflow, separate role |

## Lab: create drift, then catch it

1. Apply the staging stack. Confirm `terraform plan -detailed-exitcode` returns `0`.
2. In the console, add an inbound rule to the database security group, or change a tag.
3. Run the plan again. It should return `2` and show the difference.
4. Decide: was the change legitimate? If yes, codify it and merge. If no, apply the configuration and confirm the next plan is empty.
5. Add the Rego policy above and run it against a plan that creates a public bucket. Confirm it fails.
6. Run `terraform plan -destroy` and read the list. Do not apply it.

## Checklist

- [ ] A scheduled plan runs from the deployed commit and alerts on exit code `2`.
- [ ] The drift detector uses a read-only role.
- [ ] Drift is reconciled by codifying or reverting — never by blind apply.
- [ ] Infrastructure pull requests run format, validate, plan, and policy checks.
- [ ] Policy failures block the merge and have named owners.
- [ ] Apply runs only from a trusted workflow, after environment approval.
- [ ] Stateful resources have destroy protection and independent backups.
- [ ] Destroy plans are reviewed before they are applied.

---

Module 4 is complete: the environment is now a reviewed artifact with isolated state, shared modules, and a drift alarm. Module 5 puts the workload on top of this network — running, exposing, scaling, and debugging `checkout-api` on Kubernetes.
