---
sidebar_position: 2
slug: operational-readiness
title: Operational Readiness
description: A production readiness review that catches missing runbooks, alerts, backups, and ownership before launch — plus runbooks and handoffs that work under pressure.
---

# Operational Readiness

Most outages are not surprises about code. They are surprises about operations: nobody knew the queue was unbounded, the backup had never been restored, the alert went to a team that no longer exists, or the runbook referenced a dashboard that was deleted.

A **production readiness review** is the cheap moment to find those gaps — before customers do.

## The review

Hold it before the first real traffic, and repeat it when the service changes shape: a new dependency, a new datastore, a new region, a new on-call owner.

| Area | Question | Evidence |
|---|---|---|
| **Ownership** | Who is on call, and who is the backup? | Named rotation, not a team alias |
| **SLO** | What is the user-facing objective? | SLI query and target |
| **Dashboards** | Can you answer "is it healthy?" in 10 seconds? | Link, tested by someone outside the team |
| **Alerts** | Which symptoms page, and at what burn? | Rule, severity, runbook link |
| **Runbooks** | Can someone who did not build it mitigate? | Rehearsed procedure |
| **Rollback** | How do you undo the last deploy? | Time measured in a drill |
| **Backups** | When was a restore last proven? | Restore date and measured RTO |
| **Capacity** | What happens at 2× current peak? | Load test or headroom calculation |
| **Dependencies** | What breaks when each one fails? | Dependency map with owners |
| **Security** | Who can read secrets and logs? | Scoped roles, audit trail |
| **Cost** | What does this cost at peak? | Budget and alert |

The review is not a gate run by a central team. It is a checklist the service team completes and a peer reviews. The value is in the conversation, not the signature.

## Runbooks

A runbook is a decision procedure for a tired person. It has four parts:

1. **Confirm** — what the symptom looks like, and the query or dashboard that proves it.
2. **Diagnose** — the first three checks, in order, with the command for each.
3. **Act** — the smallest safe mitigation, including rollback.
4. **Escalate** — when to stop, who to call, and what to hand over.

```markdown
# checkout-api — elevated error rate

## Confirm
- Grafana: Checkout / Service overview, error ratio above 1%
- `slo:checkout_api:error_ratio_5m > 0.01`

## Diagnose (in order)
1. Recent deploy?
   `argocd app history checkout-api-prod`
2. Dependency?
   `kubectl exec -n checkout deploy/checkout-api -- wget -qO- payments.example/healthz`
   Check the provider status page and the breaker state.
3. Saturation?
   `kubectl top pods -n checkout` and `kubectl get hpa -n checkout`
   Look for pending pods and OOM kills.

## Act
- Bad deploy → `kubectl argo rollouts abort checkout-api -n checkout`
  then revert the promotion PR.
- Dependency open breaker → confirm degradation is active; do not retry manually.
- Saturation → raise HPA max within the cost guardrail; add nodes if pods are pending.

## Escalate
- 15 minutes without a cause → platform on-call
- Suspected data loss → stop writes, page the database owner

## Record
- Start time, detection time, mitigation, resolution, links to traces.
```

Two tests for a runbook:

- **Someone else can follow it.** Have an engineer outside the team run it in staging without asking questions.
- **It matches reality.** A command that references a deleted namespace is worse than no runbook, because it wastes the first five minutes.

## Automate the toil

Every manual step in a runbook is a candidate for a script. Toil is work that is manual, repetitive, automatable, and has no lasting value.

| Toil | Automation |
|---|---|
| Checking pod status in five namespaces | One `kubectl get` with a label selector, or a dashboard |
| Restarting a stuck worker | A controller with a health check, or a one-command script |
| Rotating a credential | External Secrets plus a scheduled rotation |
| Building an incident channel | A bot that creates the channel, roles, and timeline |
| Promoting a digest | A PR-opening job (module 6) |

Do not automate the diagnosis of a novel failure. Automate the steps you have performed identically three times, and keep the runbook as the explanation of what the script does.

## On-call handoff

The handoff is a written state transfer, not a wave:

```text
Handoff 2026-11-30 09:00 → 17:00

Open incidents:
- INC-412 checkout latency elevated; mitigation applied (canary aborted), watching burn.

Recent changes:
- checkout-api v1.9.0 promoted 08:40; memory limit raised to 512Mi.
- RDS maintenance window scheduled Tuesday 02:00–03:00 UTC.

Watch items:
- payment provider degraded status since 07:00; breaker opens intermittently.
- Silence `CheckoutApiLatency` expires 12:00 — do not extend without a ticket.

Known noise:
- Node exporter alerts in eu-west-1c are a scrape target issue (INFRA-221).
```

The incoming person should be able to repeat the state back. If they cannot, the handoff failed.

## Operational readiness is continuous

The review is not a one-time launch gate. Re-run the relevant parts when:

- A new dependency is added.
- The on-call rotation changes.
- Traffic grows by an order of magnitude.
- A postmortem finds a missing control (module 8, page 4).
- A runbook step fails during an incident.

## Anti-patterns

| Anti-pattern | Consequence | Fix |
|---|---|---|
| Launch review as a checkbox | Gaps found by customers | Evidence per item, peer review |
| Runbook written by the author only | Nobody else can use it | Rehearse with an outsider |
| Alerts with no runbook | Improvisation at 3 a.m. | Link from every alert |
| Handoff by Slack message | Context lost | Written template |
| Toil never measured | Automation never prioritised | Track hours per month |
| Backup "configured" but never restored | Discovery during data loss | Restore drill with a date |
| Ownership assigned to a team alias | Nobody actually responds | Named primary and secondary |
| Review once, never again | Stale runbooks and alerts | Trigger-based re-review |

## Lab: readiness review `checkout-api`

1. Score the service against the table above; mark each item green, amber, or red.
2. Ask an engineer outside the team to follow the error-rate runbook in staging without help. Record every point of confusion.
3. Delete a dashboard panel referenced by the runbook; notice how long it takes to find out (the answer is "not until an incident").
4. Time a rollback from decision to healthy using only the runbook.
5. Pick the top three toil items and estimate hours per month.
6. Fix one red item this week and re-score.

## Checklist

- [ ] A named primary and secondary own the service.
- [ ] An SLO, dashboard, and alert exist and are linked from the runbook.
- [ ] The runbook has confirm, diagnose, act, and escalate steps.
- [ ] Someone outside the team has executed the runbook in staging.
- [ ] Rollback has been timed, not estimated.
- [ ] A backup has been restored and verified recently.
- [ ] Capacity at 2× peak is understood.
- [ ] Handoffs are written and repeatable.

Next: [run the incident, not just the debugging](/docs/devops/reliability/incident-response).
