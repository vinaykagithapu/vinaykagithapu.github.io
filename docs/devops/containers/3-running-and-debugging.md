---
sidebar_position: 3
slug: running-and-debugging
title: Running and Debugging
description: Container lifecycle, run flags, logs, exec, inspect, exit codes, and a field guide to the failures you will actually hit.
---

# Running and Debugging

A container that starts is not the same as a container that works. This page is the operational half of module 2: how to run `checkout-api`, how to get inside it when it misbehaves, and how to read the exit code that tells you why it died.

## The lifecycle

```
created → running → (paused) → stopped → removed
```

| State | Meaning | How you get there |
|---|---|---|
| **created** | Filesystem prepared, process not started | `docker create` |
| **running** | The entrypoint process is alive | `docker start` / `docker run` |
| **paused** | Processes frozen by the runtime | `docker pause` |
| **exited** | The main process ended | Crash, `docker stop`, or completion |
| **removed** | Writable layer deleted | `docker rm` |

A container lives exactly as long as its **PID 1**. If the entrypoint is a shell script that starts a daemon in the background and exits, the container exits too. Run the service in the foreground.

## The run command, flag by flag

```sh
docker run -d \
  --name checkout-api \
  -p 8080:8080 \
  --env-file .env \
  -e LOG_LEVEL=debug \
  --restart unless-stopped \
  --memory 256m \
  --read-only \
  --tmpfs /tmp \
  checkout-api:1.8.0
```

| Flag | Effect |
|---|---|
| `-d` | Detached; returns the container ID |
| `--name` | Stable name instead of a random one |
| `-p host:container` | Publish a port on the host |
| `--env-file` | Load environment variables from a file |
| `-e KEY=VALUE` | Set one variable (overrides the file) |
| `--restart` | `no`, `on-failure`, `always`, `unless-stopped` |
| `--memory`, `--cpus` | cgroup limits; the container is OOM-killed past its memory limit |
| `--read-only` | Root filesystem read-only; pair with `--tmpfs` for scratch space |
| `--rm` | Delete the container when it exits |
| `-it` | Interactive TTY, for shells and one-off commands |

:::tip Port publishing is not required for service-to-service traffic
Containers on the same user-defined network reach each other by name and internal port. Publish a port only when something outside the network needs it — your browser, a test runner, a load balancer.
:::

## Getting information out

```sh
docker ps -a                         # all containers, including exited
docker logs -f --tail 100 checkout-api
docker inspect checkout-api          # full JSON: state, mounts, network, env
docker stats --no-stream             # live CPU, memory, network, I/O
docker top checkout-api              # host-side process list
docker diff checkout-api             # files changed since start
```

`docker inspect` is the source of truth. Useful one-liners:

```sh
# Exit code and OOM flag
docker inspect -f '{{.State.ExitCode}} {{.State.OOMKilled}}' checkout-api

# Container IP on its network
docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' checkout-api

# Health status and last probe output
docker inspect -f '{{.State.Health.Status}}' checkout-api
docker inspect -f '{{json .State.Health.Log}}' checkout-api | jq '.[-1]'
```

## Getting inside

```sh
docker exec -it checkout-api sh
docker exec checkout-api env | sort
docker exec checkout-api wget -qO- http://127.0.0.1:8080/healthz
```

`exec` runs a **new** process in the running container's namespaces. It does not restart or modify the entrypoint, and it needs a shell in the image.

For a minimal image with no shell, start a throwaway container with an overridden entrypoint:

```sh
docker run --rm -it --entrypoint sh checkout-api:1.8.0
# if there is no shell at all, use a debug sidecar image instead:
docker run --rm -it --pid=container:checkout-api --net=container:checkout-api \
  --cap-add SYS_PTRACE nicolaka/netshoot
```

That sidecar shares the target's process and network namespaces, which is enough to run `ss`, `curl`, `tcpdump`, or a debugger without shipping those tools in production.

## Exit codes

