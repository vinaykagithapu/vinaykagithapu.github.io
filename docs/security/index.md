---
sidebar_position: 1
slug: /security
sidebar_label: Overview
title: Security
description: Security for systems that can act — a seven-module track on securing AI agents, and the pipeline that gives them their authority.
image: /img/social/security.png
---

import {TrackProgress} from '@site/src/components/Progress';

# Security

Most security material is about systems that *store* things: a database, a bucket, a cluster. This section is about systems that *do* things — agents that call tools with someone's credentials, and the delivery pipeline that builds them and hands them those credentials.

That distinction drives everything here. An agent's blast radius is decided by what it can do, not by how clever the model is. A pipeline's blast radius is decided by what its jobs can reach, not by how many scanners it runs.

<TrackProgress track="security" label="Security progress" />

<figure className="doc-map">
  <img
    src="/img/devsecops/security-overview.svg"
    width="1000"
    height="540"
    loading="eager"
    decoding="async"
    alt="Animated map of the Security section: the delivery pipeline on the left supplies identity, provenance, and credentials to the seven-module agent track on the right, both meet in the toolgate capstone, and a return arrow marks that an agent incident is also a pipeline question."
  />
</figure>

## Two strands

| Strand | Length | The question it answers |
|---|---|---|
| **[Securing AI Agents](/docs/security/securing-ai-agents/track-map)** | 7 modules, 36 pages | What can the agent do, on whose behalf, and who keeps those answers true? |
| **[Securing the Pipeline](/docs/security/pipeline-security)** | one page | What can the pipeline do, who can change it, and what happens when it is the compromised thing? |

The first is a full track: threat model, prompt injection, tool and action security, data protection, agent identity, guardrails, and the program that runs them. The second is a single page, because the mechanics of hardening a delivery path already live in the [DevOps track](/docs/devops) — what it adds is the trust boundary those mechanics sit inside.

## Why they belong together

The two strands are one system seen at different times.

The pipeline is how authority gets *into* the agent: it builds the image, provisions the workload identity, injects the configuration, and holds the credentials that can do all three again. An agent incident is therefore also a pipeline question — what else can that identity reach, and which build produced the thing that misbehaved?

Read it the other way and it still holds. Every control in the agent track assumes the agent is what you deployed. Provenance is what makes that assumption true.

> A filter cannot fix a permission. A scanner cannot fix a credential. Start with what the system can do.

## Start here

| If you… | Start at |
|---|---|
| Are new to the section and want the shape of the problem | [The Securing AI Agents track map](/docs/security/securing-ai-agents/track-map) |
| Have an agent that reads untrusted content | [Module 2 — Prompt Injection](/docs/security/securing-ai-agents/prompt-injection-and-instruction-hierarchy/what-prompt-injection-actually-is) |
| Cannot say what the worst tool call can do | [Module 3 — Tool and Action Security](/docs/security/securing-ai-agents/tool-and-action-security/the-tool-surface-is-the-attack-surface) |
| Run agents on a shared service account | [Module 5 — Agent Identity](/docs/security/securing-ai-agents/agent-identity-and-credentials/the-shared-service-account) |
| Own the pipeline that ships the agent | [Securing the Pipeline](/docs/security/pipeline-security) |
| Own the program rather than a single agent | [Module 7 — The Program](/docs/security/securing-ai-agents/running-an-agent-security-program/what-a-program-owns) |

## How the agent track works

Each module is five pages, and each page follows the same shape: the failure mode, the model that explains it, a hand-drawn figure, the concrete controls, the mistakes people make, a lab, and a checklist.

One agent appears throughout — `support-agent`, the customer support assistant from the [LLMOps track](/docs/mlops/llmops/the-support-agent) — so the modules accumulate into one threat model instead of seven unrelated essays.

:::tip How to read the track
Do not read it as a list of threats. For each control, ask three questions: *what does it decide, what happens when it is uncertain, and what would have to change for it to stop being true?* The last one is what separates a control from a memory.
:::

## Capstone

The Security capstone is [`toolgate`](/docs/security/capstone/toolgate/) — a
policy enforcement gateway between an agent and its tools, with default-deny
tool allowlists, scoped agent keys, injection scanning, a `$200` auto-refund cap
in code, human approval above the cap, idempotency, and a hash-chained audit
log. The track's hardening work also applies to the published
[`support-agent`](/docs/mlops/capstone/support-agent/) and the
[checkout-api pipeline](/docs/security/pipeline-security/).

[Open the Security capstones →](/docs/security/capstone/) ·
[Run toolgate →](/docs/security/capstone/toolgate/)

---

**Related:** [DevOps](/docs/devops) builds the delivery path this section secures; [Pipeline Hardening](/docs/devops/ci-cd/pipeline-hardening) and [Registries and the Supply Chain](/docs/devops/containers/registries-and-supply-chain) cover the mechanics; [LLMOps](/docs/mlops/llmops/track-map) is where `support-agent` comes from.
