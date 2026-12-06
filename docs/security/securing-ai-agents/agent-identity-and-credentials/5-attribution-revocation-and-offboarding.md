---
sidebar_position: 5
slug: attribution-revocation-and-offboarding
title: Attribution, Revocation, and Offboarding
description: Identity is only useful if you can prove who acted and take the authority away. Scope revocation to the smallest thing, time it, and decommission agents like the credentials they hold.
---

# Attribution, Revocation, and Offboarding

Module 4 ended with a first hour: pause, preserve, scope, revoke, notify. Two of those steps are identity work, and they are the ones teams discover they cannot do when the clock is running.

> Can you say which user the agent acted for, which agent version did it, and can you cut that authority off in under five minutes?

If either half is missing, the rest of the module is theoretical.

![Concentric rings show revocation scope: a single token in seconds, a user in minutes, an agent in minutes, a tenant in hours, and global in hours at the cost of everyone. Below, the audit chain records user, agent version, credential, action, resource, and decision.](/img/devsecops/revocation-scope.svg)

## The audit chain

Every call should leave a record that answers six questions without asking a human.

| Field | Example | Why it exists |
|---|---|---|
| **User** | `alice@example.com` (`sub`) | Whose authority was used |
| **Agent** | `support-agent@1.4.2` (`act`) | Which software exercised it |
| **Credential** | token ID / `jti` | Which grant, revocable individually |
| **Action** | `orders:read` | What was attempted |
| **Resource** | `order:1042` | What it touched |
| **Decision** | `allow` / `deny: tenant` | What the policy said |

The chain is built from the token, not from the model's description of what it did. That distinction is the whole point: the model can be wrong, confused, or injected, but the `sub` and `act` claims were minted by the identity provider and checked by the resource server.

Two implementation notes:

- **Log at the resource server**, where the decision is enforced. Logging only at the agent gives you the agent's account of events, which is exactly the account you cannot trust after an injection.
- **Redact the payload, keep the identifiers.** Module 4's rule applies: the trace should not contain the record, but it must contain the token ID and the resource ID.

## "The agent did it" is not an answer

A shared service account produces logs like this:

```
14:32:07  support-agent  POST /refunds  allow
```

Which user? Which conversation? Which version of the agent? Which credential? Was it a test? The line cannot say, and no amount of investigation recovers what was never recorded.

With delegation, the same event is answerable:

```
14:32:07  sub=alice  act=support-agent@1.4.2  jti=9f3a  POST /refunds/1042  allow
```

This is also what makes a data-subject request tractable. "Show me everything the agent did for alice" is a query when `sub` is in the log and an archaeology project when it is not.

## Revocation is a scope, not a button

The question is not whether you can revoke. It is how small a thing you can revoke, and how fast.

| Scope | Mechanism | Target time |
|---|---|---|
| **One token** | `jti` denylist, or wait out a 5-minute TTL | Seconds |
| **One user** | Revoke the user's grants at the STS | Under a minute |
| **One agent** | Disable the workload identity, revoke its client | Minutes |
| **One tenant** | Revoke tenant-scoped credentials and grants | Under an hour |
| **Global** | Rotate the signing key / disable the app | Hours, with an incident |

Two properties make the small scopes possible:

**Short TTLs.** A five-minute token is revocable in five minutes without a denylist. That is often good enough, and it is much simpler than building revocation infrastructure. The catch is that five minutes of write access after "pause the agent" may be too long for a refund tool — which is why irreversible actions get 30–120 second tokens and their own kill switch.

**Per-grant identifiers.** A `jti` per issuance lets you revoke one session's credential without touching the user's other sessions. Without it, "revoke this token" means "revoke this user everywhere", which is a bigger hammer than the incident needs.

## Revocation has to be tested

An untested revocation path is a hypothesis. Put four drills on the calendar.

| Drill | Steps | Pass condition |
|---|---|---|
| **Token** | Revoke a `jti` mid-session | Next call fails, others continue |
| **User** | Revoke one test user's grants | That user fails, colleague succeeds |
| **Agent** | Disable a canary deployment | All its calls fail within the target time |
| **Tenant** | Revoke a test tenant | Only that tenant fails |

