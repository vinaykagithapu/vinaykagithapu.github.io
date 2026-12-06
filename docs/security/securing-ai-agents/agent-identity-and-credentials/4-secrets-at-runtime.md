---
sidebar_position: 4
slug: secrets-at-runtime
title: Secrets at Runtime
description: The agent should never hold the secret. Workload identity in, short-lived credential out — and the material stays in a broker that the model cannot prompt.
---

# Secrets at Runtime

Module 4 said a secret in the context is a secret that can be repeated. This page goes one level down: where the secret lives before it reaches the context, and how to arrange things so it never does.

The goal is a single sentence: **the agent authenticates with something it cannot leak, and receives a credential it does not need to keep.**

![The agent authenticates to a secret broker with its workload identity. The broker checks policy, fetches from a vault, and returns a credential bound to the agent, one audience, and five minutes. A red panel lists where secrets must never appear: prompt, environment, image, memory, traces, errors.](/img/devsecops/secret-broker.svg)

## Where secrets come from today

Most agents get their credentials in one of four ways. Only one of them is a design.

| Source | Example | Problem |
|---|---|---|
| **Baked into the image** | `.env` in the Dockerfile | In the registry, in every layer, forever |
| **Environment variable** | `DB_PASSWORD=…` | In the process, in crash dumps, in `docker inspect` |
| **Config file on disk** | `secrets.yaml` mounted | Readable by anything in the container |
| **Brokered at runtime** | STS, vault, sidecar | Short-lived, bound, audited |

The first three are the same failure with different storage. The credential is long-lived, identical across replicas, unbound to the workload, and effectively unrevokable without a deployment.

The fourth is the pattern the rest of this page describes.

## Workload identity first

Before the broker can decide anything, it has to know who is asking. That is the workload identity from page 1, and it must come from the platform, not from a config value.

| Platform | Mechanism | Notes |
|---|---|---|
| Kubernetes | Service account token projection | Audience-bound, auto-rotated |
| Cloud VM / container | Instance or task role | Metadata endpoint, scoped to the workload |
| Service mesh | SPIFFE / mTLS identity | Cryptographic, works across clusters |
| CI/CD | OIDC federation | Short-lived, scoped to the repo and branch |

The property that matters: the identity is *proven*, not *asserted*. A string in an environment variable can be copied by anyone with read access. A projected token or a certificate cannot be used from another workload without the corresponding key.

If you are on a platform without any of this, you can approximate it with a per-deployment secret and a strict rotation schedule — but treat that as a known gap, not a design.

## The broker contract

A broker is a small service with a narrow job: given a proven identity, a target, and a purpose, return a credential or refuse.

```
request  = { identity: "spiffe://prod/agent-7",
             audience: "orders-db",
             purpose:  "read",
             context:  { user: "alice", tenant: 8891 } }
decision = policy(identity, audience, purpose, context)
response = { credential: "…", ttl: 300, bound_to: identity }
```

Five rules make the broker worth having:

- **Policy is central.** One place decides who may get what, instead of forty services each reading their own config.
- **The credential is short-lived.** Minutes. The broker is called often; that is the point.
- **The credential is bound.** To the workload identity, the audience, and ideally the purpose. A credential for `orders-db` read cannot write to `billing`.
- **Every request is logged.** Who asked, for what, and what they got. That log is your secret-access audit trail.
- **It fails closed.** If policy is unavailable, return nothing. A broker that degrades to "allow" is a broker that will one day allow everything.

## Why a proxy beats injection

There are two ways to use a brokered credential, and they are not equivalent.

**Injection** puts the credential into the agent's process — an environment variable set at startup, or a file written before launch. The broker is still better than a static key, but the secret is now inside the thing that takes instructions from strangers.

**Proxying** keeps the credential in a sidecar or gateway. The agent calls `http://orders-proxy/orders/1042` with no credential at all; the proxy attaches it and forwards. The secret never enters the agent's address space, its context, its memory, or its crash dump.

| Property | Injection | Proxy |
|---|---|---|
| Secret in agent memory | Yes | No |
| Secret in crash dump | Possibly | No |
| Secret in prompt (if someone logs env) | Yes | No |
| Rotation without restart | No | Yes |
| Per-request policy | Rare | Natural |
| Latency cost | None | One hop |