The exit code is the fastest diagnostic you have.

| Code | Meaning | Usual cause |
|---|---|---|
| `0` | Success | The command finished — expected for jobs, wrong for servers |
| `1` | Application error | Unhandled exception, failed startup check |
| `125` | Docker itself failed | Bad flag, image not found |
| `126` | Command not executable | Missing execute bit or wrong architecture |
| `127` | Command not found | Wrong `ENTRYPOINT`/`CMD`, missing binary |
| `137` | SIGKILL (128 + 9) | OOM kill or `docker kill` |
| `143` | SIGTERM (128 + 15) | Normal `docker stop` |

For `137`, confirm with `docker inspect -f '{{.State.OOMKilled}}'`. If it is `true`, the container hit its memory limit — raise the limit or fix the leak, but check the limit first.

## Failure field guide

| Symptom | Likely cause | Check |
|---|---|---|
| `port is already allocated` | Another process (or container) holds the host port | `ss -ltnp \| grep 8080`, `docker ps` |
| Container exits immediately with `0` | Entrypoint is a script that backgrounds the server and returns | Run the server in the foreground; check `CMD` |
| `exec format error` | Image built for another CPU architecture | `docker image inspect -f '{{.Architecture}}'`; use `--platform` |
| `no such file or directory` for an existing binary | Missing dynamic loader (glibc vs musl) | Build with `CGO_ENABLED=0` or use a matching base |
| `permission denied` writing a file | Non-root user and a root-owned mount | Fix ownership or use a named volume |
| Connection refused to `db:5432` | Database not ready yet, or wrong host | `docker compose logs db`, `getent hosts db` |
| Health status `unhealthy` | Probe path, port, or start period is wrong | `docker inspect` health log |
| Container restarts in a loop | `--restart` plus a crash on startup | `docker logs --tail 50`, then remove the restart policy while debugging |

## Logs are a stream, not a file

Docker captures stdout and stderr. That is the contract:

- Log to **stdout/stderr**, not to a file inside the container.
- Use structured logs (JSON) with a request ID, so a log aggregator can index them.
- Never log secrets, tokens, or full request bodies.
- Let the platform handle rotation; a container that fills its disk with logs will be killed.

In Kubernetes the same contract applies, which is why module 7 can collect logs without changing the application.

## Lab: break it on purpose

```sh
# 1. Start the service with a bad database URL and watch it fail
docker run --rm -e DATABASE_URL=postgres://nope:nope@db:5432/nope \
  checkout-api:1.8.0; echo "exit=$?"

# 2. Start it detached, then inspect why it died
docker run -d --name broken -e DATABASE_URL=postgres://nope:nope@db:5432/nope \
  checkout-api:1.8.0
docker ps -a --filter name=broken
docker logs broken
docker inspect -f '{{.State.ExitCode}} {{.State.OOMKilled}}' broken

# 3. SIGTERM exits 143; SIGKILL exits 137
docker run -d --name signals checkout-api:1.8.0
docker kill --signal=SIGTERM signals; sleep 1
docker inspect -f '{{.State.ExitCode}}' signals
docker run -d --name killed checkout-api:1.8.0
docker kill --signal=SIGKILL killed; sleep 1
docker inspect -f '{{.State.ExitCode}} {{.State.OOMKilled}}' killed

docker rm -f broken signals killed
```

Write down the exit code and the first log line for each failure. That reflex — **code, then log, then inspect** — resolves most container incidents in under a minute.

## Checklist

- [ ] The service runs in the foreground as PID 1 and handles SIGTERM.
- [ ] Logs go to stdout/stderr in a structured format.
- [ ] Ports are published only where needed.
- [ ] Memory and CPU limits are set, and the app behaves under them.
- [ ] You can explain exit codes 0, 1, 137, and 143 without looking them up.
- [ ] A debug path exists for images without a shell.

Next: [run the whole stack with Compose](/docs/devops/containers/compose-local-stack).
