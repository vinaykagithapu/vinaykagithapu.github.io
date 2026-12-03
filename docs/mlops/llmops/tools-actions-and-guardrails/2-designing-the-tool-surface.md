---
sidebar_position: 2
slug: designing-the-tool-surface
title: Designing the Tool Surface
description: How to write tool names, descriptions, schemas, preconditions, error codes, and result shapes that make correct calls likely and unsafe calls hard.
---

# Designing the Tool Surface

A tool description is a prompt. It is the only thing the model sees when deciding whether to call the tool, and it is often the only thing an engineer reads when debugging a bad call.

That makes the tool surface a product interface with two audiences: the model that chooses it and the humans who operate it.

![A tool contract for issue_refund: description, input schema, preconditions, authorization, side effects, idempotency, error codes, and result schema. The model sees the name, description, and schemas; the orchestrator enforces the rest in code.](/img/mlops/tool-contract.svg)

## One tool, one job

The most common tool-design mistake is a tool that does too much.

### Hard to use

```text
manage_order(order_id, action, data)
```

What does `action` accept? What shape is `data`? Can it refund, cancel, and change an address? The model has to guess, and the orchestrator has to branch on strings.

### Easier to use

```text
lookup_order(order_id)
issue_refund(order_id, amount_cents, reason)
update_shipping_address(order_id, address_id)
cancel_order(order_id, reason)
```

Each tool has one purpose, one schema, and one set of preconditions. The model chooses between clear options. The orchestrator validates a narrow action.

Narrow tools also make permissions simpler. You can allow `lookup_order` without allowing `issue_refund`.

## The contract

A production tool should document more than its function signature.

| Field | Question | Example |
|---|---|---|
| **Name** | What is the one action? | `issue_refund` |
| **Description** | When should it be used, and when not? | "Refund a paid order within policy. Do not use for store credit." |
| **Input schema** | What arguments are required? | `order_id`, `amount_cents`, `reason` |
| **Preconditions** | What must be true before execution? | Order paid, within 60 days, amount ≤ total |
| **Authorization** | Who may call it? | Customer owns order; agent has refund scope |
| **Side effects** | What changes in the world? | Money moves; refund event emitted |
| **Idempotency** | What prevents duplicates? | One refund per order; request key |
| **Errors** | How can the model recover? | `not_eligible`, `over_limit`, `already_refunded` |
| **Result schema** | What comes back? | `refund_id`, `status`, `amount_cents` |
| **Audit** | What is recorded? | Actor, proposal, decision, result, trace ID |

The model does not need to see every field. It needs the name, description, input schema, and result schema. The orchestrator enforces the rest.

## Write descriptions for selection

The description should answer three questions:

1. **What does this tool do?**
2. **When should the model use it?**
3. **When should it not?**

### Weak

```text
Refund an order.
```

### Better

```text
Refund a paid order when the customer is eligible under the current refund
policy. Use only after verifying the order and checking the amount against
the order total. Do not use for store credit or for orders older than the
policy window. Returns a refund ID and status.
```

This is not cosmetic. A description that names the preconditions reduces invalid calls before validation even runs.

### Avoid overlapping descriptions

If two tools sound similar, the model will choose unpredictably.

| Tool A | Tool B | Problem |
|---|---|---|
| `refund_order` | `issue_refund` | Same meaning, different names |
| `get_order` | `lookup_order` | Ambiguous choice |
| `search` | `search_policy` | One is broad, one is scoped |

Use one name per action and make the scope explicit.

## Input schemas

Use a strict schema with required fields, types, bounds, and enums.

```json
{
  "name": "issue_refund",
  "description": "Refund a paid order within policy and limit.",
  "input_schema": {
    "type": "object",
    "additionalProperties": false,
    "required": ["order_id", "amount_cents", "reason"],
    "properties": {
      "order_id": { "type": "string", "pattern": "^order_[a-z0-9]+$" },
      "amount_cents": { "type": "integer", "minimum": 1, "maximum": 50000 },
      "reason": {
        "type": "string",
        "enum": ["damaged", "not_received", "wrong_item", "duplicate_charge"]
      }
    }
  }
}
```

Schema validation is necessary, not sufficient. A value can be valid JSON and still be wrong: `amount_cents: 50000` may pass the schema but exceed the order total.

### Validate business rules outside the schema

| Rule | Where it belongs |
|---|---|
| Field types and required values | Schema |
| Amount ≤ order total | Orchestrator |
| Order is paid and within policy | Orchestrator or tool |
| Customer owns the order | Authorization layer |
| No prior refund for this order | Idempotency layer |

The schema stops malformed calls. The business rules stop invalid ones.

## Preconditions and sequence

Some tools are only valid after another step.

For `issue_refund`:

```text
1. lookup_order
2. search_policy
3. check eligibility
4. issue_refund
```

The orchestrator can enforce this with a small state machine:

```text
REFUND_REQUESTED → ORDER_VERIFIED → POLICY_CHECKED → ELIGIBLE → REFUNDED
```

If the model calls `issue_refund` before `POLICY_CHECKED`, the orchestrator rejects it with a typed error. The model can then recover by retrieving the policy.

Do not rely on the model to remember the sequence. Prompts drift; state machines do not.

## Errors the model can act on

An error should tell the model what to do next, without leaking internals.

