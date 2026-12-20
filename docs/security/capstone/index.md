---
sidebar_position: 1
slug: /security/capstone
sidebar_label: Capstone
title: Security capstones
description: Security capstone projects in the shared capstones repository — current hardening of support-agent and the pipeline that ships checkout-api, plus where future projects go.
---

# Security capstones

The Security track is where the other capstones get hardened. Every project in
the shared [`capstones`](https://github.com/vinaykagithapu/capstones) repository
lives under `<track>/capstone/<project>/`; this track's folder is reserved at
`security/capstone/` in the repository and `/docs/security/capstone/` on the
site.

## Hardening work on the published capstones

No standalone Security project is published yet. Until one lands here, the
track works on the two projects already in the repository:

<div className="track-grid">

<a className="track-card" href="/docs/mlops/capstone/support-agent/">
  <span className="track-kicker">Securing AI Agents · 7 modules</span>
  <span className="track-title">support-agent</span>
  <span className="track-text">The agent threat model, prompt injection, tool and action security, data protection, agent identity, guardrails, and a security program — all applied to the LLMOps capstone's retrieval, tools, guardrails, and traces.</span>
  <span className="track-more">Open support-agent →</span>
</a>

<a className="track-card" href="/docs/security/pipeline-security/">
  <span className="track-kicker">Securing the Pipeline</span>
  <span className="track-title">checkout-api pipeline</span>
  <span className="track-text">OIDC identity, provenance gates, log hygiene, and a tested break-glass plan for the CI/CD system that builds, tests, and ships the DevOps capstone from the shared repository.</span>
  <span className="track-more">Read Securing the Pipeline →</span>
</a>

</div>

## Where new projects go

```text
capstones/
├── mlops/capstone/
│   └── support-agent/
├── devops/capstone/
│   └── checkout-api/
├── security/capstone/      ← future Security projects
└── ai-tools/capstone/
```

A project here follows the same contract as the published capstones: its own
folder under `security/capstone/<project>/`, a first page that opens with the
complete system design and animated diagrams, a pinned `Dockerfile`, tests, a
smoke test, and a job in the shared
[CI workflow](https://github.com/vinaykagithapu/capstones/blob/main/.github/workflows/ci.yml).

## Other tracks

- [MLOps capstones](/docs/mlops/capstone/) — `support-agent`
- [DevOps capstones](/docs/devops/capstone/) — `checkout-api`
- [AI Tools capstones](/docs/ai-tools/capstone/)
- [The Security track overview](/docs/security/)
