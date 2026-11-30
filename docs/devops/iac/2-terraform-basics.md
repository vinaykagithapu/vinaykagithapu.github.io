---
sidebar_position: 2
slug: terraform-basics
title: Terraform Basics
description: A real Terraform stack for checkout-api — providers, resources, modules, variables, outputs, and the plan/apply cycle, including how to read a plan before approving it.
---

# Terraform Basics

This page writes the first real stack for `checkout-api`: a VPC, a Postgres database, an artifact bucket, and the IAM role that lets GitHub Actions deploy. The goal is not to memorise HCL. It is to be able to read a plan and answer one question: **what will this change do to production?**

## The stack

| Piece | Terraform construct | Why it exists |
|---|---|---|
| Network | A VPC module | Subnets, routing, and NAT shared by the cluster and database |
| Database | `aws_db_instance` | Managed Postgres 16, backed up and monitored |
| Artifacts | `aws_s3_bucket` | Build outputs, logs, and long-lived reports |
| CI identity | `aws_iam_role` + OIDC | Short-lived credentials instead of stored keys |
| Cluster | Deferred to module 5 | Runs the container image from module 2 |

One rule before writing anything: **do not put credentials in the repository**. Terraform authenticates through your normal cloud login (SSO, an assumed role, or OIDC in CI).

## Layout

```text
infra/
├── modules/
│   ├── network/
│   ├── database/
│   └── artifacts/
├── environments/
│   ├── staging/
│   │   ├── main.tf
│   │   ├── backend.tf
│   │   └── terraform.tfvars
│   └── production/
│       ├── main.tf
│       ├── backend.tf
│       └── terraform.tfvars
└── README.md
```

The root module is the directory you run `terraform` in. Everything it calls is a child module. The separation matters: a root should compose modules, not contain a hundred resources directly.

## Versions and provider

```hcl title="infra/environments/staging/main.tf"
terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.60"
    }
  }
}

provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = "checkout"
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}
```

Three details:

- `required_version` prevents an older binary from reading state it does not understand.
- `~> 5.60` allows patch and minor updates within major version 5, not a surprise 6.0.
- `.terraform.lock.hcl` **is committed**. It pins provider builds across machines; without it, two engineers can plan against different provider versions.

After `terraform init`, the lock file records checksums for your platform. In mixed-architecture teams, extend it deliberately:

```sh
terraform providers lock -platform=linux_amd64 -platform=darwin_arm64
```

## Network

```hcl title="infra/environments/staging/main.tf"
data "aws_availability_zones" "available" {
  state = "available"
}

data "aws_caller_identity" "current" {}

module "network" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "5.8.1"

  name = "checkout-${var.environment}"
  cidr = "10.20.0.0/16"

  azs              = slice(data.aws_availability_zones.available.names, 0, var.az_count)
  private_subnets  = [for i in range(var.az_count) : cidrsubnet("10.20.0.0/16", 8, 10 + i)]
  public_subnets   = [for i in range(var.az_count) : cidrsubnet("10.20.0.0/16", 8, i)]
  database_subnets = [for i in range(var.az_count) : cidrsubnet("10.20.0.0/16", 8, 20 + i)]

  enable_nat_gateway = true
  single_nat_gateway = var.environment != "production"

  enable_flow_log                      = true
  create_flow_log_cloudwatch_log_group = true
  create_flow_log_cloudwatch_iam_role  = true
}
```

The conditional NAT is a real trade-off, not a trick: one NAT gateway is cheaper and acceptable in staging, where an AZ failure can wait. Production pays for one per AZ so losing a zone does not take out egress.

Using the registry module for a standard VPC is sensible. Writing your own is a lesson in subnet math, not a differentiator. Pin the version — `5.8.1`, not `latest`.

## Database

```hcl title="infra/environments/staging/main.tf"
resource "aws_security_group" "app" {
  name   = "checkout-${var.environment}-app"
  vpc_id = module.network.vpc_id
}

resource "aws_security_group" "database" {
  name   = "checkout-${var.environment}-db"
  vpc_id = module.network.vpc_id

  ingress {
    description     = "Postgres from checkout-api"
    from_port       = 5432
    to_port         = 5432
    protocol        = "tcp"
    security_groups = [aws_security_group.app.id]
  }
}

resource "aws_db_instance" "checkout" {
  identifier = "checkout-${var.environment}"

  engine         = "postgres"
  engine_version = "16.4"
  instance_class = var.db_class

  allocated_storage     = 50
  max_allocated_storage = 500
  storage_encrypted     = true

  db_name  = "checkout"
  username = "checkout"

  # RDS creates and rotates the password in Secrets Manager.
  manage_master_user_password = true

  db_subnet_group_name   = module.network.database_subnet_group_name
  vpc_security_group_ids = [aws_security_group.database.id]

  multi_az                = var.environment == "production"
  backup_retention_period = var.environment == "production" ? 14 : 1
  deletion_protection     = var.environment == "production"
  skip_final_snapshot     = false
  final_snapshot_identifier = "checkout-${var.environment}-final"

  performance_insights_enabled = true
}
```

