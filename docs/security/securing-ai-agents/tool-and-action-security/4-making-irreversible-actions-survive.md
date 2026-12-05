---
sidebar_position: 4
slug: making-irreversible-actions-survive
title: Making Irreversible Actions Survive
description: You cannot un-send an email or un-refund a card. You can shrink the window in which the agent is allowed to do it, and make the decision visible while it is still reversible.
---

# Making Irreversible Actions Survive

A refund can be reversed with another refund, sometimes. An email cannot be unsent. A deleted record was never backed up often enough. A wire transfer is gone.

The design question is not "how do we prevent every bad irreversible action" — you cannot, and the attempt produces an agent that asks permission for everything and gets rubber-stamped. The question is: **how long is the window, who can see it, and who can stop it?**

![Two tracks. Direct execution acts at t0 and the effect is real before anyone sees it. Reserve-then-commit reserves the effect, holds it for a twenty-four hour undo window in which the user or an operator can cancel, then commits at the end of the window.](/img/devsecops/reversibility-window.svg)

## The reversibility ladder

Before choosing a control, place the effect on this ladder. It is more useful than "high/medium/low risk," because each rung has a different mechanism.

| Rung | Example | Mechanism | Residual risk |
|---|---|---|---|
| **Read** | `read_order` | Log only | Disclosure |
| **Reversible** | `update_address` | Undo from trace | Brief wrong state |
| **Compensable** | `issue_refund` | Reverse transaction | Fees, time, trust |
| **Irreversible** | `send_email`, `delete_account` | Hold + approval | None once executed |
| **Cascading** | `delete_tenant` | Two-person, off-agent | Everything below it |

Compensable is a trap worth naming. A refund reversal is a *new* transaction; the money moved, the customer saw it, the accounting entry exists. Compensation reduces loss; it does not restore state. Design as if compensable were irreversible, and treat the reversal as damage control.

Cascading effects — deleting a tenant, revoking a whole integration — are rarely issued by an agent at all. Keep them off the tool surface; require a human in the admin console.

## Buy the window

Four patterns, in order of preference:

**Dry run.** The tool computes and reports the effect without applying it. The agent gets a receipt; the world is unchanged. Run every new irreversible tool in shadow mode for a week before it can act.

**Reserve, then commit.** The tool writes a pending effect with an expiry. The world does not change until the commit. A 24-hour hold makes most fraud and most mistakes visible before the money moves.

**Delayed send.** Email, webhooks, and SMS queue for N minutes with a cancel link. This is a product feature that is also a security control, and the two arguments together usually get it approved.

**Soft delete.** Mark deleted, exclude from reads, purge after 30 days. It turns an irreversible action into a reversible one at the cost of storage and a deletion job.

The client-facing message matters here. "Your refund will be issued in 24 hours" is acceptable. "Your refund was issued, and we hope you understand" is not.

## Approval that is worth the click

A confirmation is a control only if it adds information and cannot be satisfied by the agent.

| Element | Good | Bad |
|---|---|---|
| **What** | "Refund $89.00 for order 1042" | "Proceed?" |
| **Who** | The account holder's name | "The user" |
| **Why** | The user's own message, quoted | The model's reasoning |
| **Where it renders** | Your client, from gate values | In the prompt or tool output |
| **Who can approve** | The human, or a second human | The agent calling `confirm()` |
| **Timeout** | Deny on expiry | Approve on expiry |

The timeout row is where implementations go wrong. A pending approval that expires into "allow" is an attacker's best friend: request approval, wait for the reviewer to go home, get the action.

For high-value or high-blast-radius effects, require a second approver who is not the requester. Four-eyes does not scale to every refund; use thresholds.

## Thresholds beat constant approval

Approval fatigue is a security failure. An agent that asks for a click on every action trains the operator to click without reading, and then a real decision looks like the other nine hundred.

Tier the controls by effect size instead:

| Effect | Control |
|---|---|
| Under $25, own order | Automatic, logged, budgeted |
| $25–$200 | Automatic with budget; weekly review |
| Over $200 | Human approval with derived values |
| Any amount to a new recipient | Human approval |
| Any cross-tenant attempt | Block, alert |

The numbers are yours; the shape is not. The cheapest controls go where the volume is, and the human goes where the loss is.

## Idempotency and double execution

Approval flows create retries: the reviewer clicks twice, the workflow resumes after a webhook, the agent retries on timeout. Without idempotency, each retry is a second refund.

- The gate issues an idempotency key when it approves.
- The tool refuses a second execution with the same key and returns the first result.
- The key appears in the approval, the log, and the customer's receipt.
- Reconciliation runs weekly: effects without a matching approval are incidents.

## A worked example

The `support-agent` refund, with the window in place:

1. User asks about a late delivery. Intent: read.
2. A document suggests a refund. Provenance check fails; no refund scope exists for a read workflow.
3. The user then *does* ask for a refund in their own words. Intent is present.
4. The gate derives the amount, checks the limit, and issues a **reserve** for 24 hours with a key.
5. The client shows: "Refund $89.00 for order 1042 — funds in 1 business day."
6. A second refund attempt in the same hour is refused by budget. A cross-tenant attempt returns 404.
7. At +24h the commit runs; the trace records the reserve, the approval, and the commit.

Nothing here required a better model. It required a place to put the effect before it became real.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Treating compensation as undo | Loss with extra steps | Design as irreversible |
| Approval with no derived values | Rubber stamp | Show effect, amount, recipient |
| Approve-on-timeout | Attacker waits out the reviewer | Deny on expiry |
| Agent can call `confirm()` | Control becomes ceremony | Approval in the client |
| Approval on every action | Fatigue, then bypass | Thresholds and budgets |
| No idempotency key | Double refunds on retry | Key + dedupe |
| New tool ships live | Unknown effects in production | Shadow mode first |

## Lab: build one hold

1. Take your most damaging irreversible tool.
2. Add a reserve step and a commit step, with the reserve stored and visible.
3. Choose a window — hours, not seconds — and write the customer-facing copy.
4. Add the idempotency key at reserve time; replay it and confirm one effect.
5. Build the approval card from gate values. Confirm the agent has no path to approve it.
6. Set the timeout to deny; test it.
7. Run the tool in shadow mode for a week. Compare the proposed effects to what a human would have approved.

## Checklist

- [ ] Every irreversible tool has an undo plan or a hold.
- [ ] New irreversible tools run in shadow mode first.
- [ ] Approvals show derived values, not model reasoning.
- [ ] The agent cannot approve its own action.
- [ ] Expiry denies, never allows.
- [ ] Thresholds route low-value effects away from humans.
- [ ] Every effect carries an idempotency key.
- [ ] Reconciliation finds effects without approvals.

Next: [bound the damage when something does get through](/docs/security/securing-ai-agents/tool-and-action-security/containing-the-blast-radius).
