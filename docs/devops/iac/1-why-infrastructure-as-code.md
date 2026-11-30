---
sidebar_position: 1
slug: why-infrastructure-as-code
title: Why Infrastructure as Code
description: Console-built environments drift, cannot be reviewed, and cannot be rebuilt. Declarative infrastructure turns the environment into a reviewed diff that converges from any starting point.
---

# Why Infrastructure as Code

Module 3 ended with a gate in front of production. That gate is theatre if the production environment itself was assembled by hand: the pipeline promotes a digest into a system nobody can reproduce, review, or rebuild at 3 a.m.

Infrastructure as code (IaC) is the practice of describing servers, networks, databases, and permissions in files that live in version control, and letting a tool make the real environment match. The important word is **declarative**: you describe the destination, not the steps.

![Terraform configuration flows through plan and apply to real infrastructure, with a refresh loop feeding actual attributes back into state](/img/devops/iac-convergence.svg)

## The console is not the problem

Clicking through a cloud console is an excellent way to learn what a service does. It is a poor way to run production, for five reasons:

| Problem | What it looks like | Cost |
|---|---|---|
| **No review** | A security group change happens in a browser tab | Nobody can approve or object before it lands |
| **No record** | The console shows *who* changed something, rarely *why* | Incident archaeology starts from zero |
| **No reproduction** | Staging was built by hand six months ago | You cannot rebuild it identically after a loss |
| **Drift** | Someone "fixed" production during an incident | Code and reality disagree silently |
| **No test** | A subnet CIDR overlaps only in production | The mistake is discovered by an outage |

The failure is not that a human touched the console. It is that the change left no artifact a teammate could review, replay, or reverse.

## Declarative beats imperative

An imperative script says *how*:

```sh
aws ec2 create-vpc --cidr-block 10.20.0.0/16
aws rds create-db-instance --db-instance-identifier checkout-staging ...
```

A declarative configuration says *what*:

```hcl
resource "aws_db_instance" "checkout" {
  identifier = "checkout-${var.environment}"
  engine     = "postgres"
  multi_az   = var.environment == "production"
}
```

The difference shows up on the second run. The script creates a second VPC or fails on a name conflict; the declarative tool compares the target to what exists and changes only the gap.

| Property | Imperative script | Declarative configuration |
|---|---|---|
| Re-runnable | Only with hand-written guards | Yes, by construction |
| Ordering | Encoded in the script | Derived from dependencies |
| Partial failure | Resume from an unknown point | Converge from the observed state |
| Review | Read the commands and imagine the result | Read a plan that states the result |
| Drift | Invisible | Detected on the next plan |

Declarative tools are not magic. They still need a **state file** to remember which real object belongs to which block of code, and that file becomes the operational heart of the setup. Module 4 gives it its own page.

## Desired state, actual state, and the diff

Every IaC tool works the same way:

1. **Desired state** — the configuration in Git. Reviewed, versioned, reproducible.
2. **Actual state** — what the provider reports right now.
3. **Recorded state** — the last known mapping between the two, kept by the tool.

A plan computes `desired − actual` and shows the operations required to close the gap. An apply performs them and updates both the real world and the recorded state. Run it again immediately and the plan should be empty. That property — **idempotence** — is what makes automation safe.

The refresh loop matters as much as the apply. Before planning, the tool reads existing resources back from the provider. If someone widened a firewall rule by hand, the next plan reports a diff instead of pretending the world still matches the code. Drift becomes visible rather than mythical.

## What IaC buys you

- **Review before impact.** A plan is a change proposal with a blast radius. It can be attached to a pull request and read by someone who did not write it.
- **Reproducible environments.** Staging can be rebuilt from the same module that built production, with different inputs.
- **Faster recovery.** A lost environment is a pipeline run, not a week of reconstruction.
- **Auditability.** Git history answers who changed what and which review approved it.
- **Testability.** `terraform validate`, policy checks, and plan output run in CI before anything is touched.
- **Consistency at scale.** The hundredth service is provisioned the same way as the second.

## What IaC does not fix

IaC is not a substitute for design. A bad network topology expressed in HCL is still a bad network topology, now with a longer review. Three traps are common:

- **Copy-paste roots.** Two environment directories that diverged six months ago are drift with better formatting.
- **A giant state file.** One apply that touches the network, the database, and every application environment has an enormous blast radius.
- **IaC as a one-time import.** If changes still happen in the console "just this once", the code becomes a historical document.

The practices on the next four pages — plan review, remote state, module composition, drift detection — exist to prevent exactly these outcomes.

## The running example

`checkout-api` already has a container image and a pipeline. Module 4 provisions what the image runs on:

| Resource | Purpose | Introduced |
|---|---|---|
| VPC, subnets, NAT | Network foundation for the cluster | This module |
| RDS Postgres 16 | The application database | This module |
| S3 bucket | Build artifacts and logs | This module |
| IAM OIDC role | Lets GitHub Actions deploy without static keys | This module |
| EKS cluster | Runs the workload | Module 5 |

Terraform is the reference tool because it is common and readable, but the concepts transfer to Pulumi, CloudFormation, CDK, and OpenTofu. OpenTofu is a compatible fork; the HCL and workflow on these pages apply with minor differences.

:::tip Start with the smallest useful stack
Do not begin by importing the whole company. Pick one environment and one service, write the code, and prove the loop: plan, review, apply, plan again (empty). Expand once the loop is boring.
:::

## Lab: find the snowflakes

1. Pick one non-production environment you can inspect.
2. List every resource in it that is **not** described in code.
3. For each, write down who created it, when, and why — from memory or audit logs.
4. Try to rebuild one of them from that description alone.
5. Note where you had to guess. Those guesses are the cost of not having IaC.

## Checklist

- [ ] Production changes go through a reviewed plan, not a console session.
- [ ] Every environment can be rebuilt from versioned configuration.
- [ ] The configuration is declarative and safe to re-run.
- [ ] There is one obvious place to look for how an environment is defined.
- [ ] Exploratory console work is treated as a prototype, then codified or discarded.
- [ ] The team can explain the difference between desired, actual, and recorded state.

Next: [write the first Terraform stack for `checkout-api`](/docs/devops/iac/terraform-basics).