The `app` security group has no members yet — module 5 attaches it to the workload. Until then, the database rule correctly matches nothing, rather than opening Postgres to the whole VPC.

`manage_master_user_password = true` is the important line. It keeps the password out of Terraform configuration and lets RDS rotate it. The application reads the secret from Secrets Manager at runtime — a pattern module 5 completes.

The remaining differences are declared, not implied: Multi-AZ, retention, and deletion protection are all functions of `var.environment`. Page 4 turns those into explicit inputs.

## Artifacts and CI identity

```hcl title="infra/environments/staging/main.tf"
resource "aws_s3_bucket" "artifacts" {
  bucket = "checkout-artifacts-${data.aws_caller_identity.current.account_id}"
}

resource "aws_s3_bucket_public_access_block" "artifacts" {
  bucket                  = aws_s3_bucket.artifacts.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
  thumbprint_list = ["6938fd4d98bab03faadb97b34396831e3780aea1"]
}

data "aws_iam_policy_document" "deploy_assume" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }

    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }

    condition {
      test     = "StringLike"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:vinaykagithapu/checkout-api:ref:refs/heads/main"]
    }
  }
}
```

The `sub` condition is the security boundary. Without it, any GitHub repository can assume the role. With it, only a workflow on `main` in that one repository can. Attach a narrowly scoped permissions policy — ECR, EKS, and the specific resources this pipeline touches — never `AdministratorAccess`.

## Variables and outputs

```hcl title="infra/environments/staging/variables.tf"
variable "environment" {
  type = string
  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "environment must be staging or production."
  }
}

variable "region" {
  type    = string
  default = "eu-west-1"
}

variable "az_count" {
  type    = number
  default = 1
}

variable "db_class" {
  type = string
}
```

```hcl title="infra/environments/staging/outputs.tf"
output "db_endpoint" {
  value     = aws_db_instance.checkout.address
  sensitive = true
}

output "artifacts_bucket" {
  value = aws_s3_bucket.artifacts.bucket
}
```

Outputs are the module's public API. Keep them few and stable. `sensitive = true` hides a value in CLI output; it does **not** encrypt state, which is why page 3 treats state as a secret.

## The cycle

```sh
terraform init
terraform fmt -check -recursive
terraform validate
terraform plan -out=tfplan
terraform show tfplan
terraform apply tfplan
```

`-out` is not ceremony. It saves the exact plan, and applying that file guarantees the change you reviewed is the change that runs. Between `plan` and `apply`, a provider can refresh and produce a different diff; applying the saved plan removes that window.

### Reading a plan

```text
  # aws_db_instance.checkout will be updated in-place
  ~ resource "aws_db_instance" "checkout" {
      ~ backup_retention_period = 1 -> 7
        id                      = "checkout-staging"
        # (44 unchanged attributes hidden)
    }

Plan: 0 to add, 1 to change, 0 to destroy.
```

| Symbol | Meaning | Question to ask |
|---|---|---|
| `+` | Create | Is this supposed to exist? |
| `~` | Update in place | Is the downtime acceptable? |
| `-/+` | Replace (destroy, then create) | **Why** is replacement required? |
| `+/-` | Replace (create, then destroy) | Will the old and new coexist safely? |
| `-` | Destroy | Is the data backed up? |

Any replacement of a stateful resource deserves a paragraph in the pull request. Changing an RDS `engine_version` major, a subnet CIDR, or an identifier can force one.

## Lifecycle rules

```hcl
resource "aws_db_instance" "checkout" {
  # ...

  lifecycle {
    prevent_destroy = true
  }
}
```

```hcl
resource "aws_s3_bucket" "artifacts" {
  # ...

  lifecycle {
    prevent_destroy = true
  }
}
```

- `prevent_destroy` makes a mistaken `destroy` fail instead of deleting data. It does not protect against a replacement that requires destroy; read plans.
- `create_before_destroy` reduces downtime for replaceable resources, at the cost of temporarily running two.
- `ignore_changes` is a last resort. Every use hides a real difference; document why in a comment.

## Lab: read before you apply

1. In a sandbox account, run the stack above with `az_count = 1`.
2. Save a plan and read every line. Then apply it.
3. Run `terraform plan` again. It must report **no changes**.
4. Change `backup_retention_period` from `1` to `7`. Plan: is it `~` or `-/+`?
5. Change the RDS `engine_version` to a different major. Read why Terraform wants a replacement.
6. Add a tag. Confirm it is an in-place update.
7. Destroy the stack and confirm the state is empty.

## Checklist

- [ ] Provider and Terraform versions are pinned, and the lock file is committed.
- [ ] Credentials come from the environment or OIDC, never from HCL.
- [ ] Resources are grouped into modules; roots compose rather than duplicate.
- [ ] Stateful resources declare backup, encryption, and deletion protection.
- [ ] Plans are saved to a file and applied from that file.
- [ ] Replacements of stateful resources are explained in review.
- [ ] A second plan immediately after apply is empty.

Next: [put state somewhere safe](/docs/devops/iac/state-and-backends).
