---
sidebar_position: 1
slug: shipping-agent-changes
title: Shipping Agent Changes
description: Why an agent release is six changes at once, how to isolate one variable per release, and what a release bundle must contain before it reaches production.
---

# Shipping Agent Changes

A normal deploy changes code. An agent release changes behavior.

That distinction matters because the thing that produces answers is not only your code. It is the prompt, the model, the tool definitions, the index, the guardrails, and the orchestrator — six layers that change on different schedules and for different reasons.

![Six layers change in an agent release: prompt text, model version, tool schemas, retrieval index, guardrail policy, and orchestrator code. Each has a different cadence, blast radius, and test. A release is the tuple of all six.](/img/mlops/release-axes.svg)

## The six axes

| Layer | Changes | Blast radius | Test |
|---|---|---|---|
| **Prompt text** | Weekly | Every answer | Eval suite plus diff |
| **Model version** | Vendor-driven | Every answer | Shadow plus eval |
| **Tool schemas** | With features | Real actions | Contract tests |
| **Retrieval index** | Continuously | Grounding | Freshness plus eval |
| **Guardrail policy** | With policy | Safety | Deny-path suite |
| **Orchestrator code** | Daily | Everything | Unit plus integration |

The common failure is believing a release touched one row when it touched three.

```text
"We only changed the prompt."
  → the prompt now names a tool whose schema changed last week
  → the index was re-embedded overnight
  → the vendor moved the model alias
```

Three variables, one incident, and no way to attribute the cause.

## One variable at a time

The rule is simple and unpopular: **change one axis per release.**

| Release | Changes | Does not change |
|---|---|---|
| R1 | Prompt wording | Model, tools, index |
| R2 | Model snapshot | Prompt, tools, index |
| R3 | Tool schema | Prompt, model, index |
| R4 | Index and chunker | Prompt, model, tools |

Slower per release, far faster per incident. When R3 breaks, you know it was the schema.

If two changes must ship together — a prompt that references a new tool — treat them as one bundle and canary the bundle. Do not ship them as two independent changes and then guess which one caused the regression.

## The release bundle

A bundle is the set of pinned versions that produced a behavior.

```json
{
  "bundle": "2026.12.1",
  "prompt": { "version": "v42", "hash": "8c1f" },
  "model": { "name": "m-2026-11", "temperature": 0.2, "top_p": 1.0 },
  "tools": { "count": 7, "schema_hash": "4a9e" },
  "index": { "id": "1f3c", "chunker": "v3", "embedding": "e-2" },
  "guardrails": { "rules": 3, "policy_version": "2026-11-28" },
  "code": { "commit": "9a1e" }
}
```

Pin the dated model snapshot, not the vendor alias. Aliases move.

## What goes in a release note

A release note for an agent is not a changelog of files. It is a statement of expected behavior change.

| Field | Example |
|---|---|
| Bundle | 2026.12.1 |
| What changed | Prompt v41 → v42: added damaged-item exception |
| Expected effect | Fewer escalations on damaged orders |
| Eval delta | Resolve +1.2 pts, grounding −0.1 |
| Risk | Refund path touched |
| Rollback | Restore bundle 2026.11.3 |
| Owner | @quality |

If you cannot fill in "expected effect", you are not releasing a change. You are releasing a hope.

## Test the bundle, not the diff

A diff tells you what changed in the files. It does not tell you what changed in behavior.

| Test | Question |
|---|---|
| Eval suite | Did quality move? |
| Regression set | Did any known case break? |
| Contract tests | Do tools still accept the calls the prompt makes? |
| Deny-path tests | Can a forbidden action still be blocked? |
| Cost and latency | Did the turn get more expensive or slower? |
| Shadow diff | What would have changed for real users? |

Run all six. A green unit test suite says nothing about whether the agent still refuses to refund a non-eligible order.

## Environments

| Environment | Data | Model | Purpose |
|---|---|---|---|
| Local | Fixtures | Small or mocked | Fast iteration |
| CI | Frozen fixtures | Pinned snapshot | Deterministic tests |
| Staging | Anonymized sample | Pinned snapshot | Integration and drills |
| Production | Real | Pinned snapshot | Users |

Two rules:

1. **Staging must use the same bundle as production will.** A staging run on a different model proves nothing.
2. **CI must be deterministic.** No live model calls in the required check; use recorded outputs or a pinned local model.

A flaky eval suite gets ignored, and an ignored suite is worse than none because it creates false confidence.

## Feature flags

Prompts, models, and tools should be switchable without a deploy.

```text
flags:
  prompt_version: "v42"        # v41 still deployable
  model_snapshot: "m-2026-11"  # previous snapshot warm
  tools_enabled: ["lookup_order", "draft_refund"]
  writes_enabled: false        # independent kill switch
  rollout_percent: 5
```

Two properties matter:

- **Instant.** A flag flip must take effect in seconds, not after a rebuild.
- **Independent.** Writes must be switchable without disabling reads.

## The checklist before merge

| Check | Why |
|---|---|
| One axis changed | Attribution |
| Bundle pinned | Reproducibility |
| Eval suite run | Quality |
| Regression set run | No known breakage |
| Deny paths run | Safety |
| Cost and latency measured | Economics |
| Rollback bundle available | Recovery |
| Release note written | Shared expectation |

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| "Just a prompt change" | Hidden model or index drift | Check the tuple |
| Multiple axes at once | Cannot attribute a regression | One axis per release |
| Pinning an alias | Behavior changes silently | Pin the dated snapshot |
| No release note | No expected effect to test | Write it first |
| Staging on a different model | False confidence | Same bundle everywhere |
| Live model in CI | Flaky tests | Deterministic fixtures |
| Flags require a deploy | Slow rollback | Runtime flags |
| Writes and reads share a switch | Cannot degrade safely | Independent switches |

## Lab: prepare one release

1. Pick a real change you want to ship.
2. Write which of the six axes it touches.
3. Split it so only one axis changes.
4. Build the bundle JSON with all six pinned values.
5. Write the expected effect in one sentence.
6. Run the eval suite and record the delta.
7. Run the deny-path tests.
8. Measure cost and latency on ten real turns.
9. Confirm the previous bundle is still deployable.
10. Write the release note and the rollback step.

## Checklist

- [ ] I know which of the six axes a change touches.
- [ ] Releases change one axis at a time.
- [ ] Every release has a pinned bundle.
- [ ] Model snapshots are dated, not aliases.
- [ ] The release note states an expected effect.
- [ ] Eval, regression, contract, and deny-path tests all run.
- [ ] Staging uses the production bundle.
- [ ] CI is deterministic.
- [ ] Flags are instant and independent.
- [ ] The previous bundle is ready to restore.

Next: [prove the change on real traffic before you trust it](/docs/mlops/llmops/rollout-and-continuous-improvement/shadow-traffic-and-canaries).
