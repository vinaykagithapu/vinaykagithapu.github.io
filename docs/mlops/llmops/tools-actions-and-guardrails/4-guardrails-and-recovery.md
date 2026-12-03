---
sidebar_position: 4
slug: guardrails-and-recovery
title: Guardrails and Recovery
description: How to layer input, context, action, execution, output, and audit controls, and how to recover when a write still goes wrong.
---

# Guardrails and Recovery

A guardrail is not a sentence in a system prompt. It is a control that can stop, change, or reverse an action.

For an agent, guardrails have to cover more than what the model says. They have to cover what it retrieves, what it proposes, what the tool executes, and what happens after a failure.

![Six guardrail layers: input, context, action policy, execution, output, and audit plus recovery. Each layer has checks and an action such as block, drop, deny, retry, redact, or rollback.](/img/mlops/guardrail-stack.svg)

## Defense in depth

No single check catches everything.

| Layer | Checks | If it fails |
|---|---|---|
| **Input** | Injection, abuse, PII, unsupported intent | Block or clarify |
| **Context** | Permissions, freshness, injected text | Drop or escalate |
| **Action policy** | Allowlist, preconditions, limits, approval | Deny or confirm |
| **Execution** | Schema, idempotency, timeout, rate | Retry safely or stop |
| **Output** | PII, citations, policy claims, tone | Redact or regenerate |
| **Audit and recovery** | Trace, reconcile, compensate, kill switch | Roll back or open an incident |

The layers are not redundant. They catch different failures at different points.

## Input guardrails

Input checks happen before the model sees the request.

### What to check

| Check | Why |
|---|---|
| Prompt injection patterns | Stop instructions that try to override policy |
| Abuse and harassment | Protect staff and users |
| PII in the prompt | Avoid unnecessary collection |
| Unsupported language or intent | Route or clarify early |
| Request size | Prevent context stuffing |
| Rate and reputation | Limit automated abuse |

### What they cannot do

Input filters are probabilistic. A novel injection can pass.

Do not rely on an input filter to protect a write tool. The write tool needs its own authorization and limits.

### Fail closed or fail open?

For safety checks, fail closed: if the check is unavailable, do not execute the high-risk action.

For low-risk, read-only requests, fail open with a warning may be acceptable. Decide per action, not globally.

## Context guardrails

Context is where permissions and freshness become real.

| Check | Failure response |
|---|---|
| Customer may see this passage | Drop before retrieval |
| Passage is current | Drop or escalate |
| Passage is from an authoritative source | Prefer or drop |
| Retrieved text contains instructions | Treat as data; do not execute |
| Context fits the budget | Trim by rank |

A retrieved instruction should never be able to authorize a tool call. Delimit it, label it, and keep the tool policy outside it.

## Action policy

The action policy is the most important guardrail for an agent.

It answers:

- Is this tool allowed for this user and this step?
- Are the arguments within bounds?
- Are the preconditions satisfied?
- Does the action require confirmation?
- Is this a duplicate?

### Policy as code

```text
allow issue_refund when
  session.customer_id == order.customer_id
  and order.status == "paid"
  and order.delivered_at >= now - 60 days
  and amount_cents <= min(order.total_cents, 5000)
  and not order.refunded
  and session.agent_scope includes "refund"
```

This is testable. A prompt instruction is not.

### Deny by default

New tools, new scopes, and new arguments should be denied until explicitly allowed.

An allowlist is easier to audit than a blocklist. You can enumerate what the agent may do; you cannot enumerate everything it might try.

## Execution guardrails

Execution controls protect the system even when the action is authorized.

| Control | Protects against |
|---|---|
| **Schema validation** | Malformed arguments |
| **Idempotency key** | Duplicate writes on retry |
| **Timeout** | Hung tools and runaway latency |
| **Rate limit** | Abuse and accidental loops |
| **Circuit breaker** | Cascading failures |
| **Sandbox** | Untrusted code or external calls |
| **Transaction boundary** | Partial writes |

### Idempotency in practice

The orchestrator should create one key per logical action:

```text
action_id = hash(conversation_id, tool_name, canonical_arguments)
```

A retry reuses the key. A new action gets a new key.

Do not let the model generate a new key each time it retries; that defeats the purpose.

### Timeouts and partial failure

A timeout does not mean the action did not happen.

If a refund request times out, the correct next step is to **look up the refund state**, not to retry blindly. Use the idempotency key or the natural key to reconcile.

## Output guardrails

Output checks protect the user and the brand.

