---
sidebar_position: 4
slug: modules-and-environments
title: Modules and Environments
description: Share one module between staging and production roots, make every difference an input, version the module, and use isolated state keys plus ephemeral preview stacks.
---

# Modules and Environments

Page 2 put everything in one root. That works for a demo and fails at the second environment: someone copies the directory, changes three values, and the two copies begin to diverge. Modules fix duplication; separate roots fix isolation. Together they give you environment parity without a shared blast radius.

![A versioned checkout-stack module feeds staging and production roots; the differences are variable values and separate state keys](/img/devops/environment-parity.svg)

## A module is an interface

A module is a directory of Terraform files with three parts:

| Part | Purpose | Stability |
|---|---|---|
| **Inputs** (`variable`) | The contract callers depend on | Stable; changes are versioned |
| **Resources** | The implementation | Private; callers should not care |
| **Outputs** (`output`) | What callers may consume | Stable; additive where possible |

The implementation can change freely as long as the inputs and outputs keep their meaning. That is the whole benefit: one place to fix a bug, one place to add encryption, one place to review.

### Example: a database module

```hcl title="infra/modules/database/variables.tf"
variable "environment" {
  type = string
}

variable "instance_class" {
  type = string
}

variable "multi_az" {
  type    = bool
  default = false
}

variable "backup_retention_days" {
  type    = number
  default = 1

  validation {
    condition     = var.backup_retention_days >= 1 && var.backup_retention_days <= 35
    error_message = "RDS accepts between 1 and 35 days of backup retention."
  }
}

variable "deletion_protection" {
  type    = bool
  default = false
}

variable "subnet_group_name" {
  type = string
}

variable "security_group_ids" {
  type = list(string)
}
```

```hcl title="infra/modules/database/main.tf"
resource "aws_db_instance" "this" {
  identifier = "checkout-${var.environment}"

  engine         = "postgres"
  engine_version = "16.4"
  instance_class = var.instance_class

  allocated_storage     = 50
  max_allocated_storage = 500
  storage_encrypted     = true

  db_name                     = "checkout"
  username                    = "checkout"
  manage_master_user_password = true

  db_subnet_group_name   = var.subnet_group_name
  vpc_security_group_ids = var.security_group_ids

  multi_az                = var.multi_az
  backup_retention_period = var.backup_retention_days
  deletion_protection     = var.deletion_protection

  performance_insights_enabled = true
}

output "endpoint" {
  value     = aws_db_instance.this.address
  sensitive = true
}

output "port" {
  value = aws_db_instance.this.port
}

output "master_user_secret_arn" {
  value = aws_db_instance.this.master_user_secret[0].secret_arn
}
```

Notice what the module does **not** do: it does not read `var.environment` and decide to enable Multi-AZ. The caller passes `multi_az`. Environment branching hidden inside a module is how staging and production quietly stop matching the code you reviewed.

### Calling it

```hcl title="infra/environments/production/main.tf"
module "database" {
  source = "../../modules/database"

  environment           = var.environment
  instance_class        = var.db_class
  multi_az              = var.multi_az
  backup_retention_days = var.backup_days
  deletion_protection   = var.deletion_protect

  subnet_group_name   = module.network.database_subnet_group_name
  security_group_ids = [aws_security_group.database.id]
}
```

```hcl title="infra/environments/production/terraform.tfvars"
environment      = "production"
az_count         = 3
db_class         = "db.r6g.large"
multi_az         = true
backup_days      = 14
deletion_protect = true
```

```hcl title="infra/environments/staging/terraform.tfvars"
environment      = "staging"
az_count         = 1
db_class         = "db.t4g.micro"
multi_az         = false
backup_days      = 1
deletion_protect = false
```

The two roots now differ only in values a reviewer can read in one screen. The module version, resource graph, tagging, encryption, and backup mechanics are identical.

Page 2's single root branched on `var.environment` directly. Once there are two roots, those conditionals become inputs: the root decides, the module obeys.

## Make every difference deliberate

