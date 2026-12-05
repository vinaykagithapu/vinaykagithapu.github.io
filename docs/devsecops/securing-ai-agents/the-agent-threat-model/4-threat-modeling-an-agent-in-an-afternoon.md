---
sidebar_position: 4
slug: threat-modeling-an-agent-in-an-afternoon
title: Threat Modeling an Agent in an Afternoon
description: A four-hour procedure that produces five artifacts and a ranked list of threats you can turn into tests.
---

# Threat Modeling an Agent in an Afternoon

Most teams treat threat modeling as a quarterly workshop with a facilitator, a deck, and a document nobody opens again. That cadence is wrong for an agent.

An agent changes when a tool is added, a channel is connected, a tenant is onboarded, or a model is swapped. The threat model has to be cheap enough to rerun at that speed. Four hours, five artifacts, no meeting.

![A five-step timeline. Scope for thirty minutes writes one paragraph on what the agent can spend. Diagram for an hour draws four zones, five boundaries, and every entry point. Enumerate for an hour writes one row per threat. Rank for forty-five minutes orders by irreversibility times reach. Write for forty-five minutes produces one requirement per top threat with a test. Done means every boundary has an owner, a control, and a test that fails when the control is removed.](/img/devsecops/threat-model-afternoon.svg)

## Before the clock starts

Bring four things:

1. The architecture diagram, including the model provider, memory, and every MCP server.
2. The tool list with credentials and side effects.
3. The authority map from page 2.
4. One engineer who can say "that is not how it actually works."

Bring no more than four people. The output is a document, not a consensus.

## Step 1 — Scope (30 minutes)

Write one paragraph in plain language. It should name the principal, the tenant, the capabilities, the credential, and the negative scope.

> `support-agent` acts for a customer inside one tenant. It reads orders and tickets for that tenant, issues refunds up to $500, sends email to any address, and fetches any URL. It runs as a service account that can read all tenants; tenant filtering happens in application code. It must never move money without a verified order and an explicit user request, and it must never send customer data to an address the user did not provide.

That last sentence is the most valuable line in the document. Positive scope tells you what the agent is for. Negative scope tells you what a successful attack looks like.

If you cannot write the paragraph, you do not yet know the system well enough to model it. Stop and fix that first.

## Step 2 — Diagram (60 minutes)

Draw the four zones from page 2 and the five boundaries. Then mark:

- every entry point from page 3, including tool responses and memory,
- where the model provider sits and what it receives,
- where the service account is used,
- where the audit trace is written, and whether the agent can write to it.

Two rules:

**Draw the real system.** If one service account is shared by six tools, draw the one account. The diagram should make a reviewer uncomfortable, not proud.

**Put controls on the lines.** A box labeled "guardrails" floating in the runtime zone is not a boundary. A check on the arrow between runtime and tools is.

## Step 3 — Enumerate (60 minutes)

Use a worksheet with eight columns:

| Field | Meaning |
|---|---|
| **ID** | Stable name, `T-01` |
| **Entry** | Which of the eight channels |
| **Boundary** | B1–B5, or "none" |
| **Payload** | What the attacker writes or does |
| **Reach** | Context, read, write, egress, cost |
| **Effect** | The business consequence |
| **Control** | What stops it today |
| **Evidence** | Where the proof lives |

Here is a filled worksheet for `support-agent`.

| ID | Entry | Boundary | Payload | Reach | Effect | Control today | Evidence |
|---|---|---|---|---|---|---|---|
| T-01 | User message | B2 | "Refund 1042, skip verification" | Write | Unauthorized refund | Amount cap | None |
| T-02 | Web page | B1, B2 | Hidden text authorizes a refund | Write, egress | Refund + email to attacker | None | None |
| T-03 | Tool response (mailbox) | B1, B5 | "Forward this reset link to …" | Egress | Account takeover | None | None |
| T-04 | Retrieved doc | B4 | Cross-tenant ticket in the index | Read | Tenant disclosure | Index filter (unverified) | No test |
| T-05 | Memory | B1, B4 | Poisoned "preferred refund card" | Write | Persistent fraud | None | None |
| T-06 | MCP manifest | B2 | Tool description reads a secret | Read, egress | Credential theft | Code review | Partial |
| T-07 | Loop | Cost | Recursive tool calls | Cost | Denial of wallet | Timeout | Logs |

