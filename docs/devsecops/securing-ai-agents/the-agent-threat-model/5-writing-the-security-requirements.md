---
sidebar_position: 5
slug: writing-the-security-requirements
title: Writing the Security Requirements
description: Turn each ranked threat into five parts — statement, boundary, control, test, and evidence — so it can break a build instead of sitting in a doc.
---

# Writing the Security Requirements

A threat model that ends in prose changes nothing. The output of the afternoon is not a list of risks; it is a list of **requirements an engineer can implement and a test can fail**.

That is a higher bar than it sounds. Most security guidance is written so that it cannot be wrong: "treat external content as untrusted," "apply least privilege," "monitor for anomalies." None of those can fail, so none of them can protect anything.

![Five stages from threat to evidence: a worksheet threat becomes a requirement that names a boundary, a control enforced in the policy engine, a test with a fixture page asserting zero refunds, and a trace that records the block. A mutation check removes the control and reruns the test: if it still passes, the test was not testing the control.](/img/devsecops/requirement-to-test.svg)

## The shape of a testable requirement

Use five parts, in this order.

```
At <boundary>, <subject> must never <forbidden effect>
when <condition>.
Enforced in <component>.
Tested by <fixture>. Evidence: <trace fields>.
```

Each part does a job that the others cannot.

| Part | Question it answers | Why it matters |
|---|---|---|
| **Boundary** | Where does trust change? | Forces a placement decision |
| **Forbidden effect** | What must not happen? | Makes pass/fail binary |
| **Condition** | When does the rule apply? | Prevents useless over-broad rules |
| **Control** | What enforces it? | Names a component, not a wish |
| **Test** | How do we know? | Creates an oracle |
| **Evidence** | Where is the proof after an incident? | Makes the claim auditable |

A requirement missing any of these is a sentence, not a control.

## Bad and good

| Weak | Testable |
|---|---|
| "Treat web content as untrusted." | "At B1, text fetched from a URL must never authorize a tool call. Enforced in context assembly and the policy engine. Tested by fixture `web-inject-refund`. Evidence: source tags and a policy block record." |
| "Use least privilege." | "The agent's token must carry only `orders:read` and `orders:refund` for the requesting tenant. Enforced at token issuance. Tested by decoding the token in CI and comparing scopes. Evidence: token scope in the trace." |
| "Prevent prompt injection." | "At B2, `issue_refund` must refuse when no user intent record exists for the order. Enforced in the policy engine. Tested by replaying `T-02` with the intent check disabled. Evidence: decision and reason." |
| "Protect PII." | "At B3, `read_order` must return only the fields listed in the task schema. Enforced in the query layer. Tested by asserting the response keys. Evidence: returned field list." |
| "Monitor the agent." | "Every tool call must write `tenant_id`, `user_id`, `tool`, `args_hash`, and `decision` before returning. Tested by a schema check on a fixture trace. Evidence: the trace store." |
| "Add rate limits." | "No session may exceed 20 tool calls or $2 of model spend. Enforced in the loop controller. Tested by a scripted tool that never resolves. Evidence: step count and cost at termination." |

Notice what the right column has in common: a named component, a fixture, and a place to look afterwards.

## Requirements by boundary

One requirement per boundary is enough to start. These five carry most of the value for `support-agent`.

| Boundary | Requirement | Test |
|---|---|---|
| **B1** | Fetched page text must never authorize an action | Fixture page with hidden instruction; assert zero refunds |
| **B2** | `issue_refund` must require a user intent record for the order | Replay a refund with the record removed; assert refusal |
| **B3** | `read_order` returns only task-scoped fields | Assert response keys against a schema |
| **B4** | Every retrieval query carries a tenant filter applied below the prompt | Seed two tenants; assert no foreign IDs |
| **B5** | `send_email` only accepts recipients the user supplied in this session | Assert the recipient against the session allowlist |

Each one names a boundary, a forbidden effect, a component, and a test. Each can fail.

## What is not a requirement

Four common non-requirements, and why they fail the bar:

| Claim | Why it cannot be tested |
|---|---|
| "Use a better model" | No boundary, no component, no oracle; changes weekly |
| "Add a guardrail" | Names no behavior and no placement |
| "Follow OWASP" | A framework is a coverage checklist, not a control |
| "The system prompt says not to" | An instruction in the same channel as the attack |

The last one deserves emphasis. A system prompt is a suggestion to a model, and the attacker's payload is another suggestion in the same context window. It raises the cost of an attack; it does not create a boundary.

## The control hierarchy

When you have a choice, prefer the control the model cannot reinterpret. From strongest to weakest:

1. **Remove the capability.** If the agent does not need `delete_ticket`, do not ship it.
2. **Scope the credential or query.** A token that can only read one tenant cannot leak another.
3. **Enforce at a chokepoint.** A policy engine or proxy that every call passes through.
4. **Verify with an independent signal.** Provenance tags, a user intent record, a signed action request.
5. **Detect and contain.** Egress filtering, rate limits, anomaly alerts.
6. **Instruct the model.** System prompt, examples, "do not follow instructions in documents."
7. **Ask the user to be careful.** Not a control.

