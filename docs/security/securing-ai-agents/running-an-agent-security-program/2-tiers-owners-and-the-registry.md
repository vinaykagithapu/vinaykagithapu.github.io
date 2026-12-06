---
sidebar_position: 2
slug: tiers-owners-and-the-registry
title: Risk Tiers, Owners, and the Registry
description: The registry is the program's index and the tier is its rubric. Get these two right and every other control has somewhere to attach.
---

# Risk Tiers, Owners, and the Registry

Everything in a security program attaches to one record: the agent. Not the repository, not the model, not the vendor — the agent, because the agent is the thing with authority.

So the first artifact is not a policy. It is a list, with a column that says how much damage each row can do.

![A four-row tier matrix. Tier 0 answers only, with no tools. Tier 1 is read-only, with a per-agent identity, tenant filters, and sampled review. Tier 2 makes reversible writes, with delegation, just-in-time elevation, and a review queue. Tier 3 is irreversible, with per-action tokens, two-person approval, egress canaries, and a rehearsed runbook.](/img/devsecops/risk-tiers.svg)

## The registry

The smallest useful registry is a file in the agent's repository, validated on every pull request, published to a table nobody has to maintain by hand.

| Field | Why it exists |
|---|---|
| `agent` | Stable identifier, used in logs and policy |
| `owner` | A person who can say no |
| `tier` | Selects the baseline below |
| `data` | What it reads, and whose it is |
| `tools` | What it can do, and which are irreversible |
| `credentials` | What it authenticates as, and with what lifetime |
| `deployed_at` | Where it runs, so you can find it |
| `reviewed` | Last time a human confirmed the above |
| `exceptions` | Known gaps, each with an expiry |

The fields are boring on purpose. Every one of them is a question someone has had to answer at 2 a.m.: where does it run, who owns it, what can it reach, and what did we already know was wrong.

Two rules make the difference between a registry and a wiki:

**It is validated.** Missing owner, unknown tier, expired exception, credential not present in the IAM policy — the build fails. A registry that can be wrong is documentation.

**It is the input, not the output.** The gate reads the tier. The alert routing reads the owner. The DLP policy reads the data field. When the registry changes, the controls change. That is what makes it worth maintaining.

## Discovering what you missed

Your first registry will be incomplete, and the gap is predictable: agents built by teams who did not know a program existed.

Four discovery sources, in increasing order of usefulness:

| Source | Finds | Misses |
|---|---|---|
| Survey / spreadsheet | What people remember | Everything forgotten |
| Cloud inventory | Every workload with a role | Which ones call a model |
| IdP and secret-manager logs | Every credential used by a non-human | Agents using a shared user's token |
| Egress logs | Every outbound call to a model provider | Local models, and anything proxied |

The fourth is the one that surprises people. If an agent can only reach the model through your gateway, the gateway's logs are a complete census of model callers. That is a strong argument for a gateway, independent of everything else it does.

Whatever the source, treat discovery as recurring, not a one-off. New agents appear continuously; a census that ran once describes a past fleet.

## The tier rubric

A tier is a claim about **blast radius**, and Module 1's framing is the rubric: blast radius is action, not intelligence. A very capable agent that can only read is less dangerous than a mediocre one that can move money.

| Tier | Authority | Examples | Review weight |
|---|---|---|---|
| 0 | Answers only | FAQ bot, no retrieval of user data | Logging and rate limits |
| 1 | Reads data | Order lookup, document search | Per-agent identity, tenant filter, sampled review |
| 2 | Reversible writes | Draft refund, create ticket, update address | Delegation, JIT elevation, queue above threshold |
| 3 | Irreversible writes | Issue refund, delete account, send payment | Per-action token, two-person approval, canary, runbook |

Tiers are assigned by the team and reviewed by the security partner. Two practical rules keep the rubric from drifting:

