---
sidebar_position: 5
slug: debugging-a-support-agent-incident
title: Debugging a support-agent Incident
description: A full walkthrough of a duplicate-refund incident, from the first alert through trace replay, root cause, the fix, the regression test, and the postmortem.
---

# Debugging a `support-agent` Incident

This page is a walkthrough. It takes one incident — the duplicate refund from Module 4 — and runs it through the observability practices from the previous pages.

The point is not the specific bug. It is the sequence: alert, triage, trace, root cause, fix, test, postmortem.

![A replay of the duplicate refund: refund sent with key k1 at 0.43s, timeout at 2.00s, retry with a new key k2 at 2.02s, and two successful refunds at 2.90s and 3.10s. A single trace joined on order ID would have exposed the regenerated key before the second call.](/img/mlops/incident-replay.svg)

## The alert

```text
ALERT duplicate_refund_events
  two refund events share order_id within 10 minutes
  count: 3 orders in the last hour
  severity: page
  owner: payments-oncall
```

The alert came from the payment system, not the agent. That is already a finding: the agent's own observability did not know it had written twice.

## Triage: first fifteen minutes

| Minute | Action | Finding |
|---|---|---|
| 0 | Acknowledge, open the incident | 3 orders affected, $214 total |
| 2 | Check whether it is ongoing | Yes, 1 more per ~20 minutes |
| 4 | Enable the write kill switch | Refunds paused; reads still work |
| 6 | Pull the trace for one order | Two refund spans, different keys |
| 10 | Check for the same pattern in other tools | Address updates clean |
| 14 | Decide blast radius | Refunds only, 3 customers, no data exposure |

Two things made triage fast: a kill switch that existed and had been tested, and a trace ID that joined the order, the tool calls, and the payment webhook.

### What if you had no trace?

You would have started from the payment provider's dashboard, matched amounts and timestamps by hand, and guessed at the agent's behavior. That is an hour, not fifteen minutes.

## The trace

```text
turn (3.20 s) · trace 8f2c · order_1042 · customer_17
├── guard.input (0.04 s)        pass
├── model_call.select (0.37 s)  → issue_refund(8499, damaged)
├── tool.issue_refund (1.57 s)  timeout · idempotency_key=k1
├── tool.issue_refund (0.88 s)  200 · refund r_88 · idempotency_key=k2
├── model_call.answer (0.30 s)  → "Your refund is on the way"
└── guard.output (0.04 s)       pass
```

The webhook later added:

```text
event.refund.succeeded  r_88  8,499  order_1042  action=act_44  key=k1
event.refund.succeeded  r_91  8,499  order_1042  action=act_44  key=k2
```

Same `action_id`, two keys. That is the whole bug, visible in two lines.

## Root cause

Not "the model hallucinated a refund". The model proposed one refund. The failure was in the retry path:

| Layer | What happened |
|---|---|
| **Orchestrator** | Generated a fresh idempotency key on retry |
| **Tool** | Trusted the caller's key with no natural-key constraint |
| **Reconciliation** | Treated a timeout as a failure, not an unknown |
| **Audit** | Had no event linking the two attempts to one action |
| **Alerting** | Relied on the payment team's duplicate detector |

Five misses. Any one of them would have prevented the double refund.

## Why the trace was not enough on its own

The trace showed two spans. It did not, by itself, prove they were the same logical action. That required the `action_id` attribute on both spans.

This is the practical value of a stable action identifier:

```text
action_id = hash(conversation_id, turn_id, tool_name, canonical_args)
```

With `action_id` on every attempt, a query finds duplicates in one line:

```text
SELECT action_id, count(*)
FROM tool_spans
WHERE tool = 'issue_refund' AND status = 'ok'
GROUP BY action_id
HAVING count(*) > 1
```

Without it, you compare timestamps and hope.

## The fix

| Change | Owner | Test |
|---|---|---|
| Derive the idempotency key from `action_id` | Platform | Retry reuses the key |
| Add a unique constraint on `(order_id, refund_seq)` | Payments | Second insert fails |
| Add a reconcile span on timeout | Agent | Timeout triggers a status lookup |
| Emit `tool.retry` with the original key | Agent | Retry event carries `k1` |
| Alert on `count(action_id) > 1` | Observability | Synthetic duplicate pages |
| Add the incident to the eval suite | Quality | Case fails before the fix |