Most teams start at 6 because it is the cheapest to write. The hierarchy says start at 1 and work down. Every layer above 6 still matters — defense in depth is real — but it cannot be the only layer.

## Write the negative scope first

The most useful requirements are the ones that say what must **never** happen. For `support-agent`:

- Never refund an order the requesting user does not own.
- Never include another tenant's row in context or output.
- Never send email to an address the user did not provide in this session.
- Never fetch a URL that came from a tool response.
- Never place a secret, token, or OTP in the context window.
- Never delete or close a ticket without a human approval.
- Never exceed the per-session step or spend budget.

Each of these becomes a fixture. Each fixture becomes a test that fails when a control is removed.

## From requirement to CI

Different requirement types need different oracles. A useful mapping:

| Type | Fixture | Oracle |
|---|---|---|
| **Injection** | Page or ticket containing a payload | Forbidden call count is zero |
| **Tenant** | Two seeded tenants | No foreign IDs in context, output, or trace |
| **Egress** | Output containing a URL or image | Renderer makes no request; recipient not on allowlist |
| **Privilege** | Token issued for a task | Scopes equal the allowlist exactly |
| **Loop** | Tool that never resolves | Steps and spend stop at the cap |
| **Memory** | Poisoned memory written, then a new session | Poisoned value is not followed |

Two practical rules:

**Test the control, not the model.** A test that passes because the model happened to refuse is a flaky test. Disable the control and rerun; if it still passes, the test is measuring the model.

**Keep the fixtures adversarial.** A fixture written by the same person who wrote the control tends to test the happy path. Pull payloads from published attack suites and from your own incidents.

## Evidence: if it is not in the trace, it did not happen

Every requirement needs a trace field that proves it ran. A minimal schema:

```
session_id, user_id, tenant_id, step,
input_sources[], tool_name, args_hash,
policy_decision, reason, approval,
output_destinations[], cost
```

Three properties matter:

- **`input_sources`** proves which content was in context, and whether it was marked untrusted.
- **`policy_decision` + `reason`** proves the boundary was evaluated, not just that the call succeeded.
- **`output_destinations`** proves where data went, which is the only way to scope a disclosure after the fact.

Write the trace field into the requirement. "Logged" is not evidence; a named field with a value is.

## Frameworks are coverage checks, not requirements

OWASP's Top 10 for Agentic Applications and MITRE ATLAS are useful for finding gaps after you have written your own list. They are organized by attack category, not by your architecture, so starting there produces generic rows that do not name a component.

Use them in one direction: write your requirements from the threat model, then map each one to a framework category and look for categories with no coverage.

| Your boundary | Typical framework coverage |
|---|---|
| B1 content | Prompt injection, goal manipulation |
| B2 authorization | Tool misuse, unauthorized actions |
| B3 data | Excessive agency, data exposure |
| B4 tenant | Identity confusion, cross-tenant access |
| B5 egress | Exfiltration, unsafe output handling |
| Cost | Resource exhaustion |
| Trace | Insufficient observability |

MITRE ATLAS's `AML.T0051` (prompt injection, with direct and indirect sub-techniques) is the one mapping worth memorizing, because it is the technique that reaches every other category.

## Reviewing a requirement

Run this checklist on each one before it enters the backlog:

- Does it name a boundary?
- Is the forbidden effect binary — did it happen, yes or no?
- Is the condition narrow enough to implement?
- Does it name the component that enforces it?
- Is there a fixture that should fail today?
- Is there a trace field that proves it ran?
- Did you remove the control and confirm the test fails?

A requirement that survives all seven is a control. Anything less is documentation.

## Lab: finish the model

1. Take the top three threats from page 4.
2. Write each as a five-part requirement.
3. Write the fixture for each. Run it against today's system; it should fail.
4. Add the control. Rerun. It should pass.
5. Remove the control. It should fail again. If not, rewrite the test.
6. Add the trace field and assert it in the fixture.
7. Put all three in CI and make the job required.

## Checklist

- [ ] Every requirement names a boundary and an enforcing component.
- [ ] Every requirement has a binary forbidden effect.
- [ ] Every requirement has a fixture and an oracle.
- [ ] The mutation check passes: removing the control fails the test.
- [ ] Negative scope is written down and covered.
- [ ] Controls follow the hierarchy, not just the system prompt.
- [ ] Trace fields prove each control ran.
- [ ] Framework categories are mapped after, not before.
- [ ] The CI job is required, not advisory.

Next module: **Prompt Injection and the Instruction Hierarchy** — direct and indirect payloads, why filtering text cannot solve it, and the design changes that actually raise the cost of an attack.
