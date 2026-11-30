---
sidebar_position: 3
slug: networking-and-exposure
title: Networking and Exposure
description: Give checkout-api a stable Service name, expose it through one ingress with TLS, understand the traffic path, and lock down east-west traffic with NetworkPolicy.
---

# Networking and Exposure

Pods are replaceable; their IPs are not stable. A Service gives a set of pods one virtual IP and one DNS name, and an Ingress gives the outside world one controlled entry point. Getting this layer right is the difference between "it works on my port-forward" and a service you can expose without fear.

![Client to load balancer to ingress to Service to ready pods, with in-cluster DNS and a default-deny NetworkPolicy](/img/devops/k8s-traffic-path.svg)

## A Service is the stable contract

```yaml title="k8s/service.yaml"
apiVersion: v1
kind: Service
metadata:
  name: checkout-api
  namespace: checkout
spec:
  type: ClusterIP
  selector:
    app.kubernetes.io/name: checkout-api
  ports:
    - name: http
      port: 80
      targetPort: http
```

The selector must match the pod labels exactly. The Service controller watches pods, and only **Ready** pods are added to its endpoints. That is why the readiness probe from page 2 matters: an unready pod is removed from the rotation without being killed.

| Service type | What it creates | When to use |
|---|---|---|
| **ClusterIP** | An internal virtual IP | Default for service-to-service traffic |
| **NodePort** | A port on every node | Ingress controllers and local clusters; rarely for apps |
| **LoadBalancer** | A cloud load balancer per Service | One ingress controller, not every microservice |
| **Headless** (`clusterIP: None`) | Per-pod DNS records | StatefulSets and clients that need pod identity |
| **ExternalName** | A DNS alias | Migrating an external dependency; rare |

A `LoadBalancer` Service per microservice is how a cluster acquires forty idle load balancers and a surprising bill. Use one ingress and route by host or path.

## One entry point

```yaml title="k8s/ingress.yaml"
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: checkout-api
  namespace: checkout
  annotations:
    alb.ingress.kubernetes.io/scheme: internet-facing
    alb.ingress.kubernetes.io/target-type: ip
    alb.ingress.kubernetes.io/listen-ports: '[{"HTTPS":443}]'
    alb.ingress.kubernetes.io/certificate-arn: arn:aws:acm:eu-west-1:123456789012:certificate/…
    alb.ingress.kubernetes.io/ssl-redirect: "443"
spec:
  ingressClassName: alb
  rules:
    - host: checkout.example
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: checkout-api
                port:
                  number: 80
```

The annotations are specific to the AWS Load Balancer Controller. Two details are worth knowing:

- **`target-type: ip`** sends traffic from the ALB directly to pod IPs. The Service still defines the endpoint set; it is not an extra network hop.
- **TLS terminates at the ALB** using an ACM certificate. The redirect annotation upgrades HTTP to HTTPS; without it, the HTTP listener stays open.

If you run ingress-nginx instead, the shape is the same: an NLB or ALB in front of the controller, an Ingress resource for routing, and a Service for the controller itself. The Gateway API is the newer, more expressive alternative; the operational questions — one entry point, explicit hosts, TLS, and health checks — do not change.

:::warning One ingress, many routes
An Ingress is a routing table, not a per-service load balancer. Ask for a new host or path on the existing ingress before asking for a new load balancer. If two teams genuinely need separate blast radii or certificates, split deliberately.
:::

## The traffic path, precisely

For an external request:

```text
client
  → DNS: checkout.example
  → ALB (TLS, WAF, health checks)
  → pod IP:8080 (target-type ip)
```

For an in-cluster caller:

```text
checkout-worker
  → DNS: checkout-api.checkout.svc.cluster.local
  → ClusterIP
  → ready pod IP:8080
```

The DNS name is stable even though the endpoint list changes constantly. Applications should depend on the Service name, never on a pod IP or a node IP.

Two DNS details cause real incidents:

- Kubernetes search domains make short names convenient inside a namespace, but `ndots:5` means an external name with dots can trigger several failed lookups first. Use a trailing dot for external names when latency matters: `api.example.com.`.
- A headless Service returns pod records; a normal Service returns the virtual IP. Do not switch to headless to "debug DNS" unless you understand which one the client expects.

