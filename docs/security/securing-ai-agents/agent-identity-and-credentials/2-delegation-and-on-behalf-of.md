---
sidebar_position: 2
slug: delegation-and-on-behalf-of
title: Delegation and On-Behalf-Of
description: An agent acting for a user needs a token that names both parties. Passthrough gives it everything the user has; token exchange gives it the intersection, for one audience, for minutes.
---

# Delegation and On-Behalf-Of

Page 1 said the target is a token that records both parties: `sub` for the user, `act` for the agent. This page is about how that token comes to exist, and the three shortcuts that look like it.

There are exactly three ways to give an agent access to a user's data:

1. **The agent uses its own credential** — it is acting as itself, not for the user. Simple, and wrong for anything user-specific.
2. **The agent forwards the user's credential** — passthrough. It has everything the user has, forever, and you cannot tell who did what.
3. **The agent exchanges the user's credential for a narrower one** — delegation. More work, and the only option that survives an incident review.

![A user session token is exchanged at a security token service for a delegated token with subject alice, actor the support agent, audience the orders API, narrowed scope, and a five-minute expiry. The user's original token is discarded. A red band lists three things that are not delegation.](/img/devsecops/delegation-flow.svg)

## Why passthrough fails

Passing the user's bearer token to a tool is the default because it is the easiest thing that works. It fails in five ways at once.

| Property | Passthrough | Consequence |
|---|---|---|
| **Scope** | Everything the user can do | The agent gets `admin` because the user has it |
| **Audience** | Whatever the token was for | The orders API accepts a token minted for the wiki |
| **Lifetime** | The user's session | An eight-hour token in a process that should hold it for seconds |
| **Attribution** | The user appears to act directly | The agent's involvement is invisible |
| **Exposure** | Token travels through the agent | Context, traces, logs, and memory all see it |

The exposure row is the one that turns a design flaw into a breach. A token that passes through the agent is now a string in a prompt, and module 4 established what happens to strings in prompts: they get repeated, logged, rendered, and occasionally emailed.

There is a sixth problem that only appears at scale: the token is valid for everything the user can do, but the tool only needed one verb. A read-only lookup now carries the ability to delete. That is the module 3 lesson applied to credentials — authority should match the effect, not the person.

## Impersonation is not delegation

These two are routinely conflated, and the difference is the whole point.

| | Impersonation | Delegation |
|---|---|---|
| **Token says** | `sub=alice` | `sub=alice, act=support-agent` |
| **Who is accountable** | Alice | Alice, with the agent in the chain |
| **Can alice tell?** | Usually not | Yes, in her session and audit log |
| **Scope** | Alice's full rights | The intersection with the task |
| **Revocation** | Revoke alice | Revoke the token, the agent, or alice |
| **Consent** | Assumed | Explicit where scopes are sensitive |

Impersonation is sometimes a deliberate admin feature. It is almost never the right model for a customer-facing agent, because it erases the agent from the record at exactly the moment you need to know an agent was involved.

Delegation keeps both parties. The resource server can make decisions on the user (`sub`), the platform can audit the actor (`act`), and either can be revoked independently.

## The exchange, step by step

The standard mechanism is OAuth 2.0 Token Exchange (RFC 8693). The details vary by identity provider; the shape does not.

1. **Authenticate the agent as itself.** The workload identity from page 1 proves which software is asking. Without this step, any holder of a user token could perform the exchange.
2. **Present the user's token as the subject token.** The token was issued to the agent as its audience, which is what makes the exchange legitimate rather than a stolen-token replay.
3. **Validate it.** Signature, issuer, audience, expiry, and that the subject is a real, active user in a tenant the agent serves.
4. **Intersect scopes.** The result is the user's scopes ∩ the agent's allowed scopes ∩ the task's needs. Never the union. A support agent should not gain `refunds:write` because a user happens to be an admin.
5. **Bind the audience.** The new token is for `orders-api`, not for `*`. This is what stops the confused deputy on the next hop.
6. **Record the actor.** Set `act` (or the provider's equivalent) to the agent's identity, ideally including the version.
7. **Set a short expiry.** Minutes, not hours. The task is bounded; the credential should be too.
8. **Discard the subject token.** Do not cache it, do not put it in memory, do not pass it to the tool.

```
POST /token
grant_type=urn:ietf:params:oauth:grant-type:token-exchange
subject_token=<user token, aud=support-agent>
subject_token_type=urn:ietf:params:oauth:token-type:access_token
actor_token=<agent assertion>
audience=orders-api
scope=orders:read
→ { access_token: "…", expires_in: 300 }
```

The returned token has `sub=alice`, `act=support-agent@1.4.2`, `aud=orders-api`, `scope=orders:read`, `exp=now+300`. That is the entire object the tool needs.

## What the claims buy you

| Claim | Decision it enables |
|---|---|
| `sub` | Whose data may be read or written |
| `act` | Which agent version touched it |
| `aud` | Which service may accept it |
| `scope` | Which verbs |
| `tenant` | Which isolation boundary |
| `exp` | How long a leak is useful |
| `acr` / `amr` | Whether the user actually authenticated with MFA |

The `acr` claim is underused. A refund above a threshold, or a change to contact details, can require that the *user's* session was strong — not just that the agent is authenticated. Without it, a password-only session gets the same authority as a passkey session.

## Consent and the user's view

Delegation is not only a server-side construct. Users should be able to see what they authorized and revoke it.

- **Show the scopes in the consent screen in plain language.** "Read your orders" is a scope. "Manage refunds on your account" is a different one.
- **Request incrementally.** Ask for read at first use; ask for write when the user requests a refund, not at signup.
- **Re-consent on scope growth.** If a release adds a scope, the old grant does not cover it. Silent expansion is how agents end up with permissions nobody remembers approving.
- **Make revocation visible.** A settings page that lists connected agents and their scopes is both a compliance asset and a useful incident tool.

The consent record is also evidence. When a user says "I never approved that", the grant history is the answer.

## The confused deputy, one hop later

Delegation fixes the token. It does not automatically fix the tool.

Consider a `get_order` tool that takes an `order_id` from the model. The delegated token is scoped to alice, but the tool calls the orders API with alice's token and `order_id` from the request. If the API checks the token but not the ownership of the order, alice can read bob's order — the token is valid, the scope is right, and the object is wrong.

Two fixes, both required:

- **The resource server derives the subject from the token**, not from an argument. `WHERE owner = token.sub` is not optional.
- **The tool rejects objects outside the subject's scope** before calling the API, so the failure is fast and logged.

This is the same rule module 3 gave for arguments, restated for identity: never let the model supply the identity that the token already knows.

## Sender-constrained tokens

A bearer token is a password. Anything that holds it can use it. For high-value agents, bind the token to the holder with proof of possession — DPoP, mTLS-bound tokens, or a workload certificate.

The benefit is narrow and real: a token captured from a log or a trace cannot be replayed from another host. The cost is that every call needs the proof, which means your HTTP client and your token library both have to support it.

For a support agent, this is worth it on the write path (refunds, contact changes) and usually not worth it on read-only lookups with a five-minute expiry.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Forwarding the user's token | Full rights, token in logs | Token exchange |
| Caching the subject token "for reuse" | Long-lived exposure | Discard after exchange |
| Unioning scopes | Privilege escalation | Intersection only |
| `audience=*` | Confused deputy | Bind to one API |
| No `act` claim | Agent invisible in audit | Set actor + version |
| Hour-long delegated tokens | Slow-burn leak | Minutes |
| Consent at signup for everything | Unreviewed authority | Incremental consent |
| Trusting `user_id` arguments | Cross-user access | Derive from `sub` |

## Lab: exchange a token

1. Draw the token flow for one tool call in your system. Label every hop and who holds what.
2. Check whether the user's token reaches the tool. If it does, that is your first project.
3. Perform an exchange in a test tenant. Inspect the resulting claims: `sub`, `act`, `aud`, `scope`, `exp`.
4. Try to use the delegated token against a different API. It should be rejected on audience.
5. Try to read another user's record with a valid token. Note whether the API or the tool stops you.
6. Revoke the delegated token and confirm the next call fails in under a minute.
7. Increase a scope in the agent's config and confirm the user is asked to re-consent.

## Checklist

- [ ] The agent authenticates as itself before any exchange.
- [ ] The user's token is exchanged, never forwarded.
- [ ] Delegated tokens carry `sub`, `act`, `aud`, `scope`, `tenant`, and a short `exp`.
- [ ] Scopes are intersected, not unioned.
- [ ] The subject token is discarded after exchange.
- [ ] Resource servers derive the user from the token, not from arguments.
- [ ] Users can see and revoke each connected agent.
- [ ] Sensitive write paths require a strong `acr`.

Next: [make the token smaller at every hop, and let it die quickly](/docs/security/securing-ai-agents/agent-identity-and-credentials/scoping-and-short-lived-credentials).