| Difference | Staging | Production | Why it is allowed |
|---|---|---|---|
| AZ count | 1 | 3 | Availability, not correctness |
| NAT gateways | 1 | 3 | Cost vs zone failure tolerance |
| Database class | `db.t4g.micro` | `db.r6g.large` | Load and performance |
| Multi-AZ | Off | On | Failover requirement |
| Backup retention | 1 day | 14 days | Recovery point objective |
| Deletion protection | Off | On | Irreversibility |

Every row is a variable with a reason. If a difference cannot be expressed as an input with a one-line justification, it is probably a fork in disguise.

A useful test: delete the `tfvars` files and diff the two roots. Apart from the backend key and variable values, they should be identical.

## Version the module

Public registry modules use a version constraint:

```hcl
module "network" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "5.8.1"
}
```

Internal modules are fetched from Git, so pin a tag:

```hcl
module "database" {
  source = "git::https://github.com/vinaykagithapu/checkout-infra.git//modules/database?ref=v1.4.0"
}
```

Rules that keep this sane:

- **Never** point production at `?ref=main` or a branch. A merge should not silently change infrastructure in the next plan.
- Tag releases with semantic versions and a short changelog of input/output changes.
- Let Renovate or Dependabot open the version bump. The plan in that PR is the test.
- Apply the bump to staging first; promote the same version to production in a later PR.
- Breaking an input means a major version, even if the resource change is small.

## Promotion is code promotion

There is no state to copy between environments. The artifact is the module version and the root configuration:

```text
PR: bump database module v1.4.0 -> v1.5.0
  ├─ plan staging   (automatic)
  ├─ apply staging  (on merge to main)
  ├─ plan production (same commit, different root)
  └─ apply production (approval gate)
```

This mirrors the image promotion from module 3. In both cases, the thing tested should be the thing shipped. Copying a state file or applying a different commit to production breaks that guarantee.

## Ephemeral preview environments

A pull request that changes infrastructure benefits from a real environment. Keep them cheap and disposable:

- Name everything with the PR number: `checkout-pr-1234`.
- Use a distinct state key: `previews/pr-1234/checkout.tfstate`.
- Tag resources with `ExpiresAt` so a janitor can find them.
- Run `terraform destroy` on PR close and on a nightly TTL sweep.
- Use the smallest instance classes and no production data.

Preview stacks are the right place for workspaces if you prefer them, because isolation is per-PR and failure is cheap. Production still gets its own root and state.

## Anti-patterns

| Anti-pattern | Symptom | Fix |
|---|---|---|
| Copy-pasted environment roots | Fixes land in one environment only | Shared modules, thin roots |
| Module branches on `environment` | The plan differs from the code review | Pass explicit inputs |
| `?ref=main` in production | Unreviewed changes appear in the next plan | Pin a tag |
| One giant module | Every change touches everything | Split by lifecycle and ownership |
| `count = var.enabled ? 1 : 0` everywhere | Unreadable plans and orphaned resources | Separate roots or explicit modules |
| Outputs as a junk drawer | Consumers depend on internals | Small, documented interface |
| No module tests | A bad input breaks production | `validate`, plan in staging, policy checks |

## Lab: extract a module without recreating anything

1. Start with the S3 bucket defined directly in the staging root.
2. Create `modules/artifacts` with the bucket, public-access block, and an output.
3. Replace the inline resource with a `module` block.
4. Run `terraform plan`. It will propose to destroy and recreate the bucket.
5. Fix the addresses with `terraform state mv aws_s3_bucket.artifacts module.artifacts.aws_s3_bucket.this`.
6. Plan again. It must be empty.
7. Add the same module call to the production root with a different bucket suffix.

## Checklist

- [ ] Environments share modules rather than copied resource blocks.
- [ ] Every staging/production difference is an explicit input with a reason.
- [ ] Modules do not branch on environment to change behaviour.
- [ ] Internal modules are pinned to tags, never branches.
- [ ] The same module version is promoted from staging to production.
- [ ] Each environment has an isolated state key and credentials.
- [ ] Preview environments are named, tagged, and destroyed automatically.
- [ ] Module inputs are validated and outputs are a small, stable interface.

Next: [detect drift and enforce policy](/docs/devops/iac/drift-and-policy).
