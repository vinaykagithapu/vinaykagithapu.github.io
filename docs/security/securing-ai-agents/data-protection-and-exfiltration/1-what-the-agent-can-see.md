---
sidebar_position: 1
slug: what-the-agent-can-see
title: What the Agent Can See
description: The context window is a copy of your data, assembled per request. Whatever enters it can be disclosed, retained, and must eventually be deleted.
---

# What the Agent Can See

Module 3 was about what the agent can *do*. This module is about what it *knows* and where that knowledge can go.

Start with the sentence that changes how you review retrieval:

> The context window is a copy of your data, assembled fresh on every request.

Three consequences follow, and each is a control obligation:

1. **Disclosure.** Anything in the window is available to every output channel — the answer, a tool call, a log line, an error message.
2. **Retention.** The context is written to traces, request logs, and evaluation sets. Your data now lives in places your data-retention policy has never heard of.
3. **Deletion.** "Delete my data" has to reach the index, the embeddings, the memory, the traces, and the backups. The agent's copy is one of them.

![The context window is one flat token stream built from five sources: system policy, the user's turn, retrieved documents, tool output, and memory. Each source has a different classification, and once assembled every source is equally available to every exit.](/img/devsecops/context-assembly.svg)

## What gets assembled

| Source | Typical content | Classification | Retention risk |
|---|---|---|---|
| **System policy** | Role, limits, refusal rules | Internal | Low — unless secrets hide in it |
| **User turn** | The request, identifiers | Personal | Traces, support tickets |
| **Retrieved documents** | Pages, tickets, PDFs, wikis | Varies — often external | Indexes, caches, logs |
| **Tool output** | Order records, CRM notes, balances | Personal | Tool logs, traces |
| **Memory** | Prior sessions, summaries, preferences | Personal, stale | The longest-lived copy |

The classification column is the one teams skip. A single request can mix an internal policy, a customer's address, a supplier's web page, and a token from a previous session — and after assembly, the model has no way to treat them differently. Neither does the answer.

## Least data, not just least privilege

Least privilege asks *what may the agent do?* Least data asks *what does this task need to know?*

| Question | Bad answer | Better answer |
|---|---|---|
| Which documents? | Everything the retriever scores | Those this user may read, for this question |
| Which fields? | The whole order record | The fields the task uses |
| Which history? | The full conversation | The last N turns plus pinned facts |
| Which tenant? | Whoever the query matches | The tenant in the token |

Every field you do not retrieve is a field that cannot leak, cannot be retained, and cannot be subpoenaed. Retrieval is a security boundary precisely because it is where the data enters.

## Filter at query time, not after

The most common retrieval bug is filtering after the search:

```
# wrong — rank everything, then hide what the user cannot see
results = index.search(query, k=50)
visible = [r for r in results if can_read(user, r)]

# right — the filter is part of the query
results = index.search(query, k=8, filter={"tenant": user.tenant,
                                           "acl": user.groups})
```

The first version looks equivalent and is not. The hidden results still influenced the ranking, the top-k, and any summary built from them. Worse, if a later code path forgets the filter, the data is already in the candidate set.

Three rules for retrieval:

- **The ACL travels with the document.** Store the owner, tenant, and group list as filterable metadata, not as prose in the chunk.
- **Re-check at retrieval.** Permissions change; a document indexed last month may be private now. Filter on current rights, not on ingestion-time rights.
- **Fail closed.** If the filter is missing or malformed, return nothing. An empty answer is recoverable; a cross-tenant answer is an incident.

## Embeddings do not forget

A vector is not anonymized data. Embeddings preserve enough semantic content to be inverted approximately, and they are trivially linkable to the source record when stored together — which they usually are.

| Assumption | Reality |
|---|---|
| "It's just numbers" | Approximate inversion recovers topics and entities |
| "We only store vectors" | Vectors sit next to the text in most stores |
| "The filter handles it" | Only if the filter is applied on every query |
| "Deleting the doc is enough" | The vector, the cache, and the backup remain |

Treat the vector store as a copy of the corpus with the same classification, the same access rules, and the same deletion obligations.

## Secrets do not belong in the window

This is the module 2 rule restated with a data lens: anything in the context is extractable by a determined user and visible to every log sink.

| Secret | Where it belongs |
|---|---|
| API keys, DB passwords | The tool layer, never the prompt |
| Internal hostnames | Service config |
| Filter rules and blocklists | Server-side policy |
| Other customers' data | Nowhere in this request |
| The system prompt itself | Assume it is public |

"We obfuscated it" is not a control. The model has to read the value to use it, which means it is in the tokens, which means it can be repeated.

## The trace is a data store

Your observability stack now contains prompts, retrieved documents, tool output, and model responses. That is a second copy of the data with different access controls — usually weaker ones.

- **Redact at write.** PII, tokens, and card numbers should never reach the trace in the first place.
- **Scope access.** The trace is not "internal only"; it is a dataset with the same sensitivity as the corpus.
- **Set retention.** Thirty days is a choice, not a default. Check what your regulator requires.
- **Support deletion.** If a user's data must be purged, the trace is in scope.

Teams routinely lock down the production database and then ship every prompt to a third-party observability vendor with a two-year retention.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Filtering after retrieval | Hidden data still influences output | Filter in the query |
| Indexing without ACLs | Cross-tenant retrieval | ACL metadata + fail closed |
| Treating vectors as anonymous | Recoverable data | Same rules as the corpus |
| Secrets in the prompt | Disclosure | Tool layer |
| Unredacted traces | Second copy of everything | Redact at write |
| No deletion path | Compliance failure | Index, vectors, memory, traces |

## Lab: map one request

1. Take a real request and print the assembled context with token counts per source.
2. Label each source with a classification. Note any that should not be there.
3. Find the retrieval call. Is the ACL a filter parameter or a post-filter? Fix it.
4. Search the context for anything you would not paste into a support ticket.
5. Look at the trace for the same request. Is the same data there, and who can read it?
6. Delete one test user's record end to end: index, vectors, memory, traces. Time it.

## Checklist

- [ ] Every context source has a classification.
- [ ] Retrieval filters by tenant and ACL at query time.
- [ ] Missing filters fail closed.
- [ ] Vector stores follow the same rules as the corpus.
- [ ] No secret, key, or internal host lives in the context.
- [ ] Traces are redacted at write and access-controlled.
- [ ] A deletion request reaches index, vectors, memory, and traces.

Next: [enumerate every way data can leave, including the exits you forgot](/docs/security/securing-ai-agents/data-protection-and-exfiltration/exfiltration-channels).
