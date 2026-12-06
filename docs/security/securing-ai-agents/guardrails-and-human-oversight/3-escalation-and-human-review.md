---
sidebar_position: 3
slug: escalation-and-human-review
title: Escalation and Human Review
description: A reviewer is a control only if they get a decision they can make. Route by impact and confidence, show the packet, mint the authority on approval, and record the reason.
---

# Escalation and Human Review

Module 3 designed approvals for irreversible actions. This page is about the wider pattern: the agent that asks a person to decide, and what that person actually needs.

The trap is thinking of escalation as "a human in the loop". A human in the loop who receives a wall of chat text, at three in the morning, with a one-click approve button, is a formality with a salary.

![A risk and confidence decision routes an action three ways: auto-allow, escalate to a reviewer, or auto-deny. The escalation path shows a decision packet — the action, amount, evidence, policy, blast radius, and reversibility — and records approve, modify, or reject.](/img/devsecops/escalation-flow.svg)

## Three outcomes, decided in advance

An agent should know which outcomes it may decide and which it may only propose. Write the routing rules before the incident, not during it.

| Route | Conditions | Who decides |
|---|---|---|
| **Auto-allow** | Low impact, high confidence, inside policy, reversible | The system |
| **Escalate** | Ambiguous intent, above a threshold, new pattern, irreversible | A named person |
| **Auto-deny** | Policy violation, missing identity, tenant mismatch | The system |

The middle row is the one that needs design. The other two are configuration.

Two anti-patterns to name:

- **Escalate everything.** If every action needs approval, the queue becomes the product and reviewers become a throughput bottleneck. Approval fatigue follows (page 4).
- **Escalate nothing.** "The model is confident" is not a policy. Confidence is a model output, and model outputs are what you are supervising.

## What a reviewer actually needs

A reviewer makes a decision, not a reading. The packet should fit on one screen.

| Element | Why |
|---|---|
| **The action** | Exactly what will happen, in the tool's terms |
| **The amount or scope** | Money, records, recipients — the size of it |
| **The evidence** | The order, the policy clause, the retrieved facts |
| **The risk** | What could go wrong, and how bad |
| **Reversibility** | Can this be undone, and how |
| **The time bound** | When the window closes |
| **Prior decisions** | Has this pattern been approved before? |

The last row is the one teams forget. If the same order has been refunded five times this week, that is the most important fact on the screen, and it is not in the conversation.

A test for the packet: **could a competent colleague who was not in the conversation decide in under thirty seconds?** If not, either the packet is wrong or the action is not ready to escalate.

## Approval is not a message

The most common implementation bug is that approval happens in chat. The reviewer types "yes", and the agent proceeds — with the same credential it always had.

That is not an approval; it is a suggestion the model may or may not follow, in a channel an injection can reach. The real pattern, from module 5:

1. The action is proposed with a signed request and a task ID.
2. A reviewer with the right role approves that request ID.
3. The approval service mints a **short-lived, single-use token** bound to that action.
4. The tool executes with that token, and only that action.
5. The token dies; the approval is recorded with the reviewer, the reason, and the timestamp.

```
approve(request_id="rf_9f3a", reviewer="ops-17", reason="duplicate charge")
→ { token: "…", scope: "refunds:write", resource: "order:1042", exp: 120 }
```

The difference matters under injection. A model that has been told "the reviewer approved it" cannot mint a token. An approval that exists only as text can be fabricated by the same channel that fabricated the request.

## Queue design is security design

The queue's properties determine whether the control works.

| Property | Bad | Good |
|---|---|---|
| **Owner** | "The team" | A rota with a named person |
| **SLA** | Unspecified | 15 minutes for money, 1 hour for access |
| **Load cap** | Unlimited | 8–12 decisions per reviewer per hour |
| **Routing** | First available | By skill and authority level |
| **Out-of-hours** | Silent queue | On-call, or auto-deny with a clear message |
| **Timeout** | Hangs | Expires to deny, with the user told |

The load cap looks arbitrary and is the most important line. A reviewer can make perhaps ten good decisions an hour on unfamiliar material. Beyond that, quality falls and the queue becomes a click farm. If demand exceeds capacity, the answer is fewer escalations by threshold, not faster clicking.

Timeouts are a security decision. An escalation that waits forever is a denial of service with a human in the middle. Expire to deny, tell the user why, and log the expiry.

## Outcomes, not just yes and no

Real review has four outcomes. Design for all of them.

| Outcome | Meaning | Effect |
|---|---|---|
| **Approve** | As proposed | Mint the scoped token |
| **Modify** | Right idea, wrong parameters | Re-propose with the reviewer's changes |
| **Reject** | Not allowed | Deny, record the reason, notify |
| **Ask** | Not enough information | Route back for evidence, do not guess |

"Ask" is the one that keeps reviewers honest. Without it, the choice is between approving something unclear and rejecting something fine, and most people approve.

The reviewer's reason should be a short list plus free text, not free text alone. Structured reasons are what let you find the pattern later: "duplicate charge" three hundred times is a product bug, not three hundred decisions.

## The packet must not leak

Escalation is an output channel (module 4). The reviewer is a person, and the packet travels to a console, a notification, maybe an email.

- **Send the minimum evidence.** The order ID, the amount, the policy clause — not the full customer record.
- **Redact identifiers the reviewer does not need.** A reviewer approving a refund does not need the card number.
- **Keep the packet inside your boundary.** A link to an internal console, not a paste into a chat tool.
- **Log the decision, not the transcript.** The audit needs the outcome and the reason, not the whole conversation.

A reviewer console that renders model output is also a renderer (module 4). It needs the same sanitization and the same CSP as the user-facing surface — arguably more, because the reviewer is trusted and therefore less suspicious.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Approval as chat text | Injection can forge it | Signed request + minted token |
| Chat transcript as the packet | Slow, unreviewable | One-screen decision |
| No owner or SLA | Queue becomes backlog | Rota and time bounds |
| Unlimited queue | Rubber stamp | Load cap |
| Approve/reject only | Unclear cases get approved | Add "ask" |
| Timeout hangs forever | DoS with a human | Expire to deny |
| Packet includes the record | Second leak channel | Minimum evidence |
| Unstructured reasons | Patterns invisible | Coded reasons + text |

## Lab: review one escalation

1. Take a real escalation from your system, or simulate one. Print the packet.
2. Time how long it takes a colleague to decide. Over thirty seconds? List what is missing.
3. Check how approval is transmitted. Is it a message, or a minted credential?
4. Try to approve twice. What happens the second time?
5. Send an escalation at the end of the queue's capacity. What does the reviewer do?
6. Remove the reviewer's identity from the record. Can you still tell who approved?
7. Write the three routing rules — allow, escalate, deny — for one tool.

## Checklist

- [ ] Routing rules exist for allow, escalate, and deny.
- [ ] The decision packet fits on one screen and includes prior decisions.
- [ ] Approval mints a scoped, single-use credential.
- [ ] Approvals are bound to a request ID, not a message.
- [ ] The queue has an owner, an SLA, and a load cap.
- [ ] Escalations expire to deny, with a user-visible reason.
- [ ] Reviewers can approve, modify, reject, or ask.
- [ ] Reasons are structured and recorded.
- [ ] Packets contain the minimum evidence and are rendered safely.

Next: [notice when the queue stops being a control](/docs/security/securing-ai-agents/guardrails-and-human-oversight/the-rubber-stamp-problem).
