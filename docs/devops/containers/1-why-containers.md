---
sidebar_position: 1
slug: why-containers
title: Why Containers?
description: What a container actually is, how it differs from a virtual machine, and why an immutable image is the unit of delivery for everything that follows.
---

# Why Containers?

`checkout-api` runs on Ana's laptop. It does not run on staging. The error mentions a shared library version nobody remembers installing, and the fix — "install `libssl1.1` on the staging host" — works until the next host is rebuilt.

This is not a configuration problem. It is a **packaging** problem: the application's runtime dependencies are not part of the thing being delivered. Containers fix that by making the application and its userspace environment one immutable artifact.

![Two panels: virtual machines run a hypervisor with three guest operating systems, while containers share one host kernel through a container runtime](/img/devops/container-vs-vm.svg)

## What a container is

A container is **an ordinary Linux process with a restricted view of the machine**. Two kernel features do the work:

- **Namespaces** control what the process can see: its own process tree, network interfaces, mount points, hostname, users.
- **cgroups** control what the process can use: CPU, memory, I/O.

There is no emulation and no guest kernel. The process runs directly on the host kernel, which is why a container starts in milliseconds rather than booting an operating system.

An **image** is the filesystem and metadata that process starts from: a stack of layers, a default command, environment variables, and a working directory. A **container** is a running instance of an image, with a thin writable layer on top that disappears when the container is removed.

A **registry** stores images and serves them by content digest.

| Term | What it is | Lifetime |
|---|---|---|
| **Dockerfile** | The recipe that produces an image | Versioned in Git |
| **Image** | Immutable, content-addressed filesystem + config | Until deleted from the registry |
| **Container** | A running process using an image | Seconds to months |
| **Volume** | Persistent storage outside the container filesystem | Independent of containers |
| **Registry** | Image storage and distribution | Long-lived |

The formats are standardised by the **Open Container Initiative (OCI)**: the image spec, the runtime spec, and the distribution spec. That is why an image built by Docker runs under containerd, Podman, or Kubernetes without conversion.

## Containers versus virtual machines

Both isolate workloads, but at different layers.

| | Virtual machine | Container |
|---|---|---|
| **Virtualises** | Hardware | The operating system |
| **Kernel** | One per VM | Shared with the host |
| **Size** | Gigabytes | Megabytes |
| **Start time** | Seconds to minutes | Milliseconds |
| **Isolation strength** | Strong (hypervisor boundary) | Weaker (kernel boundary) |
| **Density** | Tens per host | Hundreds per host |
| **Patch surface** | Every guest OS | One host kernel |

Neither is universally better. A container escape is a kernel exploit; a VM escape is a hypervisor exploit. Multi-tenant platforms handling untrusted code often run containers *inside* VMs (for example, Kata Containers or Firecracker) to get both densities and a hard boundary.

:::warning Containers are not a security boundary by default
Running as root inside a container is still root on the host kernel unless you add user namespaces, seccomp, and a read-only filesystem. Treat container isolation as a strong packaging boundary and a *moderate* security boundary, then harden it deliberately.
:::

## Why this is the unit of delivery

The DevOps loop from module 1 depends on one property: **the thing you tested is the thing you run**. Containers make that property enforceable.

1. **Reproducibility.** The base image, the dependencies, and the application are pinned. "Works on my machine" becomes "works in this digest."
2. **Immutability.** A running container does not drift. If someone edits a file inside it, the change is lost on restart — which is the correct behaviour, because drift is the bug.
3. **Portability.** The same image runs on a laptop, in CI, in staging, and in Kubernetes. Only configuration and resources differ.
4. **Fast replacement.** Starting a container is cheap, so rolling updates and rollbacks are cheap too.
5. **Density.** You can run the API, the database, and a queue on one laptop without three VMs.

The last point is why Compose exists, and the fourth is why Kubernetes exists. Neither is the point of containers; they are consequences of the properties above.

## What containers are not

- **Not lightweight VMs.** They do not boot an OS and they do not have their own kernel.
- **Not a deployment strategy.** A container image still needs a pipeline, a registry, and a rollout plan.
- **Not automatically secure.** Default images often run as root with a full set of capabilities.
- **Not automatically small.** A naive Node or Python image can be over a gigabyte.
- **Not stateless by magic.** Anything written inside the container is lost; state belongs in a volume or a managed service.

## The mental model to keep

> **An image is a build artifact. A container is a process. A volume is state. A registry is distribution.**

Every later module manipulates one of those four things. Module 3 builds images in CI; module 5 schedules containers; module 6 promotes digests; module 7 observes processes.

## Lab: see the difference

You need Docker (or Podman with a `docker` alias) installed.

```sh
# 1. A container is a process on the host
docker run -d --name web -p 8080:80 nginx:1.27-alpine
docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Ports}}'
curl -sI http://localhost:8080 | head -1

# 2. The image is immutable; the container layer is not
docker exec web sh -c 'echo hacked > /usr/share/nginx/html/index.html'
curl -s http://localhost:8080
docker restart web
curl -s http://localhost:8080        # original content is back

# 3. The image has history, the container has state
docker history nginx:1.27-alpine | head -5
docker inspect -f '{{.State.Pid}} {{.State.StartedAt}}' web

docker rm -f web
```

If step 2 surprises you, you have found the core idea: **containers are disposable, images are not**.

## Checklist

- [ ] You can explain the difference between an image, a container, and a volume.
- [ ] You know why a container starts faster than a VM, and what it shares with the host.
- [ ] Your application's runtime dependencies are inside the image, not installed on the host.
- [ ] Nothing important is written to the container filesystem.
- [ ] You know that container isolation is not equivalent to a VM boundary.

Next: [build the image properly](/docs/devops/containers/images-and-dockerfiles).
