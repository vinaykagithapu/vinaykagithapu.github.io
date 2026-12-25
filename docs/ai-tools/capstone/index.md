---
sidebar_position: 1
slug: /ai-tools/capstone
sidebar_label: Capstone
title: AI Tools capstones
description: AI Tools capstone projects in the shared capstones repository — where projects go under ai-tools/capstone and how they follow the same contract as the MLOps and DevOps capstones.
---

# AI Tools capstones

The AI Tools track covers the agents and toolchain used to build everything
else. Its capstone folder exists in the shared
[`capstones`](https://github.com/vinaykagithapu/capstones) repository:
`ai-tools/capstone/` in the repository mirrors `/docs/ai-tools/capstone/` here.

No AI Tools capstone is published yet. The folder is reserved so the next
project has a home next to the published LLMOps, DevOps, and Security projects.

## Where new projects go

```text
capstones/
├── mlops/capstone/
│   └── support-agent/
├── devops/capstone/
│   └── checkout-api/
├── security/capstone/
│   └── toolgate/
└── ai-tools/capstone/      ← future AI Tools projects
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

## Until then

Start with the [AI Tools overview](/docs/ai-tools/), or read the three
published capstones in [MLOps capstones](/docs/mlops/capstone/),
[DevOps capstones](/docs/devops/capstone/), and
[Security capstones](/docs/security/capstone/).