| Error | Meaning | Suggested recovery |
|---|---|---|
| `not_eligible` | Policy does not allow the refund | Explain the policy; offer escalation |
| `over_limit` | Amount exceeds the allowed limit | Ask for a lower amount or escalate |
| `already_refunded` | A refund already exists | Report the existing refund |
| `order_not_found` | No order for this customer | Ask for the order ID |
| `identity_unverified` | Customer identity is not confirmed | Request verification |
| `temporarily_unavailable` | Upstream failure | Retry once, then escalate |

### Do not return stack traces

A stack trace is noise to the model and a leak to the user.

```text
psycopg2.errors.UniqueViolation: duplicate key value violates unique constraint...
```

Return a stable error code and a short, safe message. Put the details in the trace.

### Separate retryable from terminal errors

| Class | Example | Model action |
|---|---|---|
| Retryable | Timeout, rate limit | Retry with backoff, once |
| Correctable | Bad argument, missing field | Fix the input |
| Terminal | Not eligible, forbidden | Explain or escalate |
| Unknown | Unexpected failure | Stop and escalate |

Without this distinction, the model retries a terminal error until the loop limit.

## Result shapes

The result is context too. It should contain the facts needed for the next step, not the entire database row.

### Too much

```json
{
  "order": {
    "id": "order_1042",
    "customer": { "name": "...", "email": "...", "address": "..." },
    "items": ["..."],
    "payment": { "card_last4": "...", "billing_zip": "..." },
    "status": "delivered",
    "delivered_at": "2026-11-02"
  }
}
```

### Enough

```json
{
  "order_id": "order_1042",
  "status": "delivered",
  "delivered_at": "2026-11-02",
  "total_cents": 8499,
  "refundable": true,
  "refund_window_days": 60
}
```

The second shape answers the task, costs fewer tokens, and reduces leak surface.

### Include provenance

When a result influences a claim, include the source and time:

```json
{
  "policy_id": "refund-policy",
  "section": "3. Damaged items",
  "updated_at": "2026-11-28",
  "passage_id": "policy-refund-3"
}
```

Provenance lets the model cite the result and lets you audit the answer later.

## Idempotency and retries

Agents retry. Networks fail. Users double-click.

A write tool must be safe to call more than once with the same intent.

| Pattern | How it works |
|---|---|
| **Idempotency key** | Client sends a unique key; the server returns the original result on repeat |
| **Natural key** | One refund per order, enforced by a unique constraint |
| **Deduplication window** | Ignore identical requests within a short period |
| **State check** | Reject a write if the target state is already reached |

For `issue_refund`, use both a natural key and an idempotency key. The natural key protects the business rule; the idempotency key protects the request.

Do not let the model generate a fresh idempotency key on every retry. The orchestrator should attach one per logical action.

## Tool count and exposure

More tools are not more capability. Past a point, they are more confusion.

| Symptom | Likely cause |
|---|---|
| The model calls a similar but wrong tool | Overlapping descriptions |
| The model ignores an available tool | Too many tools, weak description |
| The model chains unnecessary tools | No clear stopping condition |
| Latency and cost rise | Every tool definition is in the prompt |

Practical controls:

- expose only the tools relevant to the current step,
- group tools by domain and load them on demand,
- keep the total small enough to compare,
- remove tools nobody uses,
- make the default action obvious.

Dynamic exposure is powerful, but it adds a routing decision. Test the router as part of the agent.

## Test the surface, not just the prompt

Tool design needs its own tests.

| Test | Example |
|---|---|
| Selection | Given "where is my order?", choose `lookup_order` |
| Argument validity | Amount is an integer within bounds |
| Preconditions | Refund is rejected before policy check |
| Authorization | Customer cannot read another customer's order |
| Idempotency | Two identical refund requests produce one refund |
| Error recovery | `over_limit` leads to an explanation or escalation |
| Result size | Tool output stays under the context budget |

These are deterministic tests. They do not need a judge.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| One mega-tool | Ambiguous calls, complex validation | Split by action |
| Vague description | Wrong tool selection | State when to use and when not |
| Schema only | Valid but unsafe arguments | Add business-rule validation |
| Raw database row | Token cost and data leak | Return task-specific fields |
| Stack traces as errors | Confusion and leakage | Typed error codes |
| Model-generated idempotency keys | Duplicate writes on retry | Orchestrator owns the key |
| Too many tools | Selection degrades | Expose only what the step needs |
| No tool tests | Regressions ship silently | Test selection, args, and traces |

## Lab: write one tool contract

1. Pick a write tool from your system, or use `issue_refund`.
2. Write a one-sentence description that includes when not to use it.
3. Define a strict input schema with bounds and enums.
4. List three business rules the schema cannot enforce.
5. Write the preconditions and the required prior steps.
6. Define four typed errors and the recovery for each.
7. Define a minimal result shape with provenance.
8. Add an idempotency strategy.
9. Write five deterministic tests for the tool.
10. Remove one field from the result that the model does not need.

## Checklist

- [ ] Each tool does one job.
- [ ] The description says when to use it and when not to.
- [ ] Inputs use a strict schema with bounds and enums.
- [ ] Business rules are enforced outside the schema.
- [ ] Preconditions and required sequences are explicit.
- [ ] Errors are typed and actionable.
- [ ] Results contain only the facts needed for the next step.
- [ ] Results carry provenance where claims depend on them.
- [ ] Writes are idempotent.
- [ ] The tool surface has deterministic tests.

Next: [put permissions, confirmation, and handoff around the tool surface](/docs/mlops/llmops/tools-actions-and-guardrails/permissions-confirmation-and-handoff).