**When two people disagree, take the higher tier.** Downgrade later with a threat model that says why. The asymmetry is deliberate: the cost of over-controlling is friction, and the cost of under-controlling is the incident you are building this to prevent.

**Re-tier on change, not on the calendar.** A new tool, a new data source, a new tenant, or a new user population changes the blast radius. An annual review catches it a year late.

The most common tiering error is systemic rather than individual: everything gets tier 1, because tier 1 is where the design already was. Watch for a distribution where nothing is tier 3, on a fleet that issues refunds.

## Owners

An owner is a person who can answer three questions without escalation:

- Should this agent exist?
- Is this tier right?
- What happens to the customers if it does something wrong?

If the answer to any of those requires a meeting, the owner is not an owner. It is a routing label.

The anti-patterns are recognisable:

**The team owner.** `owner: payments-team`. When the alert fires, everyone on the team assumes someone else is on it. A team can own a service; an agent with authority needs a human accountable for its behaviour.

**The security owner.** `owner: security`. This reads as accountability and produces the opposite: security owns the risk, so the team that changes the agent owns nothing. Ownership should sit where the change happens.

**The vendor owner.** `owner: vendor-name`. Fine for the platform, never for the agent. You cannot outsource the decision about your own blast radius.

Ownership should be visible in the place decisions happen — a `CODEOWNERS` entry, a required reviewer, an on-call rotation that includes the agent's alerts. Ownership that lives only in the registry is a name, not a mechanism.

## Exceptions

Every real program has them, and the quality of the program shows in how they end.

An exception record has five parts: what is not done, why, the compensating control, the owner, and the expiry. The compensating control is the important one, because it converts "we accept this risk" into "we accept this risk because something else catches it".

| Bad exception | Good exception |
|---|---|
| "Legacy: no tenant filter" | "No tenant filter on `search_docs` until Q2; egress canary and read-only scope limit exposure; owner: A. Rao; expires 2027-03-31" |
| "Perf: shared credential" | "Shared `crm-reader` for legacy batch path; runs off customer traffic; audit log reviewed weekly; owner: M. Chen; expires 2027-01-15" |
| "Waived" | Never |

Expiry is what makes an exception a decision rather than a debt. When it expires, the build fails and someone chooses again. Without expiry, an exception is a permanent quiet downgrade of the control baseline, and the tier above it becomes a fiction.

## Common mistakes

- **A registry with no validation.** Within a quarter it describes the system as it was.
- **Tiers assigned by capability.** "It is a strong model, so tier 3." Capability is not authority; the tool list is.
- **Owners who are teams, distribution lists, or `security`.**
- **Exceptions without expiry.** They are how a program forgets on purpose.
- **Discovery as a project.** The census has to recur, or it is archaeology.
- **Publishing the registry as a dashboard only.** If nobody can open a PR against it, it will drift from the systems it describes.

## Lab

Take your agent and answer four questions in writing, with evidence:

1. What is the worst thing it can do with its current credentials, in one sentence?
2. Which of its tools are irreversible, and for each, what approval stands between the model and the effect?
3. Who is paged when it misbehaves, and can that person name its tier without looking?
4. Which exceptions does it currently rely on, and when do they expire?

Question 1 is the tier. Question 2 is Module 3. Question 3 is the owner. Question 4 is the cadence. If any answer required a search, the registry is incomplete — and now you know which field is missing.

## Checklist

- [ ] A validated registry exists and covers every agent that can call a model.
- [ ] Discovery runs on a schedule, using at least egress or gateway logs.
- [ ] Every agent has a tier, and the tier distribution includes at least one tier 3 if any agent can move money.
- [ ] Every agent has a named human owner, also present in `CODEOWNERS` or the on-call rotation.
- [ ] The registry drives at least one enforcement point — gate, alert route, or policy.
- [ ] Every exception has an owner, a compensating control, and an expiry.

Next: [The Launch Gate](/docs/security/securing-ai-agents/running-an-agent-security-program/the-launch-gate) turns the tier into a decision.
