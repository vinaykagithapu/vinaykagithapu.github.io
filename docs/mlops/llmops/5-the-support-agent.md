---
sidebar_position: 5
slug: the-support-agent
title: "The Running Example: support-agent"
description: Meet support-agent, the customer-support assistant used throughout this track, and the baseline it must beat.
---

# The Running Example: `support-agent`

Every module in this track operates the same system: **`support-agent`**, a customer-support assistant for an online store.

It is deliberately ordinary. That is the point. The hard problems in LLMOps are not exotic; they appear in the first useful assistant a team ships.

## Why a support agent

A support agent exercises almost every part of the stack:

| Property | Why it matters |
|---|---|
| **Retrieval** | It must answer from policies, help articles, and order data |
| **Tools** | It looks up orders and can issue refunds |
| **Side effects** | A wrong refund is real money, not a bad paragraph |
| **Personal data** | It sees names, addresses, and order history |
| **Multi-turn conversation** | Context grows, changes, and sometimes contradicts itself |
| **Human handoff** | It must know when to stop and escalate |
| **Variable cost** | Long conversations and tool loops change the bill |
| **Clear success signal** | The customer is either helped or escalated |

A coding assistant or an internal search tool would teach less. A support agent gives us quality, safety, cost, and reliability in one place.

## What it does

`support-agent` handles four jobs:

1. **Order status** — "Where is my order?" It looks up the order and explains the current state.
2. **Policy questions** — "Can I return an item after 30 days?" It answers from the current policy.
3. **Refunds** — "This arrived broken." It checks eligibility and can issue a refund within limits.
4. **Escalation** — Anything outside its authority goes to a human with a summary.

It is not a general chatbot. It has a narrow job, a known audience, and explicit boundaries.

## The shape of the system

```text
customer message
      │
      ▼
 input guardrail
      │
      ▼
 orchestrator ──────────────┐
      │                     │
      ├──► search_policy    │  read
      ├──► lookup_order     │  read
      ├──► issue_refund     │  write
      └──► escalate         │  handoff
      │                     │
      ▼                     │
    model ◄─────────────────┘
      │
      ▼
 output guardrail
      │
      ▼
 reply + trace + cost record
```

The orchestrator decides which tools are available for the current step. The model chooses among them. Guardrails check both directions. Every step is traced.

## The tools

Tool descriptions are part of the product. A vague description produces vague behaviour.

| Tool | Type | Input | Side effect | Guardrail |
|---|---|---|---|---|
| `search_policy` | Read | Question or keywords | None | Returns cited passages only |
| `lookup_order` | Read | Order ID, customer ID | None | Scoped to the authenticated customer |
| `issue_refund` | Write | Order ID, amount, reason | Moves money | Limit per order, idempotency key, confirmation |
| `escalate_to_human` | Handoff | Conversation summary, priority | Creates a ticket | Always allowed |

Two rules apply from the start:

- **Read before write.** The agent must look up the order and the policy before issuing a refund.
- **Write tools are never called on model output alone.** The orchestrator validates the arguments, checks the limit, and records the decision.

## The baseline

Before improving anything, we need a baseline. These are illustrative starting numbers for the example; your system will have its own.

| Metric | Baseline | Target after the track |
|---|---|---|
| Answer accuracy on golden set | 78% | 92% |
| Policy citation coverage | 61% | 95% |
| Refund errors per 1,000 conversations | 9 | Under 1 |
| Containment (resolved without human) | 54% | 70% |
| p95 response latency | 6.8 s | Under 4 s |
| Cost per conversation | $0.14 | Under $0.09 |
| Escalations with a useful summary | 40% | 90% |

The numbers are not the lesson. The lesson is that **every one of them is measurable before and after a change**.

## What "good" means here

The agent is good when:

- It answers from current policy, and says so when it does not know.
- It never issues a refund the policy does not allow.
- It escalates early when the request is outside its authority.
- It keeps personal data out of logs and prompts it does not need.
- It responds fast enough that the customer waits.
- It costs less than the human time it replaces — without hiding failures to get there.

Notice that none of these are "the model is smart". They are properties of the system.

## Ground rules for the labs

The labs in this track are designed to be safe to run:

- Use synthetic or anonymised data. Never paste real customer records into a prompt.
- Use a sandbox for write tools. A refund tool in a lab should move fake money.
- Set a hard budget before calling a paid model.
- Keep prompts, datasets, and eval results in version control where possible.
- Treat every vendor as replaceable. The concepts outlive the API.

## The track ahead

| Module | What we will do to `support-agent` |
|---|---|
| **1. Why LLMOps** | Establish the vocabulary and the baseline |
| **2. Context and retrieval** | Make policy answers grounded and current |
| **3. Evals as CI** | Build the golden set and gate releases on it |
| **4. Agent runtime and tools** | Make tool use safe, idempotent, and debuggable |
| **5. Observability and reliability** | Trace it, set SLOs, canary changes, handle incidents |
| **6. Security, cost, and governance** | Defend against injection, control spend, and audit actions |

Each module ends with a lab that changes one part of this system and measures the result.

## Lab: write the baseline contract

Before the next module, write a one-page contract for your own system — or for `support-agent` if you are following along without one.

1. **Job.** What is the one thing it must do well?
2. **Users.** Who uses it, and what do they expect?
3. **Boundaries.** What must it never do?
4. **Tools.** Which are read-only, and which change something?
5. **Data.** What personal or sensitive data can enter the prompt?
6. **Success.** Which three numbers define success?
7. **Failure.** Which failure would be unacceptable, even once?
8. **Owner.** Who is accountable when it misbehaves?

Keep it short enough that a new engineer can read it in five minutes. That document is the reference for every change that follows.

## Checklist

- [ ] The system has one clear job and a named audience.
- [ ] Read tools and write tools are separated.
- [ ] Write tools have limits, validation, and idempotency.
- [ ] Escalation is a first-class outcome, not a failure.
- [ ] The baseline is measured, not assumed.
- [ ] Success includes quality, latency, and cost.
- [ ] Labs use synthetic data and sandboxed side effects.
- [ ] The system has a named owner.

Next: [Module 2 — Context and Retrieval](/docs/mlops/llmops/context-and-retrieval/why-context-is-the-product) makes policy answers grounded, current, and permission-aware.
