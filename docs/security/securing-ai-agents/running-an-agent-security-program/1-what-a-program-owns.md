---
sidebar_position: 1
slug: what-a-program-owns
title: A Program Is Not a Checklist
description: Six modules produced controls. A program is the thing that keeps them true after the review ends — ownership, inventory, cadence, exceptions, and evidence.
---

# A Program Is Not a Checklist

Six modules of this track produced controls. A token audience. A tenant filter. An argument check. A canary. A review queue. A red-team fixture.

Every one of them was true on the day it shipped. That is the problem.

> A control is a fact about a system at a moment. A program is the machinery that keeps the fact true.

Nothing in the previous modules expires visibly. The token keeps working. The filter keeps filtering. But the agent gains a tool, the connector gains a tenant, the model changes, the person who knew why the check exists changes teams. Eighteen months later the control is still in the code and no longer describes the system, and nobody can tell the difference from the outside.

This module is about the difference.

![Three stacked planes. Governance holds the agent registry, named owners, risk tiers, control baseline, and exceptions. Engineering holds the six modules made concrete. Operations holds monitoring, response, drills, cadence, metrics, and training. A footer reads: a control without an owner is a suggestion; an owner without a cadence is a memory.](/img/devsecops/program-planes.svg)

## Project thinking and program thinking

The two produce different artifacts, and only one of them survives a reorg.

| | Project | Program |
|---|---|---|
| **Question** | Is this agent safe to launch? | Is the fleet still safe? |
| **Unit** | The release | The agent, over its life |
| **Success** | The gate passed | The controls still match the system |
| **Failure mode** | A gap at launch | A gap that opened quietly |
| **Artifact** | A review packet | A register, a cadence, an evidence trail |
| **Owner** | A team, for a quarter | A person, named |

A project answers a question once. A program answers it again every time the answer could have changed — and knows when that is.

The practical consequence: most of the work in this module is not new controls. It is deciding **what changes**, **who notices**, and **what happens when they do**. That is unglamorous, and it is the whole job.

## What a program actually owns

Five things. If you cannot point at each one, you have controls, not a program.

**An inventory.** Every agent that can touch a system you care about, with an owner, a tier, a credential list, and a data scope. Not a wiki page someone updates when they remember — a register with a review date. Module 2 of the LLMOps track called the agent a loop; this is the loop as an asset.

**An owner per agent.** One person, not a team, not "the platform group". Someone who can answer "should this still exist?" and "is this tier still right?" without asking permission. Ownership that is shared is ownership that is absent.

**A gate.** A point where a change in authority, data, or effect stops and gets looked at, proportional to the tier. Not a meeting — a record.

**A cadence.** Recurring checks that run whether or not anything feels wrong: review of what was allowed, drill of the revoke path, retirement of stale exceptions, refresh of the eval fixtures.

**An evidence trail.** The decisions, with their reasons, so that six months later you can tell whether the design was wrong or the review was.

Everything else — the policy document, the framework mapping, the maturity model — is a rendering of these five. Teams routinely produce the rendering first and wonder why nothing changes.

## Why controls decay

Four mechanisms, all ordinary.

**Scope creep by feature.** The agent gains a tool for a good reason. Nobody re-asks whether the tier changed. Module 3's argument applies recursively: every new tool is a new authority, and authority accumulates faster than reviews do.

**Credential drift.** A key gets rotated by hand. A service account accumulates one more grant because a ticket was easier than a design. Module 5's shared-service-account story is not a one-time mistake; it is the default outcome of no inventory.

**Ownership churn.** The person who wrote the check leaves. The check stays, correct but unexplained, and the next person removes it because it blocks a test.

**Silent model and prompt change.** The behaviour that made a guardrail's false-positive rate acceptable changes with a model upgrade. The guardrail now blocks a tenth of legitimate traffic and gets widened, and nobody notices the trade.

None of these are attacks. All of them remove authority from the boundary and push it back onto a probabilistic backstop, which is exactly the failure Module 6 warned about.

## The minimum viable program

The version that fits a team of five, not a bank.

