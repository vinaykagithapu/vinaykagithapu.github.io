---
sidebar_position: 3
slug: scoping-and-short-lived-credentials
title: Scoping and Short-Lived Credentials
description: A scope is a server-side decision, not a sentence in the prompt. Bound it by action, resource, tenant, audience, expiry, and rate — and shrink it at every hop.
---

# Scoping and Short-Lived Credentials

Module 3 said least authority, module 4 said least data. This page is the credential that enforces both, and the one habit that makes it work: **narrow at every hop**.

A token minted at login is the largest credential in the system. By the time it reaches a database, it should be a different token, with a different audience, a smaller scope, and a much sooner expiry. If the same token arrives at the database that left the browser, nobody narrowed anything.

![Four bars of decreasing width: a login token with fourteen scopes across three tenants for eight hours, an agent session with six scopes in one tenant for an hour, a tool call with two scopes on one resource for ten minutes, and an action token with one scope on one record for sixty seconds. Six knobs below list what a scope constrains.](/img/devsecops/scope-stack.svg)

## Six knobs, not one

"Scope" is often treated as a single string like `orders:read`. In practice a credential has six dimensions, and leaving any of them unset is a decision to allow the maximum.

| Knob | Question | Bad | Good |
|---|---|---|---|
| **Action** | Which verb? | `orders:*` | `orders:read` |
| **Resource** | Which object? | `*` | `order:1042` |
| **Tenant** | Which customer? | unset | `tenant:8891` |
| **Audience** | Which service? | `*` | `orders-api` |
| **Expiry** | Until when? | 24h | 5m |
| **Rate** | How often? | unlimited | 60/min, 500/day |

Expiry and rate are the two that teams forget, because they are not part of the OAuth scope string. They still determine the damage: a stolen read token that lives for a day can enumerate a lot, and one with no rate limit can do it quickly.

## Downscoping is arithmetic

Each hop computes the intersection of three sets: what the user may do, what the agent may do, and what the task needs.

```
hop 1  user login        {orders:read, orders:write, profile:write, admin:*}
hop 2  agent session     ∩ {support:read, orders:read, refunds:write}   → {orders:read}
hop 3  tool call         ∩ {orders:read}                               → {orders:read}
hop 4  action token      ∩ {order:1042, read}                          → 1 object
```

Three rules keep the arithmetic honest:

- **Intersection, never union.** If a hop needs a scope the previous hop did not have, the request is wrong, not the token.
- **A hop may remove, never add.** Only a user-facing consent step can add authority, and it adds it to the user's grant, not to an in-flight token.
- **The narrowest hop wins at the resource.** If the database receives a tenant claim, it filters by it regardless of what the argument says.

The last rule is what makes downscoping observable. A token that is narrow on paper and ignored by the service is decoration.

## Audience binding stops the deputy

The confused deputy problem is not only about user-supplied IDs. It is also about a service accepting a token that was never meant for it.

| Token audience | Presented to | Should be |
|---|---|---|
| `wiki` | `orders-api` | Rejected — wrong audience |
| `orders-api` | `orders-api` | Accepted |
| `*` | Anything | Rejected — no binding |

Audience binding is cheap: every service checks `aud` before doing anything. It turns a token leaked from one service into a token useless at another, which is the difference between one compromised component and a compromised estate.

Pair it with **tenant binding in the token**, and the service no longer needs to trust the caller's idea of which customer this is. The token says `tenant:8891`; the query filters on it; the argument is irrelevant.

## The TTL ladder

Lifetime should track the task, not the session.

| Credential | Typical TTL | Why |
|---|---|---|
| Browser session | Hours | Human convenience |
| Agent session token | 15–60 min | One conversation |
| Task token | 5–15 min | One goal |
| Tool call token | 1–10 min | One request |
| Irreversible action | 30–120 s | One click |
| Refresh token | Days, rotating | Must be revocable |

Two failure modes to design against:

