---
sidebar_position: 2
slug: assets-principals-and-trust-boundaries
title: Assets, Principals, and Trust Boundaries
description: Name what the agent can spend, who it acts for, and where trust changes hands — the three lists every agent threat model starts from.
---

# Assets, Principals, and Trust Boundaries

You cannot threat-model what you have not named.

Page 1 established that an agent acts. This page answers the three questions that make that action reviewable: **what can it spend, who is it acting for, and where does trust change hands?**

Get these wrong and every later control is aimed at the wrong target. A team that lists "the database" as the asset will build row-level security but miss the refund API. A team that lists "the user" as the only principal will never notice the service account that can read every tenant.

![Four zones around support-agent — untrusted input, agent runtime, tools, and systems — with three boundaries between them and two that cut across all of them. Five questions follow: is this text data or an order, who approved this action, does this tool need this row, whose rows are in this context, and where may this output go.](/img/devsecops/trust-boundaries.svg)

## What you are protecting

Start with the assets, not the attacks. For `support-agent`, the list is short and concrete.

| Asset | Where it lives | Why it matters | Worst case |
|---|---|---|---|
| **Money** | `issue_refund` | A refund is a real transfer | Attacker-directed refunds at scale |
| **Customer PII** | orders, mailbox, CRM | Address, phone, purchase history | Cross-customer disclosure |
| **Tenant isolation** | every query | One customer's data in another's answer | Contract breach, disclosure |
| **Account access** | mailbox, OTPs | Password resets flow through email | Full account takeover |
| **Credentials** | runtime secrets | Tool tokens, DB passwords, API keys | Lateral movement beyond the agent |
| **Audit trail** | traces, logs | The only record of what happened | An incident you cannot reconstruct |
| **Availability** | model and tool budget | Loops and retries cost money | Denial of service by spend |
| **Outbound channel** | `send_email` | Mail leaves as your domain | Phishing from your brand |

Two observations that change how you prioritize.

**The expensive incidents are integrity failures, not confidentiality ones.** A leak is bad. A refund, a deletion, or an email sent to the wrong person is bad *and* irreversible. Most security tooling was built for confidentiality, so it will not catch an agent that quietly does the wrong thing with valid permissions.

**The audit trail is an asset in its own right.** If an attacker can suppress or alter traces, you lose the ability to prove what happened, notify the right people, and fix the control that failed.

## Who the principals are

A principal is anything that can cause an action or be held responsible for one. Agents add principals that traditional reviews do not have a row for.

| Principal | Authenticates as | Can do | Trusts |
|---|---|---|---|
| **End user** | session | Ask, read own orders | The agent represents them |
| **Support human** | SSO | Act on any customer in their queue | The agent's summaries |
| **Agent runtime** | service account or on-behalf-of token | Call every enabled tool | Its own policy engine |
| **Model provider** | API key | See the assembled context | Your data handling terms |
| **Tool / MCP server** | its own credential | Read and write downstream systems | Whatever you granted it |
| **Tenant admin** | SSO | Configure the agent for their tenant | Your isolation guarantees |
| **Attacker** | any of the above, or none | Influence input, tools, or peers | Nothing — assume capability |

The important row is the third. **The agent is a principal that borrows authority.** It has two possible sources:

- **Delegated authority** — it acts *as the user*, and every call carries the user's identity and scope. The downstream system enforces the same limits it would for that user.
- **Service authority** — it acts *as itself*, with an account that is usually broader than any single user's. Convenient, and the source of most privilege bugs.

When the two are mixed without care, you get the **confused deputy**: the agent has permission to do something the user did not ask for, and the tool cannot tell the difference between "the user requested this" and "the agent decided this."

## The authority map

Write down, per action, what the user could do and what the agent can do. The gap is your work queue.

| Action | User could | `support-agent` can | Gap |
|---|---|---|---|
| Read own order | Yes | Yes | None |
| Read any order | No | Yes, if the tool is unscoped | **Tenant / data** |
| Issue refund | Request one | Issue up to $500 | **Authorization** |
| Send email | To self | To any address | **Egress** |
| Fetch a URL | No | Any URL | **Egress** |
| Read mailbox | Own inbox | Shared support inbox | **Data** |
| Change address | Through verification | Directly | **Authorization** |

Every "yes" in the agent column that is not a "yes" in the user column is a boundary that needs a control. Some gaps are intentional — that is what delegation means. The point is that each one is *chosen and written down*, not inherited by accident.

