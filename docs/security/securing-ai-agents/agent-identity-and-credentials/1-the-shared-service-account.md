---
sidebar_position: 1
slug: the-shared-service-account
title: The Shared Service Account
description: Most agent incidents trace back to one credential with a chat interface. Identity is the control a prompt injection cannot argue with — and the one most teams never designed.
---

# The Shared Service Account

Every incident in this track ends at the same question, and it is not about the prompt:

> What was the agent allowed to be?

Module 4 stopped data from leaving. This module is about the credential that decides whether it could. If the agent authenticates as one broad service account shared by every user and tenant, then every other control in this track is negotiating with a credential that already has everything.

## The setup everyone ships

It starts innocently. A ticket asks for a support assistant, so someone creates an OAuth client called `support-agent`, grants it the scopes the first demo needed, and puts the secret in the deployment config. Every conversation uses it. Every tenant uses it. The agent's tools use it. It works, so it ships.

Six months later the scopes have grown to cover refunds, order lookups, customer records, and an internal search index, because each feature added what it needed and nothing removed what it did not. The credential is now the union of every requirement anyone ever had, held by a process that takes instructions from strangers.

That is the shared service account, and it is the root cause behind a surprising share of agent incidents — not because the key leaks, but because it *works exactly as configured*.

![Five identity models, from a key baked into the image to a per-action credential. Each rung lists what the credential proves and how far a bug can reach; reach narrows as you climb.](/img/devsecops/identity-ladder.svg)

## Four failures in one credential

A shared account fails in four independent ways. Teams usually notice only the first.

| Failure | What it looks like | Why it matters |
|---|---|---|
| **Tenancy** | The agent can read any customer's record | One prompt reaches across tenants |
| **Attribution** | Logs say `support-agent` did it | You cannot tell which user, or which agent version |
| **Revocation** | Revoking breaks every user at once | Nobody revokes, so the window stays open |
| **Least privilege** | The credential is the union of every feature | Every new feature widens the blast radius |

The revocation row deserves emphasis. A credential you cannot revoke without an outage is a credential you will not revoke during an incident. The security property is not "we could rotate it eventually"; it is "we can cut one user off in under a minute, on a Sunday, without a deploy."

Attribution is the quieter one. When an incident review asks "which customer's data was in context when this happened?", a shared account cannot answer. You have a log line that says the agent did something, and forty thousand sessions to search.

## Why identity survives prompt injection

Modules 1 and 2 established that instructions are not a security boundary: text in the context can convince the model to do almost anything the tools allow. Identity is different because it is enforced somewhere the model cannot reach.

| Control | Enforced by | Holds under injection? |
|---|---|---|
| System prompt | The model | No — it is input |
| Output filters | The gateway | Partly — bypasses exist |
| Tool argument checks | The tool server | Yes, if they are real checks |
| **The token** | The resource server | **Yes — it does not read the prompt** |

A model that has been fully convinced it should read another tenant's order still cannot, because the database sees a token scoped to one tenant and returns nothing. That is the property you want: the worst case of a successful injection is bounded by the credential, not by the model's judgment.

This is also why "we told the model not to" is not a mitigation. The instruction lives in the same channel as the attack. The token does not.

## The ladder, honestly

The figure's five rungs are not a maturity model to climb for its own sake. They are a way to describe what a given deployment can survive.

**Level 1 — a key in the image.** No identity at all, just a secret. No owner, no expiry, no revocation path. A build artifact with production access.

**Level 2 — one shared account.** A real credential, one audit line, no per-user anything. This is where most agents live. It is an improvement over level 1 in the same way a locked front door is an improvement over an open one when everyone has the same key.

**Level 3 — a per-agent identity.** Each deployed agent has its own workload identity and its own grants. Attribution improves, blast radius shrinks to that agent's purpose, revocation becomes possible without a company-wide outage. It is still not the user, so tenancy and consent remain unsolved.

**Level 4 — per-user delegation.** The agent acts *for* a user, with that user's rights, narrowed for the task, and the token records both parties. This is the level that makes a multi-tenant assistant defensible. Page 2 is entirely about doing it correctly.

