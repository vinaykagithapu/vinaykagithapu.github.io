---
sidebar_position: 3
slug: the-launch-gate
title: The Launch Gate
description: A gate is a decision record, not a meeting. It names the change, the tier, the evidence, the residual risk, and the person who accepted it.
---

# The Launch Gate

Every program has a moment where someone could still stop the thing. The gate is that moment, made explicit.

Most teams already have one — a design review, a security ticket, a Slack thread with a thumbs up. The problem is rarely that the gate is missing. It is that the gate does not produce a record, so nobody can tell later whether it worked.

![Six review triggers on the left feed a gate on the right. The gate asks for a threat model, a control mapping, evaluation results, and a rollback plan with a named owner. A band reads: the gate is a decision record, not a meeting — it names the change, the tier, the evidence, the residual risk, and the person who accepted it.](/img/devsecops/launch-gate.svg)

## What triggers a review

Not "every change". Proportionality is what keeps the gate credible; a gate that fires on everything is a gate everyone learns to route around.

Five triggers, all phrased as changes in authority rather than changes in code:

| Trigger | Why it matters |
|---|---|
| A new tool or a widened scope | Authority increased; Module 3's blast radius moved |
| A new data source or tenant | Data scope increased; Module 4's egress paths changed |
| A model or prompt change with security impact | Backstop behaviour changed; Module 6's precision moved |
| A change to the approval policy | The human control changed, which is a control change |
| A new external integration | A new trust boundary and a new egress destination |

The sixth trigger is not a change to the agent at all: **a change of owner**. Accountability moved, and the new owner has to re-argue the tier. An agent inherited without a review is an agent nobody chose to accept.

Notice what is absent: refactors, dependency bumps, copy changes. A tier 1 agent whose prompt wording improved does not need a tier 3 review. It needs the eval suite to run, which is a different mechanism.

The tier sets the weight. Tier 0 gets a logging check. Tier 1 gets a design question and an eval run. Tier 2 gets the full record. Tier 3 gets the full record plus two people plus a rehearsed rollback.

## The four artifacts

The gate asks for evidence, not assurances. Four artifacts, each answering a question the reviewer cannot answer from the code.

**A threat model.** What the agent can reach, what an attacker would try, and what the worst case is. One page. Module 1 is the template; you do not need a new one per agent, you need the blast radius written down.

**A control mapping.** Each risk from the threat model, paired with the control that addresses it, and the owner of that control. This is where most gaps appear, because a risk with no control is easy to write and hard to read.

**Evaluation results.** The security eval suites — injected instructions, forbidden tool calls, exfiltration attempts — plus the quality evals that catch a control so tight it broke the product. Module 6's fixtures belong here; a gate that cannot show a failing-before, passing-after run is guessing.

**A rollback plan.** The kill switch, the revert, and the person who will pull it. If pausing the agent requires a deploy, the rollback plan is not a plan.

Then one more thing, which is not an artifact: **a signature**. A named person accepting the residual risk. Not the team, not the reviewer who clicked approve on a checklist — the owner, who now knows what the worst case is and has said it is acceptable.

## The decision record

Six fields, in a file next to the agent.

```yaml
change: add issue_refund tool to support-agent
tier: 3            # was 2; irreversible write, money movement
evidence:
  threat_model: docs/security/support-agent-threat-model.md
  controls: docs/security/support-agent-controls.md
  evals: ci/evals/security/refund-*.yaml      # 14 cases, all failing before
  rollback: flag support_agent.refunds, owner on-call payments
residual_risk: >
  Model can issue refunds up to $500 without human review. Canary in
  context limits exfiltration; refunds are reversible within 24h by ops.
accepted_by: A. Rao (payments)    2026-12-04
reviewers: M. Chen (security), P. Singh (SRE)
expires: 2027-06-04   # re-review even if nothing changes
```

Two fields do more work than the rest.

**`residual_risk`** forces the reviewer to write the sentence they would have to say out loud in an incident review. If it cannot be written, the control set is not understood well enough to approve.

**`expires`** turns approval into a lease. Nothing about the agent will look different in six months, and that is exactly why it needs re-reading.

## Gates that pass everything

A gate's health is measurable: **how often does it change the answer?** Track it. A gate that has approved forty consecutive changes without a single condition, a single added control, or a single deferral is not reviewing; it is timestamping. Module 6 called this the rubber stamp, and the same four signals apply one level up: volume up, review time down, disagreement down, escapes up.

The usual causes are structural, not personal:

- **The reviewer is not empowered to say no.** If blocking a launch costs a quarter of roadmap, approval is the only socially available answer.
- **The evidence arrives as links to 40 pages.** Nobody reads 40 pages; they read the summary the author wrote. Ask for one page and a list of open questions.
- **The gate is owned by the same person who wants to ship.** Separation does not need to be adversarial, but it does need to exist.
- **Nothing has ever gone wrong.** Success is the strongest argument for skipping the gate. The decision record is what lets you say, later, that the gate was right anyway.

The fix is usually to shrink the gate until a reviewer can genuinely engage: fewer artifacts, shorter, with one question that must be answered — *what would have to be true for this to be safe?*

## Reviewing the fleet, not just the launch

The gate covers changes. It does not cover the agent that has been running unchanged for eighteen months while the world moved.

So the cadence needs a second loop, timed by tier:

| Tier | Re-review | Triggered by |
|---|---|---|
| 0 | Annual | Nothing, usually retired first |
| 1 | Annual, plus on data change | New source, new tenant |
| 2 | Semi-annual | New tool, threshold change |
| 3 | Quarterly | Any change, plus a drill each quarter |

The re-review is shorter than the launch gate: confirm the tier, confirm the credential list against IAM, confirm the exceptions are still wanted, and read the last quarter's incidents and near-misses. Twenty minutes per agent, if the registry is current. If it is not, that is the finding.

## Common mistakes

- **Gating code instead of authority.** A PR-based gate that fires on every diff trains everyone to click through it.
- **Asking for a document instead of a decision.** The deliverable is a named person accepting a written residual risk.
- **Approvals with no expiry.** An approval from two years ago describes a different agent.
- **No rollback path.** If you cannot pause it in minutes, the gate is approving something you cannot stop.
- **Reviewers who cannot say no.** Structural, and no amount of process fixes it.
- **A gate that only runs at launch.** The fleet drifts between launches; that is where the re-review lives.

## Lab

Take the last agent you shipped and reconstruct its gate record from memory, then check it against what actually happened.

For each field, mark **known**, **guessed**, or **missing**. The pattern is usually informative: teams remember the change and the tier, guess at the controls, and cannot produce the eval results or the residual risk. That distribution tells you which artifact to add first — and it is almost always the residual risk, because writing it is the moment the reviewer actually thinks.

Then run the test that matters: would this record have stopped anything? If the honest answer is no, the gate needs a question it can fail, not more fields.

## Checklist

- [ ] Triggers are defined in terms of authority, data, and effect — not diffs.
- [ ] The gate's weight is set by the registry tier.
- [ ] Every tier 2 and tier 3 change has a decision record with residual risk and an expiry.
- [ ] The residual risk is written by the owner, not the author.
- [ ] You can produce the eval run that failed before the fix.
- [ ] The rollback path was tested, not described.
- [ ] You track how often the gate changes the answer.

Next: [Metrics That Mean Something](/docs/security/securing-ai-agents/running-an-agent-security-program/metrics-that-mean-something) makes the program visible without turning it into a dashboard of activity.
