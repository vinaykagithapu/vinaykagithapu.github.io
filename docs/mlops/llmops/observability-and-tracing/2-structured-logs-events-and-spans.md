---
sidebar_position: 2
slug: structured-logs-events-and-spans
title: Structured Logs, Events, and Spans
description: How to record agent behavior as structured events and spans, what attributes to capture, how to handle content and PII, and how to propagate trace context.
---

# Structured Logs, Events, and Spans

Most agent observability fails for a boring reason: the records are strings.

```text
2026-12-03 10:14:02 INFO agent called tool issue_refund for order 1042 ok
```

That line cannot be filtered by tool name, joined to a trace, aggregated by customer, or replayed. It is a sentence, not evidence.

This page is about the shape of the record.

![Anatomy of one agent trace: a root turn span with child spans for input guard, retrieval, two model calls, a tool call, and an output guard. Each span carries attributes such as prompt version, token counts, cost, and stop reason.](/img/mlops/trace-anatomy.svg)

## Three record types

| Record | Answers | Lifetime |
|---|---|---|
| **Event** | What happened at this instant? | Appended, immutable |
| **Span** | How long did this step take, and what did it touch? | Start and end, nested |
| **Metric** | How often does this happen across turns? | Aggregated, time series |

You need all three. Events are the atoms, spans give them structure, metrics give them scale.

A useful rule: **if a thing has a duration, it is a span. If it has a decision, it is an event. If it has a rate, it is a metric.**

## The event schema

Every event should carry the same envelope.

```json
{
  "ts": "2026-12-03T10:14:02.418Z",
  "trace_id": "8f2c1d9a4b7e",
  "span_id": "a41b",
  "parent_span_id": "root",
  "event": "tool.proposed",
  "turn_id": "turn_12",
  "conversation_id": "conv_991",
  "customer_id": "cust_17",
  "agent": { "name": "support-agent", "version": "2026.12.1" },
  "model": { "provider": "vendor", "name": "model-x", "prompt_version": "v42" },
  "attrs": {
    "tool": "issue_refund",
    "order_id": "order_1042",
    "amount_cents": 8499,
    "reason": "damaged"
  }
}
```

The envelope is fixed. `attrs` is per-event. That split keeps queries consistent while letting each event carry what it needs.

### Event names

Use `noun.verb` in the past or present tense, consistently.

| Good | Bad |
|---|---|
| `tool.proposed` | `CallingTool` |
| `tool.executed` | `tool call happened` |
| `policy.denied` | `DENIED!!!` |
| `retrieval.completed` | `got chunks` |
| `approval.granted` | `user said yes` |
| `guardrail.blocked` | `filter` |

A stable vocabulary is what makes aggregation possible. Renaming an event silently breaks every dashboard that depends on it, so version the schema and treat names as an API.

## The span schema

A span wraps a unit of work.

```json
{
  "trace_id": "8f2c1d9a4b7e",
  "span_id": "b73c",
  "parent_span_id": "a41b",
  "name": "model_call.select",
  "kind": "internal",
  "start": "2026-12-03T10:14:02.470Z",
  "end": "2026-12-03T10:14:02.840Z",
  "status": "ok",
  "attrs": {
    "model": "model-x",
    "prompt_version": "v42",
    "input_tokens": 1840,
    "cached_tokens": 1600,
    "output_tokens": 96,
    "cost_usd": 0.0041,
    "stop_reason": "tool_use",
    "temperature": 0.2
  }
}
```

### What every span should carry

| Attribute | Why |
|---|---|
| `model` and `prompt_version` | Reproduce behavior after a change |
| `input_tokens`, `output_tokens`, `cached_tokens` | Cost attribution |
| `stop_reason` | Distinguish a tool call from an answer |
| `tool` and `arguments` | Know what was attempted |
| `status` and `error_code` | Separate failure classes |
| `tenant`, `customer_id` | Scope data and debug per account |

### Span naming

Name spans by the thing being done, with a dotted namespace:

```text
turn
  guard.input
  retrieval.search
  model_call.select
  tool.lookup_order
  model_call.answer
  guard.output
```

Naming consistency matters more than naming elegance. If half the team writes `llm_call` and half writes `model_call`, every query becomes a union.

## Record the decision, not just the result

The single most useful event for an agent is the **proposal plus decision**.

```json
{
  "event": "tool.decision",
  "attrs": {
    "tool": "issue_refund",
    "proposed_args": { "order_id": "order_1042", "amount_cents": 8499 },
    "decision": "denied",
    "reason": "amount_exceeds_limit",
    "limit_cents": 5000,
    "policy_id": "refund-policy",
    "policy_version": "2026-11-28"
  }
}
```

Without the `reason`, a denied action looks like a bug. With it, you can measure how often the limit blocks legitimate requests, which is exactly the false-positive question from the guardrails module.

Record decisions for the actions you **allow** too. A missing deny is not the only failure; an allowed action that should have been denied is the one that costs money.

## Content capture

The hard question: do you store the prompt and the response?

