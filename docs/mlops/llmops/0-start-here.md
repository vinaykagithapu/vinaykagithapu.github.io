---
sidebar_position: 0
slug: track-map
title: The LLMOps Track
description: A map of the LLMOps track — eight modules, forty-one pages, and the order that makes them one system instead of eight topics.
image: /img/social/mlops.png
---

import {TrackProgress} from '@site/src/components/Progress';

# The LLMOps Track

This track is about one thing: taking an LLM application from a demo that works once to a system that works for everyone, at a cost the business accepts, and tells you when it breaks.

Eight modules. Forty-one pages. One running example.

<TrackProgress
  prefix="/docs/mlops/llmops"
  exclude={['/docs/mlops/llmops/track-map']}
  label="LLMOps module progress"
/>

<img src="/img/mlops/track-map.svg" width="800" height="480" loading="eager" decoding="async" alt="The track has three phases. Know the system covers why LLMOps exists and how context works. Control it covers evals, tools and guardrails, and observability. Operate it covers cost and reliability, rollout and improvement, and research over the open web. Each module is five pages." />

## How the track is built

The modules are not a list of topics. They are three phases of one argument.

**Phase 1 — Know the system.** What LLMOps is, why demos fail in production, and how the agent gets its context. You cannot evaluate or operate a system you cannot describe.

**Phase 2 — Control it.** Evals decide whether a change is safe. Tools and guardrails decide what the agent may do. Observability tells you what actually happened. These three are the control surface.

**Phase 3 — Operate it.** Cost, latency, and reliability decide whether it can run. Rollout and improvement decide whether it gets better. Research decides what happens when the answers live outside your corpus.

Each phase produces the evidence the next one needs. Evals without traces test fiction. Traces without evals produce opinions. Cost control without reliability buys cheap outages.

## The eight modules

| Module | What it answers |
|---|---|
| [1. Why LLMOps](/docs/mlops/llmops/why-llmops) | What is different about operating an LLM system? |
| [2. Context and Retrieval](/docs/mlops/llmops/context-and-retrieval/why-context-is-the-product) | What does the agent know, and where did it come from? |
| [3. Evals as CI](/docs/mlops/llmops/evals-as-ci/why-evals-are-ci) | How do we know a change is safe to ship? |
| [4. Tools, Actions, Guardrails](/docs/mlops/llmops/tools-actions-and-guardrails/why-tools-change-the-risk) | What may the agent do, and what stops it? |
| [5. Observability and Tracing](/docs/mlops/llmops/observability-and-tracing/why-agents-are-hard-to-observe) | What actually happened in that turn? |
| [6. Cost, Latency, and Reliability](/docs/mlops/llmops/cost-latency-and-reliability/where-the-cost-comes-from) | Can it run, and can it keep running? |
| [7. Rollout and Continuous Improvement](/docs/mlops/llmops/rollout-and-continuous-improvement/shipping-agent-changes) | How does it get better every week? |
| [8. Research on the Open Web](/docs/mlops/llmops/research-on-the-open-web/the-corpus-is-now-adversarial) | What happens when the corpus fights back? |

Every module is five pages. Each page ends with the next one, so you can read straight through or jump to a module and still land on your feet.

## The running example

One agent appears in every module: **`support-agent`**, a customer support assistant for a fictional retailer.

It answers questions about orders, refunds, and delivery. It retrieves from a product catalog and a policy corpus. It can look up an order, draft a refund, and escalate to a human. It runs on a budget, in front of real customers, and it is wrong sometimes.

The same agent is measured, traced, costed, canaried, and eventually sent out to read the web. That continuity is the point: the modules are not eight unrelated essays, they are eight views of one system.

If you want the full setup, read [The Running Example: support-agent](/docs/mlops/llmops/the-support-agent).

## Where to start

You do not have to begin at Module 1.

| If you… | Start at |
|---|---|
| Are new to LLMOps and want the shape of the field | [Module 1](/docs/mlops/llmops/why-llmops) |
| Own a retrieval system that gives inconsistent answers | [Module 2](/docs/mlops/llmops/context-and-retrieval/why-context-is-the-product) |
| Cannot tell whether a prompt change made things worse | [Module 3](/docs/mlops/llmops/evals-as-ci/why-evals-are-ci) |
| Worry about what the agent can do to a real account | [Module 4](/docs/mlops/llmops/tools-actions-and-guardrails/why-tools-change-the-risk) |
| Cannot explain why the agent said what it said | [Module 5](/docs/mlops/llmops/observability-and-tracing/why-agents-are-hard-to-observe) |
| Watched costs or p95 latency climb last quarter | [Module 6](/docs/mlops/llmops/cost-latency-and-reliability/where-the-cost-comes-from) |
| Ship weekly and want to ship daily without more incidents | [Module 7](/docs/mlops/llmops/rollout-and-continuous-improvement/shipping-agent-changes) |
| Need answers from sources you do not control | [Module 8](/docs/mlops/llmops/research-on-the-open-web/the-corpus-is-now-adversarial) |

If two rows describe you, read the earlier one first. The later modules assume you can measure what the earlier ones describe.

## What you can do at the end

- Describe your agent as a loop of context, decision, action, and observation — and name where it fails.
- Build an eval set from real traffic, with forbidden actions as well as expected answers.
- Put a gate in CI that blocks a prompt or model change when quality drops.
- Draw the tool surface, with permissions and confirmation at each boundary.
- Reconstruct a single bad answer from logs, spans, and trace IDs.
- State a cost and latency budget per turn, and enforce it.
- Canary a change, read the result, and roll it back without a meeting.
- Treat a web page as evidence rather than instruction.

That list is the track. Everything else is detail.

Next: [Module 1 — Why LLMOps](/docs/mlops/llmops/why-llmops) starts with the gap between a demo and a production system.
