---
sidebar_position: 1
slug: /devops/capstone
sidebar_label: Capstone
title: DevOps capstones
description: Runnable DevOps capstone projects from one repository — checkout-api, a retry-safe checkout service with tests, a live smoke test, JSON logs, and Prometheus metrics.
---

# DevOps capstones

The DevOps track ends in a service you can build, ship, and break on purpose.
Capstone projects live in the same shared repository as every other track,
[`vinaykagithapu/capstones`](https://github.com/vinaykagithapu/capstones), under
`<track>/capstone/<project>/`. This folder mirrors that layout for DevOps:
`devops/capstone/<project>/` in the repository and
`/docs/devops/capstone/<project>/` on the site.

## Projects in this track

<div className="track-grid">

<a className="track-card" href="/docs/devops/capstone/checkout-api/">
  <span className="track-kicker">Delivery · reliability</span>
  <span className="track-title">checkout-api</span>
  <span className="track-text">An idempotent checkout service with retry-safe payments, a guarded order state machine, JSON access logs, Prometheus metrics, a digest-pinned non-root container, 9 tests, and a verified live smoke test.</span>
  <span className="track-more">Open the project →</span>
</a>

</div>

## The one-repository layout

```text
capstones/
├── mlops/capstone/
│   └── support-agent/
├── devops/capstone/
│   └── checkout-api/       ← this track
├── security/capstone/
│   └── toolgate/           # Security policy gateway
└── ai-tools/capstone/
    └── modelmux/           # AI Tools model gateway
```

Each project folder is self-contained: application code, tests, a pinned
`Dockerfile`, a smoke script, a README, and a CI job. Adding a DevOps project
means adding one folder under `devops/capstone/<project>/`, one CI job, and one
docs folder under `docs/devops/capstone/<project>/`.

Browse the repository:
[`devops/capstone/`](https://github.com/vinaykagithapu/capstones/tree/main/devops/capstone) ·
[`capstones`](https://github.com/vinaykagithapu/capstones).

## Other tracks

- [MLOps capstones](/docs/mlops/capstone/) — `support-agent`
- [Security capstones](/docs/security/capstone/) — `toolgate`
- [AI Tools capstones](/docs/ai-tools/capstone/) — `modelmux`
- [The DevOps track overview](/docs/devops/)
