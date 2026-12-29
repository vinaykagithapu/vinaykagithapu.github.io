---
sidebar_position: 1
slug: /mlops/capstone
sidebar_label: Capstone
title: MLOps capstones
description: Runnable MLOps and LLMOps capstone projects from one repository — support-agent in seven stages, from first run to load-balanced production.
---

# MLOps capstones

The MLOps track ends in code you can build, test, break, and run. Every capstone
lives in one shared repository,
[`vinaykagithapu/capstones`](https://github.com/vinaykagithapu/capstones), under
`<track>/capstone/<project>/`. This folder mirrors that layout for MLOps:
`mlops/capstone/<project>/` in the repository and
`/docs/mlops/capstone/<project>/` on the site. One repository holds every
track's projects; each project gets its own folder with its own code, tests,
Dockerfile, smoke test, and CI job.

## Projects in this track

<div className="track-grid">

<a className="track-card" href="/docs/mlops/capstone/support-agent/">
  <span className="track-kicker">LLMOps · 7 stages</span>
  <span className="track-title">support-agent</span>
  <span className="track-text">A customer-support LLM agent grounded in policy retrieval with citations, allowlisted order and refund tools with a $200 cap enforced in code, input and output guardrails, traces, Prometheus metrics, API-key auth, rate limits, retries, a circuit breaker, and three load-balanced replicas.</span>
  <span className="track-more">Open the project →</span>
</a>

<a className="track-card" href="/docs/mlops/capstone/loop-budget/">
  <span className="track-kicker">LLMOps · 4 stages</span>
  <span className="track-title">loop-budget</span>
  <span className="track-text">NVIDIA's Dory2.0 4B is a looped model: one shared 24-layer block runs 1–4 times per token, so a single checkpoint has four compute budgets. This capstone runs it on a two-core laptop CPU and measures accuracy, throughput and cost per solved task at each loop count, where the ladder turns out not to be monotone and the published cost curve inverts. It then routes requests between two warm tiers and gates CI on a pinned budget.</span>
  <span className="track-more">Open the project →</span>
</a>

</div>

## The one-repository layout

```text
capstones/
├── mlops/capstone/
│   ├── support-agent/      ← this track: 7 stages
│   └── loop-budget/        # compute budget for a looped model
├── devops/capstone/
│   └── checkout-api/
├── security/capstone/
│   └── toolgate/           # Security policy gateway
└── ai-tools/capstone/
    └── modelmux/           # AI Tools model gateway
```

Each project folder is self-contained: `app/`, `data/`, `evals/`, `tests/`,
`scripts/`, `deploy/`, `Dockerfile`, `docker-compose.yml`, `Makefile`,
`requirements.txt`, and its own README. Adding a project means adding one folder
under `mlops/capstone/<project>/`, one CI job, and one docs folder under
`docs/mlops/capstone/<project>/`.

Browse the repository:
[`mlops/capstone/`](https://github.com/vinaykagithapu/capstones/tree/main/mlops/capstone) ·
[`capstones`](https://github.com/vinaykagithapu/capstones).

## Other tracks

- [DevOps capstones](/docs/devops/capstone/) — `checkout-api`
- [Security capstones](/docs/security/capstone/) — `toolgate`
- [AI Tools capstones](/docs/ai-tools/capstone/) — `modelmux`
- [The MLOps track overview](/docs/mlops/)
