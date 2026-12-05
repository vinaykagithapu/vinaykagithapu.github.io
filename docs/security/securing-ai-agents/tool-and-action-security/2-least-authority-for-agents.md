---
sidebar_position: 2
slug: least-authority-for-agents
title: Least Authority for Agents
description: Most agents run as a service account with a chat interface. Downscoping the credential does more for injection safety than any classifier.
---

# Least Authority for Agents

Ask how your agent authenticates to its tools. In most systems the answer is one service account with broad scopes, shared across every user and every workflow, rotated quarterly, held in an environment variable.

That is a superuser with a chat interface. Any injection that reaches a tool call runs with the superuser's authority, and the model's judgment becomes the only thing standing between a page and the whole tenant list.

![Two grids of tenants by tools. A shared service account reaches all thirty combinations. A per-user on-behalf-of token, downscoped to the workflow, reaches three: one tenant and the tools that workflow needs. The prompt does not change; the reach does.](/img/devsecops/least-authority.svg)

## The confused deputy is the architecture

A confused deputy is a program with more authority than the person it is serving, tricked into using that authority on the person's behalf.

Agent frameworks make this the default, not an edge case:

- The agent holds one credential that can act for anyone.
- The model decides which action to take, based on text.
- The text can be written by a third party.

Remove any one of those and injection gets harder. The credential is the one you control without retraining a model.

## What "least authority" means for an agent

Four properties, each with a test:

| Property | Test |
|---|---|
| **Per-user** | Does the token identify the person on whose behalf the agent acts? |
| **Downscoped** | Does it carry only the scopes this workflow needs? |
| **Short-lived** | Does it expire in minutes, not months? |
| **Audience-bound** | Is it accepted only by the API it targets? |

A token that fails all four is a service account. A token that passes all four is a capability: it acts for one person, on one workflow, for one hour, against one service.

## The on-behalf-of exchange

You do not have to build this from scratch. The standard pattern is a token exchange: the agent presents the user's session token, plus the scopes it wants, and receives a *new* token that is narrower than the original.

```
user session  ──► exchange(scope="refund:write order:read",
                           audience="refunds-api",
                           ttl="5m",
                           tenant=user.tenant)
              ──► scoped token: one user, one tenant, two scopes, five minutes
```

Three properties of the exchange matter more than the mechanism:

**It cannot widen.** The exchanged token is the intersection of the user's rights and the requested scopes. It never adds privilege the user did not have.

**It is bound to the workflow.** If the refund flow needs `refund:write` and `order:read`, that is all it gets — no `customer:admin`, no `report:export`.

**It is short.** Five minutes covers an agent turn. A stolen token is a five-minute problem, not a quarter.

Every major identity provider supports some form of this (token exchange, on-behalf-of, impersonation with scopes, workload identity federation). The names differ; the shape does not.

## Standing privilege versus just-in-time

Downscoping decides *what* a token can do. Elevation decides *when*.

| Model | How it works | Failure it prevents |
|---|---|---|
| **Standing** | Token issued at session start with all scopes | Nothing — the whole session is exposed |
| **Per-workflow** | Exchange when the workflow starts, scoped to it | Cross-workflow reach |
| **Just-in-time** | Exchange when the action needs it, after an approval | Silent use of a dangerous scope |
| **Break-glass** | Manual issue, logged, time-boxed | Nobody can act during an incident |
| **Never** | No credential exists for the tool | The strongest control, rarely available |

Just-in-time is the useful middle. The agent can *read* with its session token, but `refund:write` only exists for the duration of one approved action. If an injection tries to refund during a read-only turn, there is no credential to use — and the failure is a clean `403`, not a policy debate.

## Separate the read and write credentials

One token for both classes makes every read as dangerous as the most dangerous write.

| Workflow | Reads with | Writes with |
|---|---|---|
| Answer a question | Session token, read scopes | Nothing |
| Update a profile | Session token, read scopes | Workflow token, own-account write |
| Issue a refund | Session token, read scopes | JIT token, refund scope, one order |

This is also a detection win. A write attempt during a read-only workflow is anomalous by construction, and the log shows the credential that tried.

## Tenant boundaries belong in the token

"Used by the right customer" should not be a claim the model makes in a prompt. It should be a property of the credential and a check at the data layer.

- Put the tenant in the token, not in the tool arguments.
- Have the data layer enforce `tenant_id = token.tenant` on every query.
- Reject cross-tenant IDs with `404`, not `403` — do not confirm the record exists.
- Never let a tool accept a tenant parameter the model can set.

If the agent can pass `tenant_id`, a payload can pass a different one. If the token fixes it, the payload has nowhere to put it.

## Where teams go wrong

| Anti-pattern | What it looks like | Why it persists |
|---|---|---|
| **One service account** | `AGENT_API_KEY`, all scopes | "Our IdP is hard" |
| **Token in the prompt** | User's JWT in the system message | Convenient, and extractable |
| **Refresh token in memory** | Stored for "later turns" | Turns a 5-minute bug into a 5-month one |
| **Long TTL "to avoid re-auth"** | 24-hour access tokens | Re-auth is the feature |
| **Scope creep by workflow** | One token for every tool | Nobody owns the intersection |
| **Prompt-enforced tenancy** | "Only access the user's records" | Prose is not a check |

The third row deserves emphasis. Agents are long-running and often persist state. A refresh token written to memory or a scratch file is a credential that survives the incident response that was supposed to contain it. Keep tokens in the runtime, not in the transcript.

## What this does not fix

Downscoping does not stop an injection from harming the user it acts for. If the user genuinely has refund rights on their own order, a payload can still spend them.

It does fix the case that turns incidents into breaches: one payload reaching other customers, other tenants, other tools. That is the majority of real-world agent damage, and it is the one you can remove this quarter without changing the model.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Shared service account | One payload, every tenant | Per-user exchange |
| Token in prompt or memory | Disclosure, persistence | Keep tokens in the runtime |
| Scopes for the whole agent | Broad blast radius | Per-workflow scopes |
| Long-lived tokens | Long window to abuse | Minutes, not months |
| Model-supplied tenant ID | Cross-tenant access | Tenant from token |
| No write credential separation | Reads as dangerous as writes | Split read and write creds |

## Lab: shrink one credential

1. Pick the tool with the widest scope in your agent. Write down what it can reach.
2. Trace its credential to its issuance. Who can mint it, and what scopes does it carry?
3. Build the exchange for that workflow: user token in, scoped token out, five-minute TTL.
4. Run the agent's read-only path with the exchanged token. It should fail on any write.
5. Attempt a cross-tenant order ID. Confirm `404`, not a record.
6. Revoke the broad service account in staging and run the full suite. Every pass is a tool that did not need it.
7. Log the credential ID on each tool call; alert on writes during read-only workflows.

## Checklist

- [ ] Tokens identify the user, not the service.
- [ ] Scopes are per workflow and per tool class.
- [ ] TTL is minutes; refresh happens through exchange.
- [ ] Tokens are audience-bound to a single API.
- [ ] Tenant comes from the token, never from arguments.
- [ ] Read and write credentials are separate.
- [ ] Dangerous scopes are issued just in time, after approval.
- [ ] No token is written to memory, logs, or the prompt.

Next: [check the arguments, not just the call — shape, ownership, and source](/docs/security/securing-ai-agents/tool-and-action-security/validating-arguments-at-the-boundary).