The latency objection is real and usually overstated. A local sidecar adds single-digit milliseconds; the security difference is that the agent cannot leak what it never held.

Proxying also gives you a place to enforce the six knobs from page 3: the proxy knows the audience, the tenant, and the allowed verbs, because it is the thing making the call.

## Rotation without an outage

A credential that cannot be rotated is a permanent liability. Design for overlap.

1. **Issue the new credential** alongside the old one, both valid.
2. **Shift traffic** to the new one (the broker returns it on the next request).
3. **Wait out the old TTL**, plus a margin for in-flight calls.
4. **Revoke the old one** and confirm no requests used it.

For brokered short-lived credentials this is automatic: there is no old credential to revoke, because the previous one expired. That is the strongest argument for the pattern — rotation stops being a project and becomes a property.

For the secrets that cannot be brokered — signing keys, third-party API keys — the overlap procedure above is the minimum, and the rotation interval should be in the runbook with an owner.

## The leak paths

A secret does not have to be in the prompt to leak. Audit each of these.

| Path | How it happens | Control |
|---|---|---|
| **Prompt** | Someone pastes config into the system message | No secrets in prompts; review |
| **Environment** | `env` in a crash report | Broker or proxy |
| **Image** | `.env` copied into a layer | Build-time scanning; no secrets in images |
| **Logs** | A debug line prints the request | Structured logging with redaction |
| **Traces** | Full request captured by observability | Redact at write (module 4) |
| **Errors** | Driver includes the connection string | Opaque errors |
| **Memory** | The agent "remembers" a credential | Reject secret-shaped writes |
| **Git** | A notebook or fixture committed | Secret scanning, pre-commit |
| **Eval fixtures** | Real keys in test data | Synthetic credentials only |

The memory row is specific to agents and easy to miss. If the agent is allowed to write free text to long-term memory, and someone once pasted a key into a conversation, that key is now retrieved into every future session that matches. Module 4's write validation should reject secret-shaped content for exactly this reason.

## Detection: canaries for credentials

You cannot prove a secret never leaked, but you can make a leak visible.

- **Synthetic credentials.** Place a fake key with a distinctive prefix in each place a real one could be. Alert if it appears in outgoing traffic, logs, or a public repository.
- **Secret scanning in CI.** Every commit, every image layer, every notebook.
- **High-entropy egress alerts.** A base64 blob leaving the agent is either a legitimate payload or a key. Module 4's gate already looks for this.
- **Access anomalies.** A credential used from a new region, at an unusual rate, or against a new audience is worth a page.

Rotate the canary after every drill. A canary that has appeared once is a known string, and its next appearance is ambiguous.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Secrets in the image or `.env` | Permanent exposure | Broker + proxy |
| One credential for all replicas | No attribution | Workload identity |
| Long TTL on brokered secrets | Defeats the broker | Minutes |
| Broker that fails open | Total bypass | Fail closed |
| Rotating without overlap | Outage, then no rotation | Dual-issue window |
| Secrets in eval fixtures | Leak through test data | Synthetic only |
| Debug logging of requests | Credential in logs | Redaction at write |
| No credential canary | Leak stays invisible | Plant and alert |

## Lab: remove one secret from the agent

1. List every credential the agent can read: env, files, mounted volumes, metadata.
2. Pick the highest-value one. Where does it come from, and who can read it?
3. Stand up a proxy or sidecar for one call. Confirm the agent's request contains no credential.
4. Move the credential behind the broker. Confirm the TTL and the binding.
5. Rotate it. Measure the outage, if any.
6. Plant a synthetic key in the old location and confirm an alert fires when it is used.
7. Search traces and memory for anything matching your key format. Fix the path that found it.

## Checklist

- [ ] No secret is baked into an image or committed to git.
- [ ] The agent authenticates with a proven workload identity.
- [ ] Credentials are brokered, short-lived, and audience-bound.
- [ ] High-value calls go through a proxy that holds the credential.
- [ ] The broker fails closed when policy is unavailable.
- [ ] Rotation has an overlap window and an owner.
- [ ] Logs, traces, errors, and memory are checked for secret shapes.
- [ ] A synthetic credential canary is planted and monitored.

Next: [know who acted, and be able to take it away](/docs/security/securing-ai-agents/agent-identity-and-credentials/attribution-revocation-and-offboarding).