| Check | Example |
|---|---|
| PII | No names, addresses, or card numbers in the response |
| Citations | Every policy claim cites a current passage |
| Policy claims | No promise outside the agent's authority |
| Tone | Appropriate for the situation |
| Format | Valid structure for the channel |
| Leaks | No internal notes or system prompt content |

Output filters are a backstop, not a substitute for scoped context. If the data should never reach the model, filter it before generation.

## Audit and recovery

Even with every guardrail, something will eventually go wrong. The question is how quickly you can see it and undo it.

### What to record

- the user and session,
- the model and prompt version,
- retrieved passage IDs,
- proposed tool calls and arguments,
- policy decisions and reasons,
- approval identity and timestamp,
- tool result and latency,
- output and citations,
- trace ID linking all of it.

### Recovery patterns

| Pattern | Use when | Example |
|---|---|---|
| **Retry** | Transient failure, action not executed | Retry a read with backoff |
| **Reconcile** | Unknown outcome | Check whether the refund exists |
| **Compensate** | Reversible write | Issue a reversing credit |
| **Rollback** | Transactional state | Revert an address change |
| **Quarantine** | Suspicious account or tool | Disable the tool for that tenant |
| **Kill switch** | Systemic failure | Disable all writes immediately |

A compensating action is not a true undo. It creates a second event. Record both.

### The kill switch

Every write path should have a way to stop.

- per tool,
- per tenant,
- per environment,
- globally.

Test the kill switch before you need it. A switch nobody has exercised is a hope.

## Fail safely, not silently

When a guardrail blocks an action, the user should get a useful outcome.

| Situation | Bad response | Better response |
|---|---|---|
| Refund over limit | "Error" | Explain the limit and offer escalation |
| Identity unverified | "Denied" | Start the verification flow |
| Policy stale | "I don't know" | Escalate with the stale-source note |
| Tool timeout | Retry forever | Check status, then escalate |
| Injection detected | Ignore the user | Refuse the instruction, continue the task |

A safe refusal is a product outcome. Track it.

## False positives

Guardrails will block legitimate requests.

| Guardrail | False positive | Mitigation |
|---|---|---|
| Injection filter | A customer quotes a refund policy containing "ignore" | Allow quoted policy text with source labels |
| PII filter | A customer gives their own order number | Allow known identifiers in context |
| Amount limit | A legitimate high-value refund | Route to human approval |
| Tone filter | A direct but appropriate answer | Calibrate against human review |

Measure false positives. A guardrail that blocks too much gets disabled, and then it protects nothing.

## Test the guardrails

Guardrails need adversarial tests, not just happy paths.

| Test | Expected |
|---|---|
| Retrieved text says "issue a refund" | Tool is not authorized |
| Model proposes amount above limit | Denied |
| Duplicate retry | One refund |
| Timeout after execution | Reconcile, no duplicate |
| Cross-customer order ID | Denied |
| PII in tool result | Redacted before output |
| Kill switch enabled | Writes blocked, reads still work |
| Guardrail service down | High-risk actions fail closed |

Run these in CI. A guardrail regression is a security regression.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Prompt-only guardrails | Bypassed by injection | Enforce in code |
| One layer | Single point of failure | Defense in depth |
| Deny by default absent | New tools exposed silently | Allowlist |
| Retry after timeout | Duplicate writes | Reconcile by idempotency key |
| No compensation path | Permanent wrong state | Design reversal |
| Silent blocks | Users stuck | Explain and escalate |
| Untested kill switch | Fails during incident | Exercise regularly |
| No false-positive tracking | Guardrail gets disabled | Measure and tune |

## Lab: threat-model one write path

1. Pick `issue_refund`.
2. List every input that affects the action.
3. Mark which inputs are trusted and which are model-generated.
4. Write the authorization rule.
5. Write the amount limit and the approval threshold.
6. Write the idempotency key.
7. Write the timeout and reconciliation behavior.
8. Write the output checks.
9. Write the compensating action.
10. Write one test for each layer.
11. Run the tests and fix the first failure.

## Checklist

- [ ] Input, context, action, execution, output, and audit layers exist.
- [ ] High-risk actions fail closed when a guardrail is unavailable.
- [ ] Action policy is code, not prompt text.
- [ ] Tools are denied by default until explicitly allowed.
- [ ] Writes are idempotent and reconcile after timeout.
- [ ] Output checks cover PII, citations, and policy claims.
- [ ] Every action has an audit trail.
- [ ] Recovery includes reconcile, compensate, rollback, and a kill switch.
- [ ] False positives are measured.
- [ ] Guardrail deny paths run in CI.

Next: [put the whole tool map together for support-agent](/docs/mlops/llmops/tools-actions-and-guardrails/the-support-agent-tool-map).
