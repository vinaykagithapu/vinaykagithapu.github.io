---
sidebar_position: 4
slug: compose-local-stack
title: "Compose: The Local Stack"
description: A compose.yaml that runs checkout-api and Postgres together — health-gated startup, service DNS, named volumes, and the parity rules that keep local close to production.
---

# Compose: The Local Stack

Running one container teaches you the image. Running the **stack** teaches you the system: the API needs a database, the database needs a volume, and the API must not start before the database can accept connections. Compose is the smallest tool that models those relationships.

![A Compose project boundary with api and db services, a published port, a health-gated startup, service-name DNS, and a named pgdata volume](/img/devops/compose-topology.svg)

## The file

```yaml title="compose.yaml"
name: checkout

services:
  api:
    build:
      context: .
      dockerfile: Dockerfile
    image: checkout-api:1.8.0
    ports:
      - "8080:8080"
    env_file:
      - .env
    environment:
      DATABASE_URL: postgres://checkout:${POSTGRES_PASSWORD}@db:5432/checkout?sslmode=disable
    depends_on:
      db:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:8080/healthz"]
      interval: 10s
      timeout: 2s
      retries: 3
      start_period: 5s

  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: checkout
      POSTGRES_USER: checkout
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}
    volumes:
      - pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U checkout -d checkout"]
      interval: 5s
      timeout: 3s
      retries: 10

volumes:
  pgdata:
```

```sh title=".env"
POSTGRES_PASSWORD=local-dev-only
LOG_LEVEL=debug
```

`.env` is read twice, for two different purposes: Compose uses it to interpolate `${POSTGRES_PASSWORD}` in the file, and the `api` service receives it as runtime environment via `env_file`. It must stay out of Git.

## The five things that matter

### 1. Service names are DNS names

Inside the default network, `api` resolves `db` to the database container's IP. No hosts file, no `127.0.0.1`, no hard-coded addresses. This is the same pattern Kubernetes uses with Services, which is why the application code does not change between the two.

From the API container:

```sh
docker compose exec api getent hosts db
docker compose exec api wget -qO- http://db:5432 || true   # connection refused is a good sign here
```

### 2. `depends_on` with a health condition

Plain `depends_on` only controls **start order**; it does not wait for readiness. The long form waits for the dependency's health check to pass:

```yaml
depends_on:
  db:
    condition: service_healthy
```

Even so, the application must tolerate a database restart. Compose guarantees startup order, not availability for the lifetime of the stack. A connection pool with retries and a `/healthz` that reports dependency state is the real fix.

### 3. Named volumes for state

```yaml
volumes:
  - pgdata:/var/lib/postgresql/data
```

The volume outlives `docker compose down`. It does **not** outlive `docker compose down -v` — which is exactly what you want in a lab and exactly what you must not run against anything you care about.

### 4. Health checks that mean something

`pg_isready` checks that Postgres accepts connections, not that the schema is migrated. `wget /healthz` checks that the API process is serving, not that it can reach the database. Health checks answer a narrow question; make sure it is the question you think it is.

### 5. Build and image name together

```yaml
build: .
image: checkout-api:1.8.0
```

`build` lets Compose build locally; `image` gives the result a stable name. In CI you build once, push the digest, and change `image:` to the registry reference — the rest of the file stays the same.

## The commands you will use daily

```sh
docker compose up --build -d        # build if needed, start detached
docker compose ps                   # state + health
docker compose logs -f api          # follow one service
docker compose exec db psql -U checkout -d checkout -c '\dt'
docker compose restart api
docker compose down                 # stop and remove containers, keep volumes
docker compose down -v              # also delete the database volume
```

Useful extras:

```sh
docker compose config               # render the merged file, including interpolation
docker compose up --scale api=3     # three API containers (remove the fixed port first)
```

## Parity rules

Compose is not production, but it should not be a different application.

| Rule | Why |
|---|---|
| Use the **same image** as CI and production | Local behaviour matches the artifact that ships |
| Inject config through **environment**, never a baked-in dev config | The image stays environment-agnostic |
| Keep the **same service names** as the deployment manifests | `db:5432` works locally and in the cluster |
| Run the **same migrations** at startup or as a job | Schema drift is the most common "works locally" bug |
| Do not mount source code into the API container for normal runs | Bind mounts hide missing `COPY` steps and dependency drift |

That last rule is the one teams break most often. A live-reload bind mount is a fine *development* convenience, but the image must also work without it — otherwise CI discovers the missing file.

## Lab: prove the startup gate

```sh
# 1. Start the stack
docker compose up --build -d
docker compose ps

# 2. Stop the database and watch the API report unhealthy
docker compose stop db
sleep 15
docker compose ps

# 3. Start it again; the API should recover without a restart
docker compose start db
sleep 10
curl -s http://localhost:8080/healthz

# 4. Inspect what Compose actually rendered
docker compose config | sed -n '1,40p'

# 5. Clean up, including the volume
docker compose down -v
```

If step 3 requires restarting the API, the connection pool is not retrying — a real bug that Compose just helped you find.

## Checklist

- [ ] One command starts the whole stack from a clean checkout.
- [ ] Startup is gated on dependency health, not just start order.
- [ ] State lives in named volumes, and the destructive command is understood.
- [ ] Service names match the names used in production manifests.
- [ ] The stack runs the same image that CI builds.
- [ ] `.env` is gitignored and documented in `.env.example`.

Next: [publish the image and secure the supply chain](/docs/devops/containers/registries-and-supply-chain).