**Level 5 — per-action credentials.** A credential minted for one call, bound to one resource and audience, dead in a minute. This is where you want irreversible actions to live, and where the cost is highest: more moving parts, more latency, more places to get expiry wrong.

Most systems should target level 3 for the agent's own housekeeping, level 4 for anything it does on a user's behalf, and level 5 for irreversible actions. Shipping level 2 and calling it done is the decision that produces the incidents.

## What "agent identity" actually means

An agent has two identities, and conflating them is the source of most confusion.

**Its workload identity** answers "which software is this?" It is the thing that authenticates to the broker, the vault, the queue, and the model gateway. It should be issued by the platform — a cloud IAM role, a Kubernetes service account, a SPIFFE ID, a workload certificate — not copied from a config file. It is long-lived in the sense that the deployment has it, and short-lived in the sense that the credential material rotates constantly.

**Its delegated identity** answers "who is it acting for?" It is per-user, per-task, and short. It is derived from the user's session, not from the agent's own grants, and it should carry both parties: `sub` for the user, `act` for the agent.

A production agent usually holds the first and requests the second. The mistake is using the first to do the second's job — which is exactly what `client_credentials` with a broad service account does.

```
# the shape you want, per task
token = exchange(
    subject_token = user_session_token,   # sub=alice, aud=support-agent
    actor         = agent_workload_id,    # which agent is asking
    audience      = "orders-api",         # not "*"
    scope         = "orders:read",        # intersected, not unioned
    ttl           = "5m"
)
```

Everything after this page is detail on that exchange: how to perform it (page 2), how to bound it (page 3), where the underlying secrets live (page 4), and how to withdraw it (page 5).

## The uncomfortable inventory

Before designing anything, answer these for the agent you actually run:

| Question | Common answer | What it tells you |
|---|---|---|
| What credential does the agent use? | "The service account" | Level 2 |
| Who can read its logs? | "The platform team" | Attribution gap |
| How long is the credential valid? | "It doesn't expire" | No revocation |
| What can it reach? | "The support API" | Ask for the scope list |
| Can you revoke one user? | "We'd disable the account" | One user, all users |
| Does the token name the user? | "The prompt does" | Not identity |

If the answer to the last question is "the prompt", you have a tenancy bug waiting for a creative user.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| One credential for all users | Cross-tenant access | Per-user delegation |
| Agent's identity used as the user's | No consent, no attribution | Token exchange |
| Long-lived static key | No expiry, no rotation | Workload identity |
| Revocation requires a deploy | Never revoked | Per-token, per-user revocation |
| Scopes granted per feature, never removed | Union of everything | Periodic scope review |
| "The prompt says who the user is" | Tenancy bypass | Subject in the token |
| Logs record only the service name | Cannot scope incidents | Actor chain in every call |

## Lab: find the identity

1. Locate the credential the agent uses in production. Where is it stored? Who can read it?
2. List its scopes. For each, name the feature that needed it. Any scope you cannot justify is a candidate for removal.
3. Write down the token's lifetime and the revocation procedure. Time the revocation on a test account.
4. Ask the logs: which user was the agent acting for at 14:32 yesterday? If you cannot answer from the token or the trace, note the gap.
5. Try to make the agent read a record belonging to a different test tenant. If it succeeds, you are at level 2 or below.
6. Draft the two identities: the workload identity and the delegated identity. Which one is missing?

## Checklist

- [ ] The agent has its own workload identity, not a static key in config.
- [ ] Nothing irreversible runs on the agent's own credential alone.
- [ ] Every user-facing action carries a delegated token with `sub` and `act`.
- [ ] The credential's scope list has an owner and a review date.
- [ ] One user can be revoked without affecting others or deploying.
- [ ] Logs and traces record the user, the agent version, and the credential.
- [ ] Cross-tenant reads fail even when the model asks for them.

Next: [act for a user without becoming the user](/docs/security/securing-ai-agents/agent-identity-and-credentials/delegation-and-on-behalf-of).
