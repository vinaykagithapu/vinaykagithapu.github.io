---
sidebar_position: 4
slug: /capstone/environment
title: The verified environment
description: The exact OS, kernel, Docker version, pinned base image digest, Python version, and package versions used for the capstone runs — and how to rebuild it yourself.
---

# The verified environment

Every output shown on the [capstone](/docs/capstone/) pages came from a real
run, not from a sketch. This page records the platform so you can reproduce the
same result — or see exactly where your machine differs.

The source of truth is
[`ENVIRONMENT.md`](https://github.com/vinaykagithapu/capstones/blob/main/ENVIRONMENT.md)
in the repository.

## Host platform

| Item | Value |
|---|---|
| OS | Ubuntu 26.04.1 LTS (Resolute Raccoon) |
| Kernel | `Linux 7.0.0-44-generic #44-Ubuntu SMP PREEMPT_DYNAMIC x86_64` |
| Architecture | x86_64 |
| Container runtime | Docker 29.1.3 (build 29.1.3-0ubuntu4.1) |
| Host Python | 3.14.4 — interpreter only; no `pip` or `venv` installed |
| Shell | `/bin/zsh` |
| Captured | 2026-12-19 (UTC) |

### Why the verified run used Docker, not a host virtualenv

The capstone machine's host Python had **no `pip` and no `venv`**:

```text
$ python3 -m pip --version
/usr/bin/python3: No module named pip
$ python3 -m venv .venv
The virtual environment was not created successfully because ensurepip is not
available. On Debian/Ubuntu systems, you need to install the python3-venv
package.
```

There was also no passwordless `sudo` to install `python3.14-venv`. Rather than
change the host, both projects were verified inside a pinned container. That
container is the recorded environment; the host is just Docker.

### The virtualenv path (for your machine)

The repository still documents the conventional path, and it works on any
machine with Python 3.11+ and `python3-venv`:

```bash
cd projects/support-agent
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m pytest
python -m evals.run_evals
```

`requirements.txt` in each project is a full freeze (direct and transitive
dependencies pinned with `==`), so `pip install -r requirements.txt` reproduces
the same package set.

## Container environment

| Item | Value |
|---|---|
| Base image | `python:3.13-slim` |
| Pinned reference | `python:3.13-slim@sha256:cf20bb3fefbf62d66eeab943c46dedc1f9258a34420d874a52e6316667b50d2d` |
| Python | `Python 3.13.18 (main, Dec 19 2026, 03:03:39) [GCC 14.2.0]` |
| Container user | `app` (uid/gid `10001`), non-root |
| Workdir | `/app` |
| Install command | `python -m pip install --no-cache-dir -r requirements.txt` |
| Image tags built | `support-agent:1.0.0`, `checkout-api:1.0.0` |

Both `Dockerfile`s use the same digest in their `FROM` line, so a build in a new
year still gets Python 3.13.18. Re-pull it with:

```bash
docker pull python:3.13-slim@sha256:cf20bb3fefbf62d66eeab943c46dedc1f9258a34420d874a52e6316667b50d2d
```

## Packages used

Frozen with `python -m pip freeze | sort` inside the verified container. Both
projects use the same list:

```text
annotated-doc==0.0.7
annotated-types==0.8.0
anyio==4.16.0
certifi==2026.11.20
click==8.5.1
fastapi==0.168.3
h11==0.16.0
httpcore==1.0.9
httpx==0.29.0
idna==3.22
iniconfig==2.3.1
opentelemetry-api==1.46.2
packaging==26.4
pluggy==1.7.0
pydantic==2.14.4
pydantic_core==2.50.5
Pygments==2.21.0
pytest==9.2.0
starlette==1.11.1
typing_extensions==4.16.0
typing-inspection==0.4.5
uvicorn==0.58.0
```

| Direct dependency | Used for |
|---|---|
| `fastapi` 0.168.3 | HTTP app for both projects |
| `uvicorn` 0.58.0 | ASGI server (`uvicorn app.server:app`, `uvicorn app.main:app`) |
| `pydantic` 2.14.4 | Request validation |
| `httpx` 0.29.0 | OpenAI-compatible client and test client transport |
| `pytest` 9.2.0 | Unit and integration tests |

No other tool is required. `support-agent` implements BM25 retrieval, tracing,
and guardrails with the Python standard library; `checkout-api` does metrics and
logs with the standard library.

## What the verified runs produced

| Project | Command | Result |
|---|---|---|
| support-agent | `python -m pytest -o addopts="" -q` | `29 passed in 0.10s` |
| support-agent | `python -m evals.run_evals` | `16/16 passed (100%)` |
| support-agent | `scripts/smoke.sh` against the running container | health 200, order answered with citation, `$450` refund escalated, injection blocked, `3` requests / `2` escalations / `1` blocked / `0` errors |
| checkout-api | `python -m pytest -o addopts="" -q` | `9 passed, 1 warning in 0.65s` |
| checkout-api | `scripts/smoke.sh` against the running container | replay same id, `402` then paid, no double charge, `409 already_shipped`, `11` requests / `2` errors |

The warning in the checkout-api test run is a FastAPI deprecation notice about
`starlette.testclient` and `httpx`; it does not affect behavior and is resolved
by the pinned versions or a future FastAPI release.

## Rebuild everything from zero

```bash
git clone https://github.com/vinaykagithapu/capstones.git
cd capstones

docker build -t support-agent:1.0.0 projects/support-agent
docker run --rm support-agent:1.0.0 python -m pytest -o addopts="" -q
docker run --rm support-agent:1.0.0 python -m evals.run_evals

docker build -t checkout-api:1.0.0 projects/checkout-api
docker run --rm checkout-api:1.0.0 python -m pytest -o addopts="" -q
```

If those numbers match the table above, your platform is behaving like the
verified one. If they differ, compare Docker, the base image digest, and your
`pip freeze` first.

Where the two projects run side by side in CI: the workflow at
[`.github/workflows/ci.yml`](https://github.com/vinaykagithapu/capstones/blob/main/.github/workflows/ci.yml)
builds both images, runs the tests and evals, and smoke-tests the live API on
GitHub's `ubuntu-latest` runner.

---

**Next:** [support-agent walkthrough →](/docs/capstone/support-agent/) · [checkout-api walkthrough →](/docs/capstone/checkout-api/) · [Capstone overview →](/docs/capstone/)