| Element | Smallest useful form |
|---|---|
| Inventory | A YAML file in the agent's repo, validated in CI, rendered into a table |
| Owner | A code owner entry, plus a name in the registry |
| Tier | A four-value enum on the agent, with a one-paragraph justification |
| Gate | A PR template checklist that differs by tier |
| Cadence | One monthly hour, with a written agenda |
| Evidence | The merged PR and its review comments |

That is a real program. It is not impressive, and it will outlive most impressive ones because it costs almost nothing to keep.

The failure mode of "minimum viable" is not being too small. It is being **unenforced**: a YAML file nobody validates, an owner field nobody confirms, a monthly meeting nobody attends. Every element needs a mechanical consequence — CI fails, the PR cannot merge, the register shows the review as overdue in red.

## Who runs it

There are three common shapes, and they fail differently.

**Security owns it.** Strong on rigour, weak on adoption: security becomes the team that says no, so agents get built without telling them. The register fills with the agents that asked permission.

**Platform owns it.** Strong on tooling, weak on risk: the gate becomes a pipeline stage that everyone passes, measuring compliance rather than safety. This is Module 6's rubber stamp with better dashboards.

**The agent teams own it, with a security partner.** Slower to standardise, much better at staying true. The security partner writes the rubric, reviews the exceptions, and runs the drills; the team fills in the register because the register is how they ship.

The third shape is the only one where the inventory is complete, because the inventory is on the path to production rather than beside it.

## What this module covers

The rest of the module is the four mechanisms, in the order you would build them:

1. **[Risk tiers, owners, and the registry](/docs/security/securing-ai-agents/running-an-agent-security-program/tiers-owners-and-the-registry)** — the index everything else hangs from.
2. **[The launch gate](/docs/security/securing-ai-agents/running-an-agent-security-program/the-launch-gate)** — the decision record for a change in authority.
3. **[Metrics that mean something](/docs/security/securing-ai-agents/running-an-agent-security-program/metrics-that-mean-something)** — leading and lagging, reported together.
4. **[The first ninety days](/docs/security/securing-ai-agents/running-an-agent-security-program/the-first-ninety-days)** — the order of operations, from one agent outward.

## Common mistakes

- **Writing the policy first.** A policy describes a program that does not exist yet. Build the register, then describe what you built.
- **Making the program a person.** One enthusiastic security engineer is not a program; when they leave, the cadence leaves with them. Write the cadence down and attach it to a role.
- **Counting artifacts as coverage.** Forty pages of framework mapping and no inventory is a bibliography, not a program.
- **Gating everything.** If every change needs a tier 3 review, teams route around the gate. Proportionality is what keeps the gate credible.
- **Treating the register as documentation.** It is a control surface. If it is not validated in CI, it is a wish.

## Lab

Take the agent you know best and write its registry entry from memory, in ten minutes, without looking anything up.

```yaml
agent: support-agent
owner: <a person>
tier: 2
data: orders, customer profile, refund policy, conversation history
tools:
  - lookup_order        # read
  - draft_refund        # write, reversible
  - issue_refund        # write, irreversible, above threshold
credentials:
  - crm-reader          # delegated, per-user, TTL 15m
  - payments-writer     # per-action token, audience-bound
reviewed: 2026-12-06
```

Then check it against reality: the actual IAM policy, the actual tool list, the actual data sources. Every disagreement is a finding, and the disagreements are usually in the credential list, because credentials are granted by people who are not thinking about the agent.

## Checklist

- [ ] Every production agent has a register entry with a named owner and a tier.
- [ ] The register is validated in CI, so a new agent cannot ship without one.
- [ ] Each entry's credential list was compared to the real IAM policy this quarter.
- [ ] There is a written cadence with a named role responsible for each item.
- [ ] Exceptions have an owner, a reason, and an expiry date.
- [ ] You can name the last decision the gate changed.

Next: [Risk Tiers, Owners, and the Registry](/docs/security/securing-ai-agents/running-an-agent-security-program/tiers-owners-and-the-registry) starts with the index, because nothing else works without it.