## NetworkPolicy: namespaces are not firewalls

By default, every pod can talk to every other pod in the cluster. A namespace changes names, RBAC, and quotas; it does not isolate traffic.

Start with default-deny, then allow the paths the service actually needs:

```yaml title="k8s/networkpolicy.yaml"
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny
  namespace: checkout
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: checkout-api
  namespace: checkout
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/name: checkout-api
  policyTypes: [Ingress, Egress]
  ingress:
    - from:
        - ipBlock:
            cidr: 10.20.0.0/16
      ports:
        - protocol: TCP
          port: 8080
  egress:
    - to:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kube-system
      ports:
        - protocol: UDP
          port: 53
        - protocol: TCP
          port: 53
    - to:
        - ipBlock:
            cidr: 10.20.0.0/16
      ports:
        - protocol: TCP
          port: 5432
```

Three cautions:

1. **The CNI must enforce policy.** EKS's VPC CNI can enforce NetworkPolicy when the feature is enabled; Calico or Cilium enforce it natively. Without enforcement, this YAML is documentation.
2. **DNS must be allowed.** Default-deny egress breaks name resolution first, and the symptom looks like a database outage.
3. **AWS security groups are not Kubernetes policy.** A NetworkPolicy cannot select an RDS security group; use a CIDR or a managed prefix list, and keep the security group as the second layer.

The ingress rule above trusts the VPC CIDR because the ALB's traffic originates there. Tighten it with a security-group reference or a dedicated ingress subnet range when your platform supports it.

## TLS and timeouts

- Terminate TLS at the edge with a managed certificate. Do not run a certificate authority inside the cluster unless you are prepared to operate one.
- Redirect HTTP to HTTPS and send HSTS once you are sure every subdomain is ready.
- Set idle and request timeouts on the load balancer deliberately. The default may be shorter than a slow report or longer than your patience during an incident.
- Health checks belong on `/readyz`, not a static path that always returns 200.

## Exposure anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| Client hard-codes a pod or node IP | Breaks on every rollout | Use the Service DNS name |
| `LoadBalancer` per service | Cost, IP exhaustion, inconsistent TLS | One ingress, route by host/path |
| No readiness probe | Traffic goes to pods that cannot serve | Add `/readyz`, let endpoints filter |
| Ingress without TLS | Credentials and tokens in clear text | ACM certificate plus redirect |
| `0.0.0.0/0` on a NodePort security group | The cluster is reachable from anywhere | Restrict to the ingress subnets |
| Default-allow east-west traffic | One compromised pod reaches the database | Default-deny plus explicit allows |
| Public database subnet | The database has a route from the internet | Private subnets, security groups |
| `publishNotReadyAddresses: true` | Unready pods receive traffic | Use it only for peer discovery |

## Lab: prove the path

```sh
# 1. Reach the app without exposing it
kubectl port-forward svc/checkout-api 8080:80 -n checkout

# 2. Resolve the Service from inside the cluster
kubectl run curl --rm -it --image=curlimages/curl:8.10.1 -n checkout -- \
  curl -sS http://checkout-api.checkout.svc.cluster.local/healthz

# 3. Inspect the endpoint set
kubectl get endpointslices -n checkout

# 4. Break readiness and watch the endpoint disappear
kubectl get pods -w
kubectl get endpointslices -n checkout

# 5. Apply default-deny, then confirm DNS breaks until the allow rule is added
kubectl apply -f k8s/networkpolicy.yaml
```

## Checklist

- [ ] Consumers use a Service DNS name, not a pod or node IP.
- [ ] The Service selector matches the Deployment labels exactly.
- [ ] Only Ready pods receive traffic.
- [ ] External traffic enters through one ingress with TLS and a redirect.
- [ ] There is no `LoadBalancer` Service per application unless justified.
- [ ] Default-deny NetworkPolicy is enforced by the CNI.
- [ ] DNS and the database port are explicitly allowed.
- [ ] Load balancer and application timeouts are configured deliberately.

Next: [scale the workload without losing availability](/docs/devops/kubernetes/scaling-and-resilience).