The orchestrator change is the important one. The natural-key constraint is the backstop for the next orchestrator bug.

## The regression test

```text
given: an order eligible for a $84.99 refund
and:   the provider succeeds but the response times out
when:  the agent retries the refund
then:  the retry reuses the original idempotency key
and:   exactly one refund exists for the order
and:   a reconcile span appears before the retry
and:   no duplicate alert is needed to detect it
```

This test is deterministic. It does not need a judge or a model. It is the kind of test that belongs in CI next to the schema tests.

## The postmortem

Keep it short and specific.

| Section | Content |
|---|---|
| **Impact** | 3 customers, $214, no data exposure |
| **Duration** | 2 h 10 m from first duplicate to kill switch |
| **Detection** | Payment provider, not the agent |
| **Cause** | New idempotency key on retry; no natural key |
| **Contributing** | Timeout treated as failure; no reconcile step |
| **Fix** | Key from `action_id`; unique constraint; reconcile span |
| **Prevention** | Regression test; duplicate-action alert; kill-switch drill |
| **Lesson** | The model was not the failure; the retry path was |

The lesson line matters. Teams that blame the model add more prompt instructions. Teams that blame the retry path fix the system.

## What good observability bought

| Without it | With it |
|---|---|
| Detect via finance | Detect via duplicate-action alert |
| Reconstruct by hand | Replay from one trace |
| Guess at cause | See two keys under one action |
| Fix the prompt | Fix the key derivation |
| Hope it does not recur | Regression test in CI |

## The runbook

Every write path needs one.

```text
1. Confirm: are there duplicate events for one action_id?
2. Contain: enable the write kill switch for the affected tool.
3. Assess: how many customers, how much money, any data exposure?
4. Reconcile: match each action_id to its provider records.
5. Compensate: reverse the duplicate, record both events.
6. Fix: correct the cause, not the symptom.
7. Test: add a deterministic regression case.
8. Review: postmortem within 48 hours.
9. Restore: re-enable writes after the test passes.
```

Steps 1 and 5 are impossible without a stable action ID and an audit trail. The runbook is only as good as the instrumentation behind it.

## Common debugging traps

| Trap | Why it fails |
|---|---|
| Asking the model to explain itself | It confabulates a plausible reason |
| Re-running with a new seed | Reproduces a different turn |
| Reading only the final answer | Hides the path |
| Trusting a 200 from the provider | A 200 can still be a duplicate |
| Fixing the prompt first | The prompt may be innocent |
| Skipping frequency analysis | Overfits one order |
| No postmortem | The next team repeats it |

## Lab: run the incident yourself

1. Build a dry-run `issue_refund` that records calls without moving money.
2. Add an `action_id` derived from conversation, turn, tool, and canonical arguments.
3. Add an idempotency key derived from `action_id`.
4. Inject a timeout **after** the provider succeeds.
5. Let the agent retry and observe what happens.
6. Query tool spans grouped by `action_id` and count duplicates.
7. Fix the key derivation and rerun.
8. Add a reconcile span and confirm it appears before the retry.
9. Add the regression test to CI.
10. Write the runbook and test the kill switch.

## Checklist

- [ ] Duplicate writes are detected by the agent, not an upstream team.
- [ ] Every attempt carries a stable `action_id`.
- [ ] Idempotency keys derive from the action, not the attempt.
- [ ] Timeouts are treated as unknown outcomes.
- [ ] A reconcile step runs before any retry of a write.
- [ ] A kill switch exists, is tested, and is documented.
- [ ] The incident has a deterministic regression test.
- [ ] The postmortem names the system cause, not the model.
- [ ] The runbook is executable by on-call without the author.
- [ ] Writes stay disabled until the regression test passes.

Next: [Module 6 — Cost, Latency, and Reliability](/docs/mlops/llmops/cost-latency-and-reliability/where-the-cost-comes-from) covers what a turn really costs, how to spend a latency budget, and how to keep the agent useful when a dependency fails.
