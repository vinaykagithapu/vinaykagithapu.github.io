---
sidebar_position: 1
slug: why-kubernetes
title: Why Kubernetes
description: Orchestration is a control loop over desired state. Understand what the cluster guarantees, how EKS fits the checkout-api stack, and when a simpler runtime is the better answer.
---

# Why Kubernetes

Module 4 ended with a network, a database, and an identity for CI. The image from module 2 is still sitting in a registry. This module makes it run, reachable, scalable, and debuggable.

Kubernetes is not a server you configure once. It is a **control loop**: you declare the desired state, and controllers continuously compare it with what is actually running. That single idea explains scheduling, self-healing, rolling updates, and most of the operational behaviour that follows.

![Desired state enters the control plane, which schedules pods onto worker nodes; nodes report status back and controllers reconcile](/img/devops/k8s-control-loop.svg)

## What orchestration has to do

Running one container on one VM is easy. Keeping a service running across a fleet is a list of hard guarantees:

| Guarantee | Without orchestration | With a controller |
|---|---|---|
| **Scheduling** | You pick a machine by hand | The scheduler fits requests to capacity |
| **Self-healing** | A dead process pages someone | A replacement pod is created |
| **Service discovery** | Hard-coded IPs in config | Stable Service names and endpoints |
| **Rollouts** | Stop, replace, hope | Rolling replacement gated by readiness |
| **Scaling** | Resize the VM | Replica count follows a signal |
| **Declared state** | A runbook in someone's head | A versioned manifest in Git |

Kubernetes provides these through a small set of objects plus a large ecosystem of controllers. The ecosystem is the power and the cost: a cluster is a platform, and platforms need owners.

## The objects you actually touch

| Object | What it represents | Owner |
|---|---|---|
| **Pod** | One or more containers with a shared network and lifecycle | Controllers, almost never you |
| **ReplicaSet** | A stable count of identical pods | The Deployment controller |
| **Deployment** | Rollout policy and revision history for a stateless workload | You |
| **Service** | A stable virtual IP and DNS name for a set of pods | You |
| **Ingress / Gateway** | HTTP routing from outside the cluster | You or the platform team |
| **ConfigMap / Secret** | Configuration injected into pods | You |
| **Namespace** | A scope for names, RBAC, quotas, and policy | The platform team |

The hierarchy matters: a Deployment owns a ReplicaSet, which owns Pods. You edit the Deployment; the controllers do the rest. Deleting a Pod is not a fix — it is a request for the ReplicaSet to create another one.

## The cluster for `checkout-api`

Module 4 deferred the cluster. It is another Terraform root, composed from the network it already created:

```hcl title="infra/environments/staging/eks.tf"
module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "~> 21.30"

  cluster_name    = "checkout-${var.environment}"
  cluster_version = "1.35"

  vpc_id     = module.network.vpc_id
  subnet_ids = module.network.private_subnets

  cluster_endpoint_public_access       = true
  cluster_endpoint_public_access_cidrs = var.admin_cidrs

  eks_managed_node_groups = {
    default = {
      instance_types = ["m7i.large"]
      min_size       = 2
      max_size       = 6
      desired_size   = 2
    }
  }

  enable_cluster_creator_admin_permissions = true
}
```

Four details are deliberate:

- **Version pinning.** `cluster_version = "1.35"` and the module major are pinned together. Kubernetes upgrades are planned, not incidental. The numbers here are a snapshot; use a version still inside the EKS support window.
- **Private subnets.** Nodes run in the private subnets from module 4. There is no public IP on a worker.
- **Restricted endpoint.** The API endpoint is public only from `var.admin_cidrs`. Production should use a private endpoint with SSO or a VPN.
- **Managed node group.** Two nodes gives the scheduler room to move pods during maintenance. Size the nodes so one can carry the replica set, or let the autoscaler add capacity.

The image must be pullable from the cluster. If GHCR is private, create a pull secret in the namespace; if the repository is public, skip it. Do not bake registry credentials into the image.

## Contexts and namespaces

`kubectl` acts on whatever cluster and namespace its current context points at. Make that visible before every destructive command:

```sh
aws eks update-kubeconfig --name checkout-staging --region eu-west-1
kubectl config current-context
kubectl get nodes -o wide
kubectl get --raw='/readyz?verbose'
```

Use a dedicated namespace rather than `default`:

```sh
kubectl create namespace checkout
kubectl config set-context --current --namespace=checkout
```

The last command persists. A safer habit is `kubens checkout` for interactive work and an explicit `-n checkout` in scripts. Never rely on memory for the target when running `delete` or `drain`.

:::warning Namespaces are not security boundaries by default
A namespace scopes names and RBAC, but pods can often reach each other across namespaces unless a NetworkPolicy says otherwise. Page 3 adds the policy; do not treat the namespace alone as isolation.
:::

## When not to use Kubernetes

Kubernetes is the right answer when you have several services, a team that can own a platform, and a need for portable scheduling and rollout primitives. It is the wrong answer when:

- You run one small service and a VM with systemd is reliable and understood.
- Nobody on the team is on call for the cluster itself.
- A managed container runtime (Cloud Run, ECS Fargate, App Runner) already gives you scale-to-zero and rollouts.
- The main problem is a slow deploy, and a better pipeline would fix it without a new platform.

The cost is real: control plane, nodes, ingress, certificate management, log aggregation, metrics, policy, and the engineer who understands the interaction. Adopt it because the guarantees are worth the platform, not because it is the default.

## Lab: read the cluster before deploying

If you do not have an EKS cluster, create a local one with kind; the manifests in this module are the same, only the ingress and storage classes differ.

```sh
kind create cluster --name checkout
kubectl cluster-info
kubectl get nodes -o wide
kubectl api-resources | head -20
kubectl create namespace checkout
kubectl auth can-i --list -n checkout
```

Then answer:

1. Which Kubernetes version is the API server running?
2. How many nodes are Ready, and in which zones?
3. What can your identity do in the `checkout` namespace?
4. Which storage class is default?
5. Where would a pod with no node selector land?

## Checklist

- [ ] You can state the desired state, the controller, and the observed state for a workload.
- [ ] The cluster is provisioned from code, with a pinned version and private nodes.
- [ ] The API endpoint is restricted; production is private or VPN-only.
- [ ] Workloads run in a dedicated namespace, not `default`.
- [ ] The current context is checked before destructive commands.
- [ ] The team has an owner for the cluster, its upgrades, and its on-call.
- [ ] You have a written reason for using Kubernetes instead of a simpler runtime.

Next: [deploy `checkout-api` as a real workload](/docs/devops/kubernetes/deploying-a-workload).
