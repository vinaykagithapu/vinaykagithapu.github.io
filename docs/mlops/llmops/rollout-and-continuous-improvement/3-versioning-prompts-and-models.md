---
sidebar_position: 3
slug: versioning-prompts-and-models
title: Versioning Prompts and Models
description: How to treat prompts, model snapshots, tool schemas, indexes, and guardrails as immutable versioned artifacts, so every answer can be reproduced and every rollback returns to a known state.
---

# Versioning Prompts and Models

Most teams version their code and edit their prompts in a web console.

That asymmetry is the root of a whole class of incidents: a behavior changes, the code did not, and nobody can say what did. The prompt has no diff, the model alias moved, and the index was rebuilt overnight.

Versioning an agent means versioning everything that can change an answer.

![A release bundle pins prompt, model, parameters, tools, index, guardrails, and code. The bundle is immutable, recorded on every trace, and used for replay, fair comparison, rollback, and audit.](/img/mlops/release-bundle.svg)

## What counts as an artifact

| Artifact | What a version pins | Why it matters |
|---|---|---|
| **Prompt** | Exact text, order, and formatting | One word changes tone and tool choice |
| **Model** | Dated snapshot, not alias | Aliases move without a deploy |
| **Parameters** | Temperature, top-p, max tokens, stop | Defaults differ between SDKs |
| **Tool set** | Names, descriptions, JSON schemas | A renamed field breaks calls silently |
| **Index** | Index ID, chunker, embedding model | Re-embedding shifts every answer |
| **Guardrails** | Rules, thresholds, policy version | A relaxed rule is a safety change |
| **Code** | Orchestrator commit | The least visible layer |

If any row can change without a version bump, you do not have a versioned system. You have a system with a changelog for one of its seven inputs.

## Prompts are code

A prompt belongs in the repository, under review, with a diff.

```text
prompts/
  support-agent/
    system.v41.md
    system.v42.md
    tools.v3.json
    manifest.json
```

| Practice | Reason |
|---|---|
| Store prompts as files | Diffable, reviewable, revertible |
| Review prompt changes like code | They change behavior |
| One prompt file per version | No in-place edits |
| Never edit production prompts in a console | No audit trail, no diff |
| Link each prompt to an eval run | Evidence, not opinion |

### Review the diff, not the prose

A prompt review should answer:

| Question | Why |
|---|---|
| What behavior should change? | Expected effect |
| Which tools does this touch? | Blast radius |
| Does it contradict a guardrail? | Safety |
| Does it change output format? | Parsing downstream |
| Does it add or remove context? | Cost and latency |
| Which eval cases cover it? | Evidence |

A pull request that says "improved clarity" and changes 400 words of system prompt is not reviewable. Ask for the expected behavior change.

### Prompt versioning scheme

Any scheme works if it is monotonic and never reused.

```text
v41  → v42   wording change, no structural change
v42  → v43   new output section
v43  → v44   references a new tool
```

Do not reuse a version number after a revert. `v42` must always mean the same bytes. A revert creates `v45`, which is identical to `v41` but has its own history.

## Model aliases are not versions

This is the single most common reproducibility failure.

| Reference | Behavior |
|---|---|
| `model-latest` | Changes when the vendor ships |
| `model-preview` | Can change weekly |
| `model-2026-11-01` | Fixed snapshot |

Pin the snapshot. Record it in the bundle. When the vendor deprecates it, that is a scheduled migration, not a surprise.

### Migration is a release

Changing model snapshots is not a config edit. It is one of the six axes, and it gets its own release.

| Step | Why |
|---|---|
| Run the eval suite on the new snapshot | Measure the delta |
| Shadow real traffic | See behavior on unknown cases |
| Canary a small share | Catch tails |
| Compare cost and latency | Economics move too |
| Keep the old snapshot warm | Rollback |

Treat "the vendor upgraded us" as an incident if it happens without a pin.

## Parameters are part of the version

Two runs with the same prompt and model can differ because of sampling.

```json
{
  "temperature": 0.2,
  "top_p": 1.0,
  "max_output_tokens": 600,
  "stop": ["\n\nHuman:"]
}
```

Record these in the bundle. A team that changes temperature to "make it more creative" has shipped a behavior change with no review.

## Tools and schemas

A tool schema is a contract with the model.

