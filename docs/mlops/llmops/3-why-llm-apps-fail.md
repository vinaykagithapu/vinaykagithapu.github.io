---
sidebar_position: 3
slug: why-llm-apps-fail
title: Why LLM Applications Fail
description: The failure patterns that appear after launch, why quality is a distribution rather than a boolean, and why silent failures are the most expensive kind.
---

# Why LLM Applications Fail

Most LLM applications do not fail dramatically. They fail quietly: an answer that is slightly wrong, a policy that is slightly stale, a tool that is called a little too often, a bill that is a little too high.

Quiet failures are harder to fix because nobody files a ticket. The user simply stops trusting the product.

## The demo conditions

A demo usually runs under four comfortable conditions:

| Demo condition | Production reality |
|---|---|
| Inputs were chosen by the builder | Inputs are chosen by users, attackers, and accidents |
| Sessions are short | Conversations accumulate history and ambiguity |
| Someone is watching | Nobody is watching until a metric or a customer complains |
| Cost is irrelevant | Every token has a price and a budget |

The demo is not a lie. It is a valid test of the happy path. The mistake is treating it as evidence about everything else.

## Quality is a distribution

A single test case gives you a boolean: pass or fail. Production gives you a distribution.

Suppose an eval set of 100 representative inputs produces 92 acceptable answers. That sounds strong. Now scale it:

| Daily requests | Failure rate | Bad experiences per day |
|---|---|---|
| 1,000 | 8% | 80 |
| 10,000 | 8% | 800 |
| 100,000 | 8% | 8,000 |

At small scale, 92% feels like success. At production scale, it is a support queue.

The same logic applies to cost and latency. An average is not a guarantee: a small fraction of very long conversations can dominate the bill, and a small fraction of slow tool calls can dominate the tail latency.

## Eight failure patterns

These are the patterns worth designing for first. They are generic; the names change by vendor, the mechanics do not.

### 1. Hallucination

The model states something false with confidence. It may invent a policy, a product, a citation, or a refund amount.

**Usual cause:** the task requires a fact the model was never given, or the prompt rewards a confident answer over an honest "I don't know".

**Countermeasure:** ground answers in retrieved sources, require citations, and give the model an explicit escape hatch.

### 2. Retrieval misses

The right document exists but is not retrieved, or the wrong document is retrieved and trusted.

**Usual cause:** chunking that splits meaning, embeddings that miss exact terms, no reranking, or permissions that silently remove results.

**Countermeasure:** retrieval evals, hybrid search, reranking, and visibility into which documents were used.

### 3. Tool misuse

The model calls the wrong tool, calls it with malformed arguments, calls a write tool when a read would do, or loops between two tools.

**Usual cause:** vague tool names and descriptions, too many tools, or no explicit stop condition.

**Countermeasure:** narrow tools, typed schemas, confirmation for side effects, and step or budget limits.

### 4. Prompt injection

Untrusted text — a user message, a retrieved page, a tool result — contains instructions that redirect the model.

**Usual cause:** the system treats all text as equally trustworthy.

**Countermeasure:** separate instructions from data, constrain what tools can do, and never let model output alone authorise a sensitive action.

### 5. Context degradation

The answer gets worse as the conversation or the retrieved context grows. Important instructions are buried, or stale history overrides current facts.

**Usual cause:** unbounded history, too many documents, or no summarisation strategy.

**Countermeasure:** context budgets, summarisation, recency rules, and putting critical instructions where they survive.

### 6. Cost blowout

A prompt change, a retry loop, or a long-context feature multiplies token usage. The bill arrives before the alert.

**Usual cause:** no per-request budget and no cost attribution.

**Countermeasure:** token budgets, per-conversation limits, cheaper models for simple steps, and cost alerts.

### 7. Latency tails

The average looks fine, but a meaningful share of users wait far too long. Multi-step agents amplify this: each step adds a chance of slowness.

**Usual cause:** sequential tool calls, large prompts, no streaming, and no timeout strategy.

**Countermeasure:** parallelise independent steps, stream partial output, set timeouts, and measure p95/p99 rather than the mean.

### 8. Silent regression

A model update, a prompt edit, or a data change makes quality worse without breaking anything visible. Uptime stays green.

**Usual cause:** no eval gate and no online quality signal.

**Countermeasure:** version everything, gate releases on evals, and monitor a quality proxy in production.

## Why failures stay hidden

Traditional monitoring answers "is the service running?" LLM failures usually happen while the service is perfectly healthy.

| Signal | What it tells you | What it misses |
|---|---|---|
| HTTP 200 rate | The request completed | Whether the answer was useful |
| Latency | How long it took | Whether the user gave up |
| Error logs | Crashes and exceptions | Wrong but well-formed answers |
| Token usage | How much was spent | Whether the spend bought quality |
| Thumbs up/down | A coarse signal | Most users never click |

You need at least three layers of evidence:

1. **Traces** — what the system actually did, step by step.
2. **Evaluations** — whether the output meets a standard, on a representative set.
3. **Product signals** — whether users succeeded: containment, escalation, retry, abandonment, edits.

No single layer is enough. Traces without evals tell you what happened but not whether it was good. Evals without traces tell you something is wrong but not where. Product signals without either tell you users are unhappy but not why.

## The unknown-unknowns problem

The hardest failures are the ones you did not think to test. You cannot enumerate every input, so you sample.

A practical sampling strategy:

- **Real inputs.** Pull a random sample of production requests, with PII removed.
- **Edge cases.** Empty input, very long input, multiple languages, contradictory instructions.
- **Adversarial inputs.** Attempts to extract data, bypass rules, or trigger tools.
- **Known failures.** Every incident becomes a permanent test case.
- **Synthetic variation.** Rephrase the same intent five ways to test robustness.

The eval set is a living asset. If it never grows, it stops representing production.

## Lab: build a failure inventory

1. List the last five bad LLM outputs you saw, from any product.
2. Classify each one using the eight patterns above.
3. For each, write the earliest signal that could have caught it.
4. Mark whether that signal exists today.
5. Pick the failure with the highest user impact and the weakest signal.
6. Write one test case that reproduces it. That is the first row of your eval set.

## Checklist

- [ ] I understand why a passing demo is weak evidence.
- [ ] I can explain quality as a distribution, not a boolean.
- [ ] I can name the eight common failure patterns.
- [ ] I know which failures are invisible to uptime monitoring.
- [ ] I have traces, evals, and product signals as separate evidence layers.
- [ ] Every known incident becomes a regression test.
- [ ] I sample real inputs, edge cases, and adversarial inputs.

Next: [turn measurement into a repeatable operating loop](/docs/mlops/llmops/the-llmops-loop).
