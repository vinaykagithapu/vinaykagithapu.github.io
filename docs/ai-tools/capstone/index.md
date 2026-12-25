---
sidebar_position: 1
slug: /ai-tools/capstone
sidebar_label: Capstone
title: AI Tools capstones
description: AI Tools capstone projects in the shared capstones repository — modelmux, an OpenAI-compatible model gateway with alias routing, fallbacks, circuit breaking, integer-cent budgets, response caching, SSE streaming, and prompt-hash traces.
---

# AI Tools capstones

The AI Tools track covers the agents and toolchain used to build everything
else, and its capstone closes the loop: an OpenAI-compatible model gateway
that sits between agents and the providers they call. Every project in the
shared [`capstones`](https://github.com/vinaykagithapu/capstones) repository
lives under `<track>/capstone/<project>/`; this track's folder is
`ai-tools/capstone/` in the repository and `/docs/ai-tools/capstone/` on the
site.

## Projects in this track

<div className="track-grid">

<a className="track-card" href="/docs/ai-tools/capstone/modelmux/">
  <span className="track-kicker">AI Tools · Model gateway</span>
  <span className="track-title">modelmux</span>
  <span className="track-text">An OpenAI-compatible gateway for agents: hashed API keys with alias scopes, ordered provider fallbacks, a per-provider circuit breaker, integer-cent daily budgets with atomic reservations, a bounded TTL/LRU cache for temperature-0 requests, SSE streaming, prompt-hash-only traces, Prometheus metrics, and an operator CLI. 129 tests, 15/15 evals, live smoke, 120-request load test, hardened Compose.</span>
  <span className="track-more">Open modelmux →</span>
</a>

</div>

## Where new projects go

```text
capstones/
├── mlops/capstone/
│   └── support-agent/
├── devops/capstone/
│   └── checkout-api/
├── security/capstone/
│   └── toolgate/
└── ai-tools/capstone/
    └── modelmux/          ← AI Tools model gateway
```

Every project in the repository follows the same contract:

- Its own folder under `<track>/capstone/<project>/`, self-contained with code,
  tests, a pinned `Dockerfile`, a smoke script, and a README.
- A site folder at `docs/<track>/capstone/<project>/` whose first page opens
  with the complete system design and animated diagrams, kept simple and
  high-level.
- A verified run recorded in
  [`ENVIRONMENT.md`](https://github.com/vinaykagithapu/capstones/blob/main/ENVIRONMENT.md)
  and a job in the shared
  [CI workflow](https://github.com/vinaykagithapu/capstones/blob/main/.github/workflows/ci.yml).

## Other tracks

- [MLOps capstones](/docs/mlops/capstone/) — `support-agent`
- [DevOps capstones](/docs/devops/capstone/) — `checkout-api`
- [Security capstones](/docs/security/capstone/) — `toolgate`
- [The AI Tools track overview](/docs/ai-tools/)