| Option | Pros | Cons |
|---|---|---|
| Store nothing | Cheapest, safest | Cannot debug or evaluate |
| Store hashes | Privacy-friendly | Cannot read the content |
| Store redacted text | Debuggable, safer | Redaction can miss |
| Store full text | Fully debuggable | Privacy and cost risk |

A practical default:

- store **full text** for a sampled set of turns and all failures,
- store **redacted text** for the rest,
- store **hashes and IDs** always, so you can join without reading,
- encrypt at rest, restrict access, and expire on a schedule.

Redaction is not a substitute for access control. A redacted log is still a log.

### What to redact

| Field | Treatment |
|---|---|
| Names, emails, phone numbers | Replace with stable tokens |
| Card and bank numbers | Never store; tokenize upstream |
| Addresses | Store only when the task needs them |
| Government IDs | Never store |
| Internal notes | Strip before the model sees them |

Use stable tokens (`<EMAIL_1>`) rather than deleting the field, so two turns with the same email can still be correlated.

## Do not log secrets or prompts to the wrong place

A common leak: the full system prompt ends up in an application log that is shipped to a third-party service with broad access.

Set a data classification for each field and enforce it at the logging boundary, not by convention.

```text
public      → can go anywhere
internal    → own telemetry backend only
sensitive   → encrypted, access-controlled, short retention
secret      → never logged
```

If a field is classified `secret`, the logger should refuse it, not the engineer.

## Context propagation

A trace is only as good as its context propagation. The trace ID must survive:

- the HTTP handler,
- the queue or worker boundary,
- each model call,
- each tool call,
- the async callback from the payment provider.

Async callbacks are the usual failure point. A webhook that arrives two minutes later has no ambient request context, so the trace ID must be embedded in the outbound request and echoed back.

```text
issue_refund(..., trace_id="8f2c", action_id="act_44")
  → provider receives both
  → webhook returns them
  → span links back to the original turn
```

Without that link, the refund webhook is an orphan event and the trace ends at the API call.

## Log levels are not enough

`INFO` and `ERROR` describe severity. Agent observability needs **category**.

| Category | Examples |
|---|---|
| `decision` | tool allowed, denied, approved, escalated |
| `model` | call started, completed, truncated, refused |
| `retrieval` | passages found, filtered, empty |
| `tool` | proposed, executed, failed, retried |
| `guardrail` | passed, blocked, redacted |
| `outcome` | answered, escalated, abandoned |

A blocked refund is not an error. It is a healthy outcome. Logging it as `ERROR` teaches everyone to ignore errors.

## Retention and sampling

| Data | Retention | Sampling |
|---|---|---|
| Metrics | 13 months | None (aggregates) |
| Spans | 30 days | 100% errors, 10% success |
| Full prompts | 7–30 days | 100% failures, 1–5% success |
| Audit records of writes | 1–7 years | None |
| Eval cases | Indefinite | None |

Sampling rules belong in code and must be outcome-aware:

```text
keep if status != ok
keep if action == "write"
keep if guardrail.blocked
keep if customer.segment == "enterprise"
else sample at 5%
```

Always record the sampling decision on the span, so a query can tell "no errors" from "no errors sampled."

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| String logs | Nothing is queryable | Structured events |
| Events without trace ID | Cannot join | Propagate context everywhere |
| Only logging results | Cannot see the decision | Log proposal and reason |
| Storing everything forever | Cost and privacy risk | Classify, sample, expire |
| Uniform sampling | Failures vanish | Sample by outcome |
| Treating blocks as errors | Alert fatigue | Separate severity from category |
| Renaming events freely | Dashboards break | Version the schema |
| Logging secrets | Incident | Enforce classification in the logger |

## Lab: instrument one turn

1. Pick a `support-agent` turn: "where is order #1042?"
2. Create the envelope fields: `trace_id`, `span_id`, `turn_id`, `conversation_id`, `customer_id`.
3. Emit `retrieval.completed` with passage IDs and scores.
4. Emit `model_call` as a span with tokens, cost, and stop reason.
5. Emit `tool.proposed` and `tool.executed` for `lookup_order`.
6. Emit `guard.output` with pass or redact.
7. Record the final output hash.
8. Query the turn back by `trace_id` and confirm the order is correct.
9. Add one redaction rule and verify it applies.
10. Add a sampling rule that keeps all failures.

## Checklist

- [ ] Logs are structured events with a fixed envelope.
- [ ] Every event and span carries a trace ID.
- [ ] Spans cover guards, retrieval, model calls, and tools.
- [ ] Every tool proposal records the decision and the reason.
- [ ] Allowed actions are recorded, not only denied ones.
- [ ] Content capture follows a written classification and retention policy.
- [ ] Sensitive fields are redacted with stable tokens.
- [ ] Trace context survives queues and async callbacks.
- [ ] Sampling is outcome-aware and records its own decision.
- [ ] Event and span names are versioned.

Next: [turn those records into a replayable account of a decision](/docs/mlops/llmops/observability-and-tracing/reconstructing-a-decision).