## The five boundaries

The figure draws four zones and five lines. Three sit between zones; two cut across them.

### B1 — Content

*Between input and runtime.* The question: is this text data, or an order?

Everything in the input column is untrusted, including the user's own message. A web page, a PDF, a forwarded email, and a tool response all arrive as language, and language can carry instructions. This is the boundary where injection enters.

### B2 — Authorization

*Between runtime and tools.* The question: who approved this action, and for what?

The model proposes; the policy engine decides. If the only check is "the tool accepted the call," there is no boundary here at all — the model *is* the authorization layer.

### B3 — Data

*Between tools and systems.* The question: does this tool need this row to finish the job?

Most tools are built to be useful, so they return everything. A `read_order` that returns the full customer record hands the model data the task never needed. The boundary is enforced by scoping the query, not by asking the model to ignore fields.

### B4 — Tenant

*Across rows inside a system.* The question: whose data is in this context window?

This one is easy to miss because it does not sit between two boxes — it sits between two rows of the same table. A shared vector index, a shared cache, or a shared conversation store can put tenant B's document into tenant A's prompt with no boundary crossing visible in the request.

### B5 — Egress

*From runtime or tools to the outside.* The question: where is this output allowed to go?

The agent's output is not always text on a screen. It can be an email, a webhook, a URL fetched by a renderer, or a markdown image whose load leaks the prompt. Egress is the boundary that decides whether a mistake becomes a disclosure.

## Classify data before it enters context

The context window is a place data goes to be copied, logged, cached, and sometimes shown to a third-party model. Treat it like a data store with a retention policy.

| Class | Examples | In the prompt? | Handling |
|---|---|---|---|
| **Public** | Help articles, policies | Yes | Normal |
| **Internal** | Runbooks, tool schemas | Yes, if needed | No secrets |
| **Confidential** | Orders, tickets, PII | Only the minimum | Scope the query, redact |
| **Restricted** | Tokens, passwords, OTPs | **Never** | Reference by handle |

The rule that prevents most incidents: **secrets are referenced, never pasted.** If a tool needs a token, the tool holds it; the model gets an opaque handle, not the value.

## Worked example: one row per boundary

| Boundary | Asset | Principal | Control candidate |
|---|---|---|---|
| B1 | Context integrity | End user, web page | Mark untrusted spans; never follow instructions from data |
| B2 | Money | Agent runtime | Policy check on amount, order ownership, and user intent |
| B3 | PII | `read_order` | Return only fields the task needs |
| B4 | Tenant isolation | Retrieval service | Tenant filter enforced in the query, not the prompt |
| B5 | Outbound channel | `send_email` | Allowlist recipients; strip URLs from rendered output |

That table is the seed of the requirements you will write in page 5.

## Lab: draw your own

1. List every tool the agent can call and the credential each one uses.
2. For each tool, name the asset it touches and whether the effect is reversible.
3. List every principal, including the model provider and each MCP server.
4. Build the authority map. Mark every gap.
5. Draw B1–B5 on your architecture. If a line has no control, say so out loud.
6. Rank the gaps by *irreversibility × reach*, not by likelihood.
7. Pick the top gap and write one sentence: "At B2, `issue_refund` must refuse unless …"

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Listing systems instead of capabilities | Controls miss the dangerous action | Name the tool and the effect |
| Treating the agent as the user | Delegation bugs | Separate delegated and service authority |
| Ignoring the model provider | Unknown data residency and retention | Add it as a principal |
| Assuming isolation is a prompt instruction | Cross-tenant leaks | Enforce tenant in the query |
| Classifying data after retrieval | PII already in context | Classify at the source |
| No owner per boundary | Nobody fixes the gap | Assign one owner per line |

## Checklist

- [ ] Every asset is named with its worst case.
- [ ] Every tool is mapped to the asset it can spend.
- [ ] The agent's authority source is explicit for each call.
- [ ] The authority map shows every gap between user and agent.
- [ ] All five boundaries are drawn on the architecture.
- [ ] Each boundary has an owner and a named control.
- [ ] Tenant isolation is enforced below the prompt.
- [ ] Secrets enter context only as handles.
- [ ] The audit trail is treated as a protected asset.

Next: [map every way in, and everything an entry can reach](/docs/devsecops/securing-ai-agents/the-agent-threat-model/the-attack-surface-map).
