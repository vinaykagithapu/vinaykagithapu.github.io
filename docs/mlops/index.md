---
sidebar_position: 1
slug: /mlops
sidebar_label: Overview
title: MLOps
description: A hands-on MLOps track — model lifecycles, teams, data pipelines, and the eight-module LLMOps track that runs support-agent in production.
image: /img/social/mlops.png
---

import {TrackProgress} from '@site/src/components/Progress';

# MLOps

**MLOps** is how a model or an LLM application gets from a notebook to a system that people depend on. The interesting part is not the model file; it is everything around it — the data that feeds it, the pipeline that evaluates it, the loop that keeps it useful after launch, and the team that owns it when it breaks at 2 a.m.

This section builds that system in three parts, all on one running example.

<TrackProgress track="mlops" label="MLOps progress" />

<figure className="doc-map">
  <img
    src="/img/mlops/mlops-overview.svg"
    width="1000"
    height="520"
    loading="eager"
    decoding="async"
    alt="Animated map of the MLOps section: MLOps Fundamentals (8 pages) feeds Data Preparation (7 pages), which feeds LLMOps (41 pages, 8 modules). All three use the running example support-agent, shared with Securing AI Agents."
  />
</figure>

## The running example

The LLMOps modules follow one application from the first sketch to production operations:

> **`support-agent`** — a customer-support assistant for a fictional retailer. It answers questions about orders, refunds, and delivery, retrieves from a product catalog and policy corpus, and can look up an order, draft a refund, and escalate to a human. It runs on a budget, in front of real customers, and is wrong sometimes.

The fundamentals and data modules use smaller examples to teach the vocabulary and pipeline mechanics. By the time you reach LLMOps, those ideas converge on `support-agent` — the same agent the [Security](/docs/security/) track hardens.

## The three parts

| Part | Length | The question it answers |
|---|---|---|
| **[MLOps Fundamentals](/docs/mlops/mlops-fundamentals/getting-started)** | 8 pages | What is the lifecycle, who owns it, and how do CI, CD, CT, and CM fit together? |
| **[Data Preparation](/docs/mlops/data-preparation/getting-started)** | 7 pages | Where does the data come from, and how is it made trustworthy enough to train and serve? |
| **[LLMOps: Production AI Agents](/docs/mlops/llmops/track-map)** | 8 modules, 41 pages | How do you take an LLM application from a demo that works once to a system that works for everyone? |

The first two parts are the foundation. The third is the full track: why LLMOps exists, context and retrieval, evals as CI, tools and guardrails, observability, cost and reliability, rollout, and research on the open web.

## The curriculum

| # | Module | What you will be able to do |
|---|---|---|
| 1 | **[MLOps Fundamentals](/docs/mlops/mlops-fundamentals/getting-started)** | Describe the ML lifecycle, the roles around it, and the continuous practices that keep it reproducible. |
| 2 | **[Data Preparation](/docs/mlops/data-preparation/getting-started)** | Design ingestion, storage, cleaning, feature, and orchestration steps that another engineer can run. |
| 3 | **[LLMOps: Production AI Agents](/docs/mlops/llmops/track-map)** | Measure, evaluate, control, observe, and improve an LLM application in production. |

All three parts are complete. Read them in order, or jump to the part that matches the problem in front of you.

## Capstone

The capstone folder for this track is `mlops/capstone/` in the shared
[`vinaykagithapu/capstones`](https://github.com/vinaykagithapu/capstones)
repository. Its project, [`support-agent`](/docs/mlops/capstone/support-agent/),
turns everything above into a production system in seven stages — with a
complete system design, 46 tests, a 29-case eval gate, live HTTP smoke, and a
verified three-replica load test.

[Open the MLOps capstones →](/docs/mlops/capstone/)

## Start here

| If you… | Start at |
|---|---|
| Are new to MLOps and want the shared vocabulary | [MLOps Fundamentals — Getting Started](/docs/mlops/mlops-fundamentals/getting-started) |
| Own the data pipeline and need it to be reproducible | [Data Preparation — Getting Started](/docs/mlops/data-preparation/getting-started) |
| Have an LLM demo and need to make it dependable | [The LLMOps track map](/docs/mlops/llmops/track-map) |
| Need to know what the agent is allowed to do | [Tools, Actions, and Guardrails](/docs/mlops/llmops/tools-actions-and-guardrails/why-tools-change-the-risk) |
| Cannot explain a bad answer after the fact | [Observability and Tracing](/docs/mlops/llmops/observability-and-tracing/why-agents-are-hard-to-observe) |
| Are securing the same agent | [Securing AI Agents](/docs/security/securing-ai-agents/track-map) |

## How each module works

1. **The failure it prevents** — the concrete problem the practice exists to avoid.
2. **The model** — one diagram and the minimum theory needed to reason about it.
3. **The controls or commands** — what to implement, and where.
4. **The mistakes people make** — the shortcuts that look fine until they don't.
5. **The lab and checklist** — something you can run and a way to audit an existing setup.

:::tip Follow the data, then the evidence
In the fundamentals, follow the data from collection to serving. In LLMOps, follow the evidence: an eval, a trace, a cost number, a canary result. Every production decision should be able to point at one.
:::

---

**Related:** [DevOps](/docs/devops/) builds the delivery path these applications ship on; [Security](/docs/security/) hardens the agent and the pipeline; [AI Tools](/docs/ai-tools/) covers the agents used to build them.
