---
sidebar_position: 1
slug: /capstone
sidebar_label: Overview
title: Capstone Projects
description: Two runnable capstone projects in one repository — support-agent (LLMOps) and checkout-api (DevOps) — verified on a recorded platform and reproducible with Docker.
---

# Capstone Projects

Reading a track gets you the model. A capstone makes you ship the system. Every
project here is a real, small service with source code, tests, a Docker image,
and a recorded environment — so you can build it, watch it behave, break it on
purpose, and reproduce the exact run that was verified.

All projects live in **one** repository:
[`vinaykagithapu/capstones`](https://github.com/vinaykagithapu/capstones).

<figure className="doc-map">
  <img
    src="/img/capstone/capstone-map.svg"
    alt="Animated map: one GitHub repository, vinaykagithapu/capstones, branches into two projects. support-agent is the LLMOps capstone with BM25 retrieval, three tools, guardrails, JSONL traces, and a 16-case eval gate, verified with 29 tests and 16/16 evals. checkout-api is the DevOps capstone with idempotent orders, no double charge, 402 retries, a shipping state machine, and Prometheus metrics, verified with 9 tests. A footer band records Ubuntu 26.04.1 LTS, Docker 29.1.3, python:3.13-slim, Python 3.13.18, FastAPI 0.168.3, Uvicorn 0.58.0, and pytest 9.2.0."
  />
</figure>

## The projects

| Project | Capstone for | What it proves | Verified run |
|---|---|---|---|
| **[support-agent](/docs/capstone/support-agent/)** | [MLOps / LLMOps](/docs/mlops/) | Guardrails, retrieval, tools with a code-enforced limit, traces, cost accounting, an eval gate, and an HTTP API | 29 tests · 16/16 evals · live smoke |
| **[checkout-api](/docs/capstone/checkout-api/)** | [DevOps](/docs/devops/) | Idempotent orders and payments, a declined-card retry, a shipping state machine, JSON logs, Prometheus metrics | 9 tests · live smoke |

Both projects run **offline**. `support-agent` uses a deterministic fake model
by default, so there is no API key to set; swap in an OpenAI-compatible endpoint
when you want a real model in the loop. `checkout-api` keeps state in memory —
it is built to teach the delivery and reliability behaviors, not to be a
production payment system.

## One repository, many projects

```text
capstones/
├── ENVIRONMENT.md              # platform, digest, packages, verified output
├── .github/workflows/ci.yml    # build → test → evals → live smoke
└── projects/
    ├── support-agent/          # app/ data/ evals/ tests/ scripts/
    │   ├── Dockerfile  docker-compose.yml  Makefile  requirements.txt
    │   └── README.md
    └── checkout-api/           # app/ tests/ scripts/
        ├── Dockerfile  docker-compose.yml  Makefile  requirements.txt
        └── README.md
```

Each folder under `projects/` is self-contained: its own `Dockerfile`,
`Makefile`, `requirements.txt`, tests, README, and smoke script. The root keeps
the things that should stay consistent across projects — one CI workflow and
one environment record.

## The verified platform

These are not "should work" instructions. The runs were captured on this
machine and container:

| Layer | Value |
|---|---|
| Host OS | Ubuntu 26.04.1 LTS (Resolute Raccoon), x86_64 |
| Kernel | `7.0.0-44-generic` |
| Container runtime | Docker 29.1.3 |
| Base image | `python:3.13-slim` pinned by digest `sha256:cf20bb3f…0d2d` |
| Python | 3.13.18 |
| Packages | `fastapi==0.168.3`, `uvicorn==0.58.0`, `httpx==0.29.0`, `pytest==9.2.0` and pinned transitives |
| Local virtualenv | `python3 -m venv .venv` (documented for machines that have `python3-venv`) |

The full package list, why the verified run used Docker instead of a host
virtualenv, and the commands and outputs are on the
**[Environment](/docs/capstone/environment/)** page and in
[`ENVIRONMENT.md`](https://github.com/vinaykagithapu/capstones/blob/main/ENVIRONMENT.md).

## Reproduce any project

You need Git and Docker. Nothing else.

```bash
git clone https://github.com/vinaykagithapu/capstones.git
cd capstones/projects/support-agent

docker build -t support-agent:1.0.0 .
docker run --rm support-agent:1.0.0 python -m pytest -o addopts="" -q
docker run --rm support-agent:1.0.0 python -m evals.run_evals
docker run --rm support-agent:1.0.0 python -m app.cli --demo
```

```bash
cd ../checkout-api

docker build -t checkout-api:1.0.0 .
docker run --rm checkout-api:1.0.0 python -m pytest -o addopts="" -q
docker run -d --name checkout -p 8000:8000 checkout-api:1.0.0
BASE_URL=http://127.0.0.1:8000 bash scripts/smoke.sh
docker rm -f checkout
```

The expected output of each command is on the project pages, so you can compare
your run against the verified one.

## No Docker?

Both projects include a `Makefile` and a pinned `requirements.txt`. On a machine
with Python 3.11+ and `venv`:

```bash
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
python -m pytest
```

:::tip Read the code next to the track
`support-agent` is the [LLMOps track](/docs/mlops/llmops/track-map/) made concrete:
the eval gate is [Evals as CI](/docs/mlops/llmops/evals-as-ci/why-evals-are-ci/), the JSONL record
is [Observability and Tracing](/docs/mlops/llmops/observability-and-tracing/why-agents-are-hard-to-observe/),
and the refund cap is [Tools, Actions, and Guardrails](/docs/mlops/llmops/tools-actions-and-guardrails/why-tools-change-the-risk/).
`checkout-api` turns the [DevOps delivery loop](/docs/devops/) into a service you
can curl.
:::

---

**Next:** [support-agent walkthrough →](/docs/capstone/support-agent/) · [checkout-api walkthrough →](/docs/capstone/checkout-api/) · [verified environment →](/docs/capstone/environment/)