**Too long.** A 24-hour token in a process that runs for 300 ms is a 24-hour window for anyone who reads the log. The usual reason is convenience — re-minting is slow — which is a performance problem to fix, not a security property to trade.

**Too short without a plan.** A 30-second token that expires mid-workflow produces retries, duplicate writes, and an on-call engineer who disables expiry to stop the pager. Refresh must be cheap and idempotent, or the short TTL will be rolled back.

## Just-in-time elevation

Some actions need more authority than the session carries. Do not widen the session; raise it for one action, with a record.

| Step | What happens |
|---|---|
| 1 | The agent requests `refunds:write` for one order |
| 2 | Policy checks: user, amount, order age, risk score |
| 3 | Above a threshold, a human approves (module 3) |
| 4 | A token is minted for that order, for two minutes |
| 5 | The action runs; the token is discarded |
| 6 | The elevation is logged with who approved it |

The alternative — a standing `refunds:write` scope on the session — means every conversation can issue refunds whether or not anyone asked. Elevation is how you keep the capability without keeping the standing authority.

Step 6 matters as much as step 4. An elevation without a record is an unexplained privilege. If you cannot answer "who approved this refund and when", the elevation is a hole with a process around it.

## Credentials per tool, not per agent

A single agent credential shared across every tool means the read-only search tool and the refund tool hold the same authority. Split them.

| Tool | Credential | Scope |
|---|---|---|
| `search_docs` | read-only index role | `docs:read` |
| `get_order` | orders reader | `orders:read` on tenant |
| `issue_refund` | refunds writer | `refunds:write`, JIT |
| `send_email` | mail relay | one recipient, resolved |
| `execute_code` | sandbox, no network | none |

The split has a second benefit: a bug in the search tool cannot issue refunds, because its credential cannot. That is module 3's effect classification, enforced by the identity layer rather than by review.

## "Scope" in the prompt is not scope

This is worth stating plainly because it recurs in every review:

```
# not a control
system: You may only read orders for the current user.
       Never access other tenants.

# a control
token: { sub: alice, tenant: 8891, aud: orders-api,
         scope: orders:read, exp: now+300 }
```

The first is a sentence in the same channel as the attack. The second is checked by a service that never reads the prompt. Everything in module 2 about the instruction hierarchy applies here: instructions can be overridden, claims cannot.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Wildcard resource in scope | Any object reachable | Bind to IDs or filters |
| Tenant from arguments | Cross-tenant read | Tenant in token |
| One token for all tools | Bug reaches everything | Per-tool credentials |
| Standing write scope | Every session can write | JIT elevation |
| TTL set to the session | Long leak window | Task-scoped TTL |
| Short TTL, no refresh | Retries and disabled expiry | Cheap re-mint |
| Audience `*` | Confused deputy | Bind one service |
| Elevation without approval record | Unexplained privilege | Log approver and reason |

## Lab: narrow one token

1. Take the delegated token from page 2's lab. List its six knobs; mark any that are unset.
2. Present it to a service it was not minted for. Confirm `aud` rejects it.
3. Add a tenant claim and query a different tenant. Confirm the filter wins over the argument.
4. Shrink the TTL to 60 seconds and run a normal workflow. Where does it break, and is the retry idempotent?
5. Move one write scope to just-in-time elevation. Time the approval and the mint.
6. Split the read and write credentials for one tool. Confirm the read tool cannot write.
7. Search code for `scope: "*"` and `audience: "*"`. Fix one per sprint.

## Checklist

- [ ] Every token sets all six knobs.
- [ ] Scope narrows at each hop and never widens.
- [ ] Audience is bound to one service.
- [ ] Tenant comes from the token, not the argument.
- [ ] TTLs follow the task, not the session.
- [ ] Refresh is cheap enough that short TTLs survive contact with production.
- [ ] Write capability is just-in-time and approved above a threshold.
- [ ] Each tool has its own credential and role.
- [ ] Elevations are logged with the approver.

Next: [keep the secret out of the model's reach entirely](/docs/security/securing-ai-agents/agent-identity-and-credentials/secrets-at-runtime).