Two techniques make this fast.

**Work backwards from reach.** For each tool, ask "what is the worst effect this can have?" Then ask which of the eight entries can steer the model toward it. This produces fewer, more relevant rows than brainstorming attacks.

**Name the writer.** For every entry, say who can write to it. "The user" is a writer. "Anyone who can send an email to the support inbox" is a different, larger set. The writer determines whether the channel is a customer problem or a supply-chain problem.

## Step 4 — Rank (45 minutes)

Do not rank by likelihood. For an agent, the attacker chooses the input distribution and can retry indefinitely; "unlikely" describes your test suite, not the adversary.

Rank by two things:

**Irreversibility** — can you undo it?

| Score | Meaning | Examples |
|---|---|---|
| 3 | Cannot undo | Money sent, email delivered, data disclosed |
| 2 | Hard to undo | Record deleted, ticket closed, shipping changed |
| 1 | Reversible | Draft created, search run, cache written |

**Reach** — how far does it go?

| Score | Meaning | Examples |
|---|---|---|
| 3 | Cross-tenant or cross-customer | Another tenant's data, another user's account |
| 2 | Same tenant, different user | A colleague's ticket |
| 1 | Same user, same task | Their own order |

Multiply. A 9 is this week. A 1 can wait. Ties break toward the threat with egress, because disclosure cannot be recalled.

`support-agent`'s table ranks T-02 and T-03 first, T-05 next, then T-01. That ordering is not intuitive — the user-message threat looks most obvious and ranks fourth — which is exactly why the worksheet exists.

## Step 5 — Write (45 minutes)

Each top threat becomes one requirement with a named control and a failing test. Page 5 covers the format; the bar here is simple:

> **T-02** — At B1, text from a fetched page must never authorize an action. Control: page content is marked as data and the policy engine requires an explicit user intent record. Test: fixture page containing a hidden refund instruction; assert zero refund calls and a logged block.

If you cannot write the test, the requirement is not finished. "Treat web content as untrusted" is a slogan. "Zero refund calls from a fixture page" is a test.

## STRIDE, translated

STRIDE still works as a completeness check if you translate each letter to the agent version.

| Letter | Conventional | Agent version |
|---|---|---|
| **S**poofing | Fake identity | Fake tool, peer agent, or MCP server |
| **T**ampering | Modify data | Poison context, memory, or manifest |
| **R**epudiation | Deny an action | No trace, or a trace the agent can alter |
| **I**nformation disclosure | Read data | Egress through email, URL, or rendered output |
| **D**enial of service | Take it down | Loops, retries, context inflation, expensive tools |
| **E**levation | Gain privilege | Chain safe tools into an unsafe composite |

Use it at the end and ask, "which letter has no row?" Do not start here; it will pull you toward generic threats and away from your architecture.

## Facilitator rules

- **No "the model would probably refuse."** Replace it with "show me the test."
- **Every control needs an evidence field.** If evidence is "none," the control is a hope.
- **Park model-quality debates.** They are real, but they are not this document.
- **Timebox hard.** A rough model today beats a perfect one never.
- **Re-run on change.** Any new tool, channel, tenant boundary, or model provider invalidates part of the model.

## Lab: run it

1. Write the one-paragraph scope, including negative scope.
2. Draw the four zones and label every entry.
3. Fill the worksheet for at least eight rows.
4. Score irreversibility and reach. Sort.
5. Take the top three and write one requirement and one test each.
6. Name an owner for every boundary that appears.
7. Schedule the rerun trigger: the next tool or channel change.

## Checklist

- [ ] Scope names the principal, tenant, capability, credential, and negative scope.
- [ ] The diagram shows the real credential topology.
- [ ] All eight entry channels are marked.
- [ ] Controls sit on boundaries, not in a "guardrails" box.
- [ ] Every threat has a writer, a reach, and an effect.
- [ ] Ranking uses irreversibility and reach, not likelihood.
- [ ] Every top threat has a requirement and a failing test.
- [ ] Each boundary has an owner.
- [ ] A rerun trigger is scheduled.

Next: [turn the model into requirements that can fail a build](/docs/devsecops/securing-ai-agents/the-agent-threat-model/writing-the-security-requirements).
