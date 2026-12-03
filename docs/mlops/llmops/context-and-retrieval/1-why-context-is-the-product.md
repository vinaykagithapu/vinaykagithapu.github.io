---
sidebar_position: 1
slug: why-context-is-the-product
title: Why Context Is the Product
description: Why retrieval is a product decision, when to ground an answer instead of trusting the model, and the five qualities of useful context.
---

# Why Context Is the Product

Module 1 ended with a simple claim: the model only sees the request you assemble. For a support agent, most of that request is **context** — the policies, order facts, and help articles the model is allowed to use.

That makes retrieval a product surface, not a plumbing detail. The difference between a correct refund answer and a confident wrong one is often a document that was never retrieved.

## The model does not know your policy

A general model has seen a lot of text. It has not seen today's return policy, this customer's order, or the exception your legal team added last week.

There are only four places an answer can come from:

| Source | Good for | Risk |
|---|---|---|
| **The prompt** | Role, rules, tone, output format | Long instructions crowd out the facts |
| **Retrieved context** | Policies, help articles, account notes | Missing, stale, or wrong passages |
| **A tool** | Live order status, balances, inventory | Latency, permissions, side effects |
| **The model's prior knowledge** | General language and reasoning | Confident invention of specifics |

A useful rule:

> If the answer would embarrass you when it is wrong, ground it in a source or fetch it with a tool.

For `support-agent`, that means policy questions retrieve the current policy, and order questions call `lookup_order`. Neither is left to the model's memory.

## Grounding is not the same as memory

Two systems can both "know" something, with very different guarantees.

| | Memory | Grounding |
|---|---|---|
| Where it lives | Model weights | Retrieved documents or tool results |
| Updates | Retrain or replace the model | Update the source, re-index |
| Attribution | None | Source and passage |
| Failure mode | Confident invention | Missing or stale passage |
| Best for | Language, reasoning, style | Facts, policies, customer data |

Fine-tuning can teach a model a format or a style. It is a poor way to keep a policy current. A policy changes on Tuesday; the model should not need a training run to notice.

## What RAG actually is

**Retrieval-augmented generation (RAG)** means retrieving relevant text at request time and placing it in the prompt before the model answers.

The idea is simple. The engineering is not:

1. Decide which sources are authoritative.
2. Split them into passages that make sense alone.
3. Index those passages so they can be found.
4. Retrieve candidates for a question.
5. Filter, rank, and fit them into the context budget.
6. Make the model answer from them, with citations.
7. Evaluate whether the right passage was found.

Steps 1–3 are mostly offline. Steps 4–7 happen on every request, under latency and cost constraints.

## When not to retrieve

RAG is not a default. It adds a system, a latency budget, and a new failure mode.

| Situation | Better approach |
|---|---|
| The facts are small and stable | Put them directly in the prompt |
| The answer needs a live transaction | Call a tool |
| The task is creative writing | Retrieve only if facts are required |
| The corpus is one short document | Include the document |
| The question is about the conversation | Use conversation history |
| The answer must be computed | Use code or a database query |

The decision is about **where the truth lives**, not about which technique sounds modern.

## Five qualities of useful context

Retrieved text is not automatically useful. Judge it on five dimensions:

### 1. Relevance

Does the passage address the question? A document about refunds is not relevant to a question about shipping delays, even if both mention "order".

### 2. Sufficiency

Does the passage contain enough to answer? A sentence that says "see the exception table" is not sufficient without the table.

### 3. Freshness

Is it the current version? A perfect answer from last year's policy is still wrong.

### 4. Permission

Is this user allowed to see it? Retrieval must respect the same access rules as the source system. Filtering after generation is too late.

### 5. Concision

Does it fit without crowding out other needs? More text is not more truth; it is more tokens and more distraction.

A passage can be relevant and fresh but unauthorized. It can be authorized and sufficient but stale. All five have to hold.

## The support-agent context map

Different questions need different sources. Writing this map down prevents the team from treating "the knowledge base" as one undifferentiated blob.

| Customer question | Primary source | Secondary | Never |
|---|---|---|---|
| "Can I return this after 30 days?" | Return policy | Order delivery date | Another customer's order |
| "Where is my order?" | `lookup_order` | Carrier status | Policy documents |
| "This arrived broken." | Order + refund policy | Damage policy | Model's guess at eligibility |
| "Why was I charged twice?" | Billing tool | Refund policy | General payment advice |
| "Do you price match?" | Current promotions | Policy exceptions | Old marketing pages |

The map is also a permission map. It says which sources may be combined and which must never be.

## Context has a cost

Every retrieved passage spends tokens. Tokens spend money and attention.

A useful exercise: take one production question and count the tokens in the final request. Then ask what each block contributed.

| Block | Tokens | Did it change the answer? |
|---|---|---|
| System rules | 420 | Yes — format and boundaries |
| Conversation history | 900 | Partly — recent turns mattered |
| Retrieved policies | 2,400 | Yes — two of five passages were used |
| Tool definitions | 600 | Yes — but only two tools were called |
| Output reserve | 500 | Necessary |

If most retrieved text did not change the answer, the retrieval is too generous. Precision is a cost feature.

## The failure this module prevents

The most common support-agent failure is not a rude answer. It is a **plausible answer from the wrong source**: an outdated policy, a similar customer's order, or a general article that sounds authoritative.

The fix is not a stronger model. It is a retrieval system that knows what is authoritative, current, permitted, and sufficient — and can show its sources.

## Lab: map one question to its sources

1. Pick one real question your system answers.
2. Write where the authoritative answer lives today.
3. Mark whether the system currently retrieves it, calls a tool, or guesses.
4. List the permission rule for that source.
5. Write what "fresh" means for it — minutes, days, or a release cycle.
6. Write the failure you would least want: stale, missing, unauthorized, or overlong.
7. Add one negative case: a question the system should refuse or escalate.

## Checklist

- [ ] I can name the four places an answer can come from.
- [ ] I know which facts must be grounded rather than recalled.
- [ ] I have decided when retrieval is not the right tool.
- [ ] I can judge context on relevance, sufficiency, freshness, permission, and concision.
- [ ] I have a source map for the questions the system handles.
- [ ] Permissions are applied before retrieval, not after generation.
- [ ] I know the token cost of the context I send.

Next: [follow one question through the retrieval pipeline](/docs/mlops/llmops/context-and-retrieval/the-retrieval-pipeline).
