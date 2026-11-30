---
sidebar_position: 3
slug: state-and-backends
title: State and Remote Backends
description: Terraform state maps code addresses to real resource IDs. Keep it remote, locked, encrypted, and versioned — and understand why it contains secrets and defines your blast radius.
---

# State and Remote Backends

Terraform does not discover your infrastructure by name. It keeps a **state file** that maps each block of configuration to the real resource it created. Lose the file and Terraform thinks nothing exists; corrupt it and the next apply can duplicate or delete production.

![Configuration reads state to plan, apply writes state and the real world, and refresh reads actual attributes back into state; the backend is locked, encrypted, and versioned](/img/devops/state-map.svg)

## What state actually contains

State is JSON, but it is easier to think of it as three things:

| Content | Example | Consequence |
|---|---|---|
| **Address → ID** | `aws_db_instance.checkout` → `checkout-staging` | The link between code and reality |
| **Attributes** | Endpoint, ARN, CIDR, security group IDs | Outputs and cross-resource references |
| **Dependencies** | Which resource was created before which | Correct ordering on change |

It also contains **sensitive values in clear text**: generated passwords, tokens, private keys, and connection strings. `sensitive = true` hides a value from CLI output and plan diffs; it does not encrypt the state file. Treat the state bucket as a secrets store with a very small reader list.

## Why local state fails

`terraform plan` on a laptop works until the second person joins.

| Failure | What happens |
|---|---|
| **Lost file** | Terraform plans to create everything again; applying duplicates resources |
| **Stale copy** | Two engineers hold different views of the world and both apply |
| **No lock** | Two applies interleave and write conflicting state |
| **Committed state** | Secrets enter Git history, where they are effectively permanent |
| **No history** | A bad write cannot be rolled back to the previous version |

The fix is a **remote backend**: state stored in a shared, locked, encrypted, versioned location that every operator and CI runner reads.

## S3 backend with native locking

```hcl title="infra/environments/staging/backend.tf"
terraform {
  backend "s3" {
    bucket       = "checkout-tfstate-123456789012"
    key          = "staging/checkout.tfstate"
    region       = "eu-west-1"
    encrypt      = true
    use_lockfile = true
  }
}
```

`use_lockfile = true` uses an S3 lock object and requires Terraform 1.10 or newer. On older versions, add a DynamoDB table with `dynamodb_table = "checkout-tfstate-lock"`; that mechanism still works but is on the way out.

The backend block cannot use variables. For multiple environments, either repeat the block with a different `key`, or leave it empty and pass values at init time:

```hcl title="infra/environments/staging/backend.tf"
terraform {
  backend "s3" {}
}
```

```sh
terraform init \
  -backend-config="bucket=checkout-tfstate-123456789012" \
  -backend-config="key=staging/checkout.tfstate" \
  -backend-config="region=eu-west-1" \
  -backend-config="encrypt=true" \
  -backend-config="use_lockfile=true"
```

The second form keeps one backend implementation and makes the environment explicit in CI. The trade-off is that a bare `terraform init` uses the last configuration, which can surprise someone in a hurry.

### Bootstrapping the bucket

The state bucket cannot manage itself. Create it once, outside the stack it stores:

1. A tiny `bootstrap/` root with **local** state that creates the bucket, versioning, encryption, and public-access block.
2. Commit the bootstrap code and run it once per account.
3. From then on, every other root uses the remote backend.

Do not skip bucket versioning. It is the difference between recovering from a bad state write and rebuilding the environment.

```hcl title="infra/bootstrap/main.tf"
data "aws_caller_identity" "current" {}

resource "aws_s3_bucket" "tfstate" {
  bucket = "checkout-tfstate-${data.aws_caller_identity.current.account_id}"
}

resource "aws_s3_bucket_versioning" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "aws:kms"
    }
  }
}

resource "aws_s3_bucket_public_access_block" "tfstate" {
  bucket                  = aws_s3_bucket.tfstate.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}
```

## Locking and concurrency

`plan` and `apply` acquire a lock before reading state. A second run gets:

```text
Error: Error acquiring the state lock

Lock Info:
  ID:        8f3c2a1e-...
  Path:      staging/checkout.tfstate
  Operation: OperationTypeApply
  Who:       ci@runner-07
  Created:   2026-11-30 09:14:02Z
```

Read the `Who` and `Operation` fields before doing anything. If a CI job died mid-apply, the lock may be genuinely stale; if a teammate is running an apply, waiting is the correct action.

```sh
# Only after confirming no apply is running
terraform force-unlock 8f3c2a1e-...
```