Measure the time from "decision" to "first denied request", not the time to click a button. Caches, connection pools, and long-lived tokens all extend the real window, and the clock is what matters in an incident.

Write the numbers down. "User revocation takes 40 seconds, agent revocation 3 minutes, tenant 25 minutes" is a security posture. "We can revoke things" is not.

## Offboarding an agent

Agents get retired, replaced, and renamed. Each of those leaves authority behind unless someone removes it deliberately. A decommission checklist:

| Item | Why it is forgotten |
|---|---|
| **Workload identity / client registration** | The deployment is gone; the app registration is not |
| **Delegated grants** | Users still see the agent in their connected apps |
| **Tool credentials** | Each tool had its own role |
| **Webhooks and subscriptions** | They keep sending to a dead endpoint |
| **DNS names and certificates** | They expire eventually, which is not a plan |
| **Memory and vector entries** | The agent's data outlives the agent |
| **Traces and evaluation sets** | Retention policy, not deletion by default |
| **Approval policies and escalation routes** | They still page someone |

The first two are the dangerous ones. A retired agent with a live client registration is an identity nobody is watching, and client secrets do not announce their retirement.

Make decommissioning a ticket with the same fields as onboarding, and have the identity team close it. "Delete the deployment" is not offboarding.

## Metrics that show the model works

| Metric | Target | What it tells you |
|---|---|---|
| Calls with `sub` and `act` | 100% | Delegation is actually deployed |
| Calls with a credential ID in the log | 100% | Revocation is possible |
| Median token TTL | Under 15 minutes | Narrow-by-default |
| Revoke-a-user time | Under 60 seconds | The drill passes |
| Standing write scopes | Zero | JIT is in use |
| Agents with an owner | 100% | Offboarding has an owner |
| Stale client registrations | Zero | The checklist is real |
| Credential canary hits | Zero unexplained | Detection works |

The first two are the ones to fix first, because every other number depends on the record existing.

## Where this connects

- **Module 2:** identity is the ceiling on what an injection can achieve. The token does not read the prompt.
- **Module 3:** per-tool credentials enforce effect classes; approvals become JIT elevation.
- **Module 4:** the audit chain is what makes exfiltration scoping possible, and revocation is step four of the first hour.
- **This module:** the audit chain and the revocation ladder are what make those three answerable after the fact.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Logging only the service name | No attribution | `sub` + `act` + `jti` |
| Revoking means disabling the app | All users, every time | Scope the revocation |
| No per-grant identifier | Cannot revoke one token | `jti` per issuance |
| Revocation untested | Fails during the incident | Quarterly drills |
| Long TTLs with no denylist | Slow revocation | Short TTL or denylist |
| Deleting the deployment only | Live client registration remains | Offboarding checklist |
| Users cannot see connected agents | Hidden grants | Consent and revocation UI |
| No owner per agent | Nobody offboards it | Owner field in the registry |

## Lab: revoke something

1. Pick a test user. Find their current agent token in the trace.
2. Revoke it by `jti`. Confirm the next call is denied and a colleague's still works.
3. Revoke the user's grants. Time it from decision to first denial.
4. Disable a canary agent deployment. Time it.
5. Restore each, and confirm the restore also works — a revocation you cannot undo is an outage waiting to happen.
6. Take one retired agent from your inventory and run the offboarding checklist. Count the items still live.
7. Add the `sub`, `act`, and `jti` fields to the one tool that is missing them.

## Checklist

- [ ] Every call logs user, agent version, credential ID, action, resource, and decision.
- [ ] The audit record comes from the resource server, not the model.
- [ ] Tokens carry a per-issuance identifier.
- [ ] Revocation works at token, user, agent, and tenant scope.
- [ ] Revocation times are measured and written down.
- [ ] Drills run quarterly and include a restore.
- [ ] Every agent has an owner and a registry entry.
- [ ] Offboarding is a ticket with an identity checklist.
- [ ] Users can see and revoke their connected agents.
- [ ] Stale client registrations are reviewed and removed.

Next module: **Guardrails and Human Oversight** — where deterministic filters, classifiers, and escalation actually belong once identity, data, and action controls are in place, and why a guardrail is a backstop rather than a boundary.
