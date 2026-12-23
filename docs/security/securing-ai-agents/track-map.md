---
sidebar_position: 0
slug: track-map
title: The Securing AI Agents Track
description: "A map of the Security track — seven modules, thirty-six pages, and one argument: reduce the authority before you add detection."
image: /img/social/security.png
---

import {TrackProgress} from '@site/src/components/Progress';

# The Securing AI Agents Track

This track is about one thing: an agent is software with authority, and authority is what gets you breached.

Not capabilities. Not the model. The permission to move money, read a customer's history, call an internal API, and send something outbound. Seven modules, thirty-six pages, one running example, and one order of operations.

<TrackProgress
  prefix="/docs/security/securing-ai-agents"
  label="Securing AI Agents progress"
/>

![Three phases. Frame the risk holds the threat model. Reduce the authority holds prompt injection, tool and action security, data protection, and agent identity. Contain and govern holds guardrails and human oversight, then the program itself. A footer reads: the order is the argument — authority first, detection second, process last.](/img/devsecops/security-track-map.svg)

## How the track is built

The modules are not a list of threats. They are three phases of a single argument.

**Phase 1 — Frame the risk.** An agent is a system that takes actions on someone's behalf. The threat model starts from what it can do, not from what it can say. Everything later in the track reuses that framing: blast radius is action.

**Phase 2 — Reduce the authority.** Four modules, each removing a way for the agent to exceed what its user could do: injected instructions arriving as data, tools that act on unchecked arguments, data that leaves with the answer, credentials that cannot tell one action from another. This is where the actual security lives, and it is all structural.

**Phase 3 — Contain and govern.** What still gets through, and who keeps the controls true. Guardrails and human oversight are backstops — worth building, worthless as boundaries. The final module is the program: register, tiers, gate, metrics, cadence.

The order is not a curriculum preference. A filter cannot fix a permission. A review queue cannot fix a credential that cannot be revoked. Teams that start at Phase 3 build detection around authority they never reduced, and pay for it in false positives and reviewed-but-wrong decisions.

## The seven modules

| Module | What it answers |
|---|---|
| [1. The Agent Threat Model](/docs/security/securing-ai-agents/the-agent-threat-model/what-changes-when-software-has-agency) | What is different about software that acts? |
| [2. Prompt Injection](/docs/security/securing-ai-agents/prompt-injection-and-instruction-hierarchy/what-prompt-injection-actually-is) | Why does data become instruction, and what stops it? |
| [3. Tool and Action Security](/docs/security/securing-ai-agents/tool-and-action-security/the-tool-surface-is-the-attack-surface) | What can the agent do, and where is the check? |
| [4. Data Protection and Exfiltration](/docs/security/securing-ai-agents/data-protection-and-exfiltration/what-the-agent-can-see) | What does it know, and where can it go? |
| [5. Agent Identity and Credentials](/docs/security/securing-ai-agents/agent-identity-and-credentials/the-shared-service-account) | Who is it acting as, and can you revoke it? |
| [6. Guardrails and Human Oversight](/docs/security/securing-ai-agents/guardrails-and-human-oversight/what-a-guardrail-can-do) | What contains what gets through? |
| [7. Running an Agent Security Program](/docs/security/securing-ai-agents/running-an-agent-security-program/what-a-program-owns) | Who keeps all of this true next year? |

Every module is five pages. Each page ends with the next, so you can read straight through or drop into a module and still land on your feet.

## The running example

One agent appears in every module: **`support-agent`**, the customer support assistant from the LLMOps track.

It answers questions about orders, refunds, and delivery. It retrieves from a product catalog and a policy corpus. It can look up an order, draft a refund, and escalate to a human. It runs with real credentials against real customer data, in front of real customers, and it is wrong sometimes.

The same agent is threat-modelled, injected, given a tool surface, scoped, delegated, filtered, reviewed, and finally registered and gated. The continuity is the point: the modules are not seven essays about AI risk, they are seven views of one system's authority.

If you want the full setup, read [The Running Example: support-agent](/docs/mlops/llmops/the-support-agent).

## Where to start

You do not have to begin at Module 1.

| If you… | Start at |
|---|---|
| Are new to agent security and want the shape of the problem | [Module 1](/docs/security/securing-ai-agents/the-agent-threat-model/what-changes-when-software-has-agency) |
| Have an agent that reads untrusted content | [Module 2](/docs/security/securing-ai-agents/prompt-injection-and-instruction-hierarchy/what-prompt-injection-actually-is) |
| Cannot answer "what is the worst this tool call can do?" | [Module 3](/docs/security/securing-ai-agents/tool-and-action-security/the-tool-surface-is-the-attack-surface) |
| Worry about what leaves with the answer | [Module 4](/docs/security/securing-ai-agents/data-protection-and-exfiltration/what-the-agent-can-see) |
| Run agents on a shared service account | [Module 5](/docs/security/securing-ai-agents/agent-identity-and-credentials/the-shared-service-account) |
| Need a filter, a queue, or a reviewer that actually works | [Module 6](/docs/security/securing-ai-agents/guardrails-and-human-oversight/what-a-guardrail-can-do) |
| Own the program, not the agent | [Module 7](/docs/security/securing-ai-agents/running-an-agent-security-program/what-a-program-owns) |

If two rows describe you, read the earlier one first. The later modules assume the authority reduction the earlier ones describe.

## What you can do at the end

- Write a one-page threat model for an agent that says what it can do, to whose data, with what effect.
- Explain why a prompt injection is a permissions problem wearing a text problem's clothes.
- Bound a tool call by schema, threshold, and effect class — and say what happens on doubt.
- Design an egress path with a canary and a gate, and test both.
- Replace a shared service account with delegation, scoped credentials, and a revoke path you have timed.
- Place guardrails where they belong, and state honestly what each one can and cannot catch.
- Run a register, a launch gate, a cadence, and a metrics pair that survive a reorg.

That list is the track. Everything else is detail.

Next: [Module 1 — The Agent Threat Model](/docs/security/securing-ai-agents/the-agent-threat-model/what-changes-when-software-has-agency) starts with what changes when software has agency.
