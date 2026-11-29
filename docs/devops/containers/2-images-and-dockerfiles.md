---
sidebar_position: 2
slug: images-and-dockerfiles
title: Images and Dockerfiles
description: A production-shaped Dockerfile for checkout-api — multi-stage builds, layer caching, non-root users, pinned bases, and the anti-patterns that make images huge or unsafe.
---

# Images and Dockerfiles

The Dockerfile is the most consequential file in the container workflow. It decides the image's size, its attack surface, how long CI takes, and whether a rebuild produces the same bytes. This page builds `checkout-api` properly, then explains each decision.

![Three columns: Dockerfile instructions on the left, the resulting cached layers in the middle, and the immutable image digest pushed to a registry on the right](/img/devops/image-layers.svg)

## The Dockerfile

`checkout-api` is a small Go service: an HTTP API that talks to Postgres. The production image needs the compiled binary and nothing else — no compiler, no source, no package manager.

```dockerfile title="Dockerfile"
# syntax=docker/dockerfile:1.7

# ---- build stage -------------------------------------------------
FROM golang:1.23-alpine AS build
WORKDIR /src

# Dependencies first: this layer only changes when go.mod/go.sum change.
COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build \
      -trimpath -ldflags="-s -w" \
      -o /out/checkout-api ./cmd/api

# ---- runtime stage -----------------------------------------------
FROM alpine:3.20

RUN addgroup -S app && adduser -S -G app app
COPY --from=build /out/checkout-api /usr/local/bin/checkout-api

USER app
EXPOSE 8080

HEALTHCHECK --interval=10s --timeout=2s --start-period=5s \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1

ENTRYPOINT ["/usr/local/bin/checkout-api"]
```

Build and inspect it:

```sh
docker build -t checkout-api:1.8.0 .
docker images checkout-api
docker history checkout-api:1.8.0
```

The result is roughly 20–30 MB: a ~7 MB Alpine base plus a ~12 MB static binary. The `golang` builder image is ~250 MB, but it never ships.

## Why each decision

### Multi-stage build

The first stage compiles; the second stage copies only the binary. This is the single biggest size and security win available:

- No Go toolchain, no module cache, and no source code in the final image.
- Fewer packages means fewer CVEs to triage.
- The build and runtime environments can evolve independently.

The same pattern works for Java (`maven` → `eclipse-temurin`), Node (`npm ci` → `node:alpine`), and Rust (`rust` → `debian-slim`).

### Dependencies before source

Docker caches each layer and reuses it while the inputs are unchanged. `COPY go.mod go.sum ./` followed by `go mod download` means:

- Editing `main.go` reuses the base and dependency layers and only reruns the build.
- Editing `go.mod` invalidates the dependency layer and everything after it.

Put the **least frequently changed** instructions first and the **most frequently changed** last. This one ordering choice often cuts CI time in half.

### `CGO_ENABLED=0`

A pure-Go binary with no C bindings is statically linked, so it runs on a minimal base without glibc. That is what makes the Alpine (musl) runtime safe, and it is a precondition for `scratch` or distroless images later.

### Non-root user

```dockerfile
RUN addgroup -S app && adduser -S -G app app
USER app
```

By default a container runs as root. If the process is compromised, root inside the container is a much better starting point for an escape. Running as an unprivileged user costs one line.

In Kubernetes, also set `runAsNonRoot: true` and `allowPrivilegeEscalation: false` so the cluster enforces it even if the image regresses.

### Pinned base images

`golang:1.23-alpine` is a moving tag: a rebuild next month may pick a different patch. For reproducible builds, pin by digest:

```dockerfile
FROM golang:1.23-alpine@sha256:2c1f… AS build
```

Get the digest with:

```sh
docker buildx imagetools inspect golang:1.23-alpine
```

Renovate or Dependabot can update the digest on a schedule, so you get reproducibility *and* patches.

### Health check

The `HEALTHCHECK` gives Docker and Compose a real readiness signal. It is not a substitute for Kubernetes probes, but it makes `docker compose ps` honest and lets `depends_on: condition: service_healthy` work.

## `.dockerignore` is not optional

Without it, `COPY . .` sends `.git`, local binaries, test fixtures, and **`.env` files** to the build context. That is slower and can leak secrets into a layer.

```text title=".dockerignore"
.git
.gitignore
.env
.env.*
*.log
bin/
tmp/
coverage.out
```

Secrets must never be baked into an image. A layer is readable by anyone who can pull it, even if a later layer deletes the file.

## Build arguments are not secrets

```dockerfile
ARG VERSION=dev
RUN go build -ldflags="-X main.version=${VERSION}" ...
```

`ARG` values are visible in image history. Use them for versions and build metadata, never for tokens. Runtime configuration belongs in environment variables injected at deploy time.

## Common anti-patterns

| Anti-pattern | Why it hurts | Fix |
|---|---|---|
| `FROM ubuntu:latest` | Unpinned, huge, unpredictable | Pin a slim or distroless base by digest |
| `COPY . .` before installing deps | Every source edit reinstalls everything | Copy manifests first, then source |
| `RUN apt-get update && apt-get install -y …` without cleanup | Package lists stay in the layer | Combine and remove `/var/lib/apt/lists/*` in the same `RUN` |
| `USER root` (or no `USER`) | Container escape starts as root | Create and switch to an unprivileged user |
| Secrets in `ENV` or `COPY` | Visible to anyone with the image | Inject at runtime from a secret store |
| `ADD` for local files | Surprises with URL fetching and auto-extraction | Use `COPY` |
| One giant image for every service | Slow pulls, broad CVEs | One image per deployable |

## Lab: watch the cache work

```sh
# 1. First build — everything runs
docker build -t checkout-api:1.8.0 .

# 2. Change one line of application code, rebuild
echo '// cache test' >> cmd/api/main.go
docker build -t checkout-api:1.8.1 .

# The output should show CACHED for the base, go.mod, and module layers,
# and re-run only "COPY . ." and the build step.

# 3. Change go.mod, rebuild — the dependency layer is invalidated too
go mod tidy
docker build -t checkout-api:1.8.2 .
```

Then compare `docker history` across the three images. The layers that stayed cached are the ones whose inputs did not change.

## Checklist

- [ ] The final image contains no compiler, package manager, or source code.
- [ ] Dependencies are copied and installed before application source.
- [ ] The process runs as a non-root user.
- [ ] Base images are pinned (tag plus digest) and updated on a schedule.
- [ ] `.dockerignore` excludes `.git`, `.env`, build output, and test fixtures.
- [ ] No secret is present in any layer or `ENV` instruction.
- [ ] A health check exists and reflects real readiness.

Next: [run and debug the container](/docs/devops/containers/running-and-debugging).