| Change | Risk |
|---|---|
| Rename a field | Model keeps sending the old name |
| Add a required field | Calls fail validation |
| Remove an optional field | Prompt may still reference it |
| Change an enum | Model picks a now-invalid value |
| Reword a description | Changes when the model chooses the tool |

Version the schema hash. Run contract tests that feed the prompt's expected calls through the schema. A schema change that passes unit tests can still break every live call.

## Index and embeddings

Retrieval changes are quiet. Nothing errors; answers just shift.

| Change | Effect |
|---|---|
| New chunker | Different passages retrieved |
| New embedding model | Incompatible vectors unless re-indexed |
| Rebuilt index | Different ordering, different top-k |
| Document update | New grounding, possibly contradictory |
| Metadata filter change | Different candidate set |

Pin the index ID and the embedding model in the bundle. When either changes, re-run the grounding eval set and canary the change like any other release.

## A registry, not a spreadsheet

At a few versions, files are enough. At scale, use a registry with immutable records.

```text
artifact       version   hash     created      eval_run   status
prompt         v42       8c1f     2026-11-30   ev-1188    live
prompt         v43       b207     2026-12-03   ev-1201    canary
model          m-2026-11 4d9a     2026-11-01   —          live
tools          7         4a9e     2026-11-28   ev-1190    live
index          1f3c      9e02     2026-12-02   ev-1199    live
guardrails     11-28     77ab     2026-11-28   ev-1185    live
```

| Property | Requirement |
|---|---|
| Immutable | A version is never edited |
| Hashable | Content hash for verification |
| Linked | Points to the eval run that justified it |
| Statusful | draft, staging, canary, live, retired |
| Queryable | "What was live on 3 Dec at 10:14?" |

The last query is the one you need during an incident.

## Record the tuple on every trace

Versioning is only useful if you can connect a behavior to a version.

```json
{
  "trace_id": "tr_9f21",
  "bundle": "2026.12.1",
  "prompt": "v42",
  "model": "m-2026-11",
  "tools": "4a9e",
  "index": "1f3c",
  "guardrails": "2026-11-28",
  "code": "9a1e"
}
```

With this field, four questions become queries instead of investigations:

| Question | Query |
|---|---|
| Why did this answer change? | Group by bundle |
| Did the new prompt help? | Compare eval deltas |
| What was live during the incident? | Filter by timestamp |
| Can we reproduce this turn? | Replay the exact tuple |

## Retiring a version

| Stage | Keep | Reason |
|---|---|---|
| Live | Indefinitely | Current behavior |
| Previous | One week | Rollback |
| Canary | Until promoted or killed | Comparison |
| Retired | Per audit policy | Reproducibility and compliance |

Do not delete a version the moment it stops serving traffic. The incident that needs it usually arrives after the cleanup.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Prompts edited in a console | No diff, no audit | Prompts in the repo |
| Pinning a model alias | Silent behavior change | Pin the snapshot |
| Versioning prompt only | Cannot reproduce | Version the bundle |
| Reusing a version number | Ambiguous history | Monotonic versions |
| Parameters left implicit | Unreproducible runs | Record them |
| No schema hash | Tool drift unnoticed | Hash and contract test |
| Index changes unreviewed | Grounding shifts | Treat as a release |
| No bundle on the trace | Unanswerable incidents | One field, six values |

## Lab: version one release

1. Take the current `support-agent` production bundle.
2. Write all seven artifacts with a version and a hash.
3. Confirm the model reference is a dated snapshot.
4. Add the bundle field to your trace schema.
5. Query the last 1,000 traces and count distinct bundles.
6. If there is more than one, find out why.
7. Replay one trace from last week using its bundle.
8. Change one prompt line and produce a new version.
9. Run the eval suite and attach the run ID.
10. Write the registry row and its status.

## Checklist

- [ ] Prompts live in the repository and are reviewed like code.
- [ ] Prompt versions are immutable and monotonic.
- [ ] Models are pinned to dated snapshots, never aliases.
- [ ] Sampling parameters are recorded in the bundle.
- [ ] Tool schemas are hashed and contract-tested.
- [ ] Index and embedding versions are pinned.
- [ ] Guardrail policy versions are recorded.
- [ ] A registry answers "what was live at this timestamp?"
- [ ] Every trace records the full bundle.
- [ ] Previous versions stay deployable for a week.

Next: [make rollback a fifteen-minute procedure, not a debate](/docs/mlops/llmops/rollout-and-continuous-improvement/rollback-and-incident-response).