Never make `force-unlock` part of a script. It converts a safety mechanism into a race condition.

## Workspaces or separate roots?

Terraform workspaces store multiple states in one backend, selected by `terraform workspace select`. They are convenient for short-lived, identical environments and a poor default for production isolation.

| Concern | Workspaces | Separate roots |
|---|---|---|
| Accidental target | One command selects the wrong environment | The directory determines the target |
| Configuration drift | Same code, different variables hidden in workspace | Differences are visible in `tfvars` |
| Access control | One backend, one credential scope | Separate buckets, roles, and approvals |
| Blast radius | Shared backend and module versions | Isolated state per environment |
| CI clarity | `-workspace=production` in a script | A distinct job and approval per root |

The recommendation for `checkout-api` is **one root per environment**, each with its own state key. Workspaces remain useful for per-developer sandboxes and ephemeral preview stacks where strict isolation is not the point.

## Secrets in state

You cannot fully avoid secrets in state, but you can shrink the problem:

- Prefer resources that **manage** secrets out of band: `manage_master_user_password = true` for RDS, IAM-generated credentials, or references resolved at runtime.
- Never write a secret into a variable with a default, a `tfvars` file, or a `local`.
- Mark outputs `sensitive`, and remember this only affects display.
- Encrypt the backend with a customer-managed KMS key and restrict `s3:GetObject` to the deploy roles.
- Rotate anything that has ever been in state if the bucket's access was widened.
- Do not use `terraform output -json` in logs; it prints sensitive values.

If a provider offers write-only arguments or ephemeral resources, prefer them: the value is used during apply but not persisted in state. Availability varies by provider version, so check the resource documentation rather than assuming.

## State surgery

State operations are legitimate, but they are surgery. Take a backup first — versioning gives you one, and `terraform state pull > backup.tfstate` gives you another.

```sh
terraform state list
terraform state show aws_db_instance.checkout

# Rename or move without touching the real resource
terraform state mv module.database.aws_db_instance.checkout \
  module.database.aws_db_instance.primary

# Adopt a resource that already exists
terraform import aws_s3_bucket.artifacts checkout-artifacts-123456789012

# Forget a resource without deleting it
terraform state rm aws_s3_bucket.legacy
```

| Command | Touches real infrastructure? | Use for |
|---|---|---|
| `state list` / `state show` | No | Inspection |
| `state mv` | No | Refactoring addresses and modules |
| `state rm` | No | Handing a resource to another stack |
| `import` | No | Adopting existing resources |
| `apply -replace=...` | Yes | Forcing recreation (replaces `taint`) |
| `apply -refresh-only` | No | Updating state from reality (replaces `refresh`) |

`state rm` is not a delete. It tells Terraform to forget the object; the object keeps running and its bill keeps arriving.

After `import` or `state mv`, always run a plan. It should be empty. A non-empty plan means the imported attributes or the new address do not match the configuration, and applying it may change the resource.

## Split state by blast radius

One state file for everything means one lock, one failure domain, and one plan that can destroy the network while updating a tag. Split along change frequency and ownership:

```text
network/      shared VPC, subnets, DNS        (rarely changes)
data/         RDS, buckets, secrets           (changes with care)
cluster/      EKS control plane and node pool (module 5)
apps/         per-service workloads           (changes often)
```

Cross-stack reads should be explicit. Prefer a `data` source that looks up the VPC by tag, or a published SSM parameter, over importing another stack's entire state with `terraform_remote_state`. The latter works, but it couples every consumer to one state's internal outputs and read permissions.

## Lab: move a resource between addresses

1. In a sandbox, create an S3 bucket directly in the root module.
2. `terraform state list` and note the address.
3. Move it into a module block in code without changing its real name.
4. `terraform state mv aws_s3_bucket.artifacts module.artifacts.aws_s3_bucket.this`.
5. Run `terraform plan`. It must be empty — no create, no destroy.
6. Run a second plan with `TF_LOG=INFO` and confirm it used the remote backend and acquired a lock.

## Checklist

- [ ] State is remote, not on a laptop.
- [ ] The backend is encrypted, versioned, and access-controlled.
- [ ] Locking is enabled, and `force-unlock` is a manual last resort.
- [ ] Each environment has an isolated state key.
- [ ] Secrets are minimised and never printed, even when marked sensitive.
- [ ] State changes (`mv`, `import`, `rm`) are followed by an empty plan.
- [ ] State is split so one apply cannot take down unrelated systems.
- [ ] A state backup exists before any surgery.

Next: [compose modules for staging and production](/docs/devops/iac/modules-and-environments).
