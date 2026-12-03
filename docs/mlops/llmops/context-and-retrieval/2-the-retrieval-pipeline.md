---
sidebar_position: 2
slug: the-retrieval-pipeline
title: The Retrieval Pipeline
description: The offline index and the online query path, the latency budget for each step, and the failure points worth instrumenting first.
---

# The Retrieval Pipeline

Retrieval looks like one step: find the right documents. It is actually two systems with different rhythms.

The **index** is built offline and refreshed on a schedule. The **query path** runs on every request and has a hard latency budget. Confusing the two leads to slow, stale, and expensive systems.

![Two lanes: an offline index that turns sources into chunks, vectors, and metadata, and an online query path that retrieves top-k candidates, reranks them, assembles context, and calls the model](/img/mlops/rag-pipeline.svg)

## The offline lane

### 1. Sources

Start with authority, not volume. For `support-agent`, the sources are:

- the current return and refund policy,
- the help center,
- product and promotion pages,
- order and account data (through tools, not the index).

Each source needs an owner, an update cadence, and a rule for what happens when it is deleted. A knowledge base without an owner becomes a museum of old answers.

### 2. Parse and clean

Documents arrive as HTML, PDF, Markdown, tickets, and tables. Parsing decides what the model can ever see.

Common parsing failures:

| Failure | Consequence |
|---|---|
| Navigation and footers included | Every chunk looks similar and ranks poorly |
| Tables flattened into prose | Numbers lose their columns and meaning |
| Headings discarded | A passage loses the section it belongs to |
| Duplicate pages kept | The same answer crowds out other results |
| Hidden text included | Draft or internal notes leak into context |

Parsing is not glamorous. It is where many "retrieval is bad" problems actually live.

### 3. Chunk

Split the text into passages that can answer a question on their own. Module 2.3 goes deeper; the short version is: follow document structure first, then measure with real questions.

Every chunk should carry metadata:

```json
{
  "id": "policy-refund-3",
  "source": "refund-policy",
  "section": "3. Damaged items",
  "updated_at": "2026-11-28",
  "audience": "customer",
  "acl": ["support", "customer:self"],
  "url": "https://help.example.com/refunds#damaged"
}
```

Metadata is not decoration. It powers freshness filters, permission filters, citations, and debugging.

### 4. Embed and index

Embedding turns text into a vector. The index stores vectors plus the metadata above.

Two decisions matter:

- **Which embedding model** — changing it requires re-indexing everything.
- **Which index** — exact nearest-neighbour search is slower but precise; approximate search is faster but can miss.

Version the embedding model alongside the index. A query embedded with model A against an index built with model B produces confident nonsense.

## The online lane

### 1. Understand the question

Users rarely ask in the shape of the index. "My thing broke" needs to become a query about damaged items, returns, and the specific order.

Query handling can include:

- **Normalisation** — spelling, language, formatting.
- **Rewriting** — turn a conversational follow-up into a standalone query.
- **Decomposition** — split a multi-part question into separate retrievals.
- **Routing** — decide whether to retrieve, call a tool, or answer directly.

Rewriting helps, but it can also drift. Keep the original question and log the rewritten one.

### 2. Retrieve candidates

The first pass optimises for **recall**: get the right passage into the candidate set. Use `top-k` generously here — 20 to 50 candidates is common — because the next step will cut the list down.

Retrieve with filters, not after them. If the user cannot see a document, it should not enter the candidate set at all.

### 3. Rerank

A reranker scores each candidate against the question more precisely than the first-pass retriever. It is slower per item, so it runs on a shortlist.

The output is a smaller, better-ordered set: often 3 to 8 passages.

### 4. Assemble context

Deduplicate near-identical passages, order them for the model, add source labels, and fit the token budget. Module 2.5 covers this in detail.

### 5. Generate with citations

The model answers from the supplied passages. Require citations so the answer can be checked against the source.

## The latency budget

Retrieval competes with generation for the user's patience. A rough budget for a support agent:

| Step | Typical budget | Why |
|---|---|---|
| Query understanding | 50–150 ms | Rewriting should be cheap or cached |
| Candidate retrieval | 50–200 ms | Vector search is fast; network is not |
| Rerank | 100–300 ms | Cross-encoders are slower |
| Context assembly | 10–50 ms | Mostly local work |
| Model generation | 1–4 s | Usually the dominant cost |
| **Total** | **Under 5 s** | Beyond this, users abandon |

Measure p95, not the average. A retrieval step that is usually 80 ms but occasionally 2 seconds will dominate the tail.

## Where it breaks

| Symptom | Likely layer | First check |
|---|---|---|
| The right document is never in the results | Index or chunking | Is it indexed? Does the chunk contain the answer? |
| The right document is ranked below junk | Retrieval or rerank | Inspect scores and reranker output |
| The model ignores a retrieved passage | Context assembly | Is it buried, truncated, or contradicted? |
| The answer cites an old version | Freshness | Is the old document still indexed? |
| A user sees another customer's data | Permissions | Are filters applied before retrieval? |
| Latency spikes | Query path | Which step exceeds its budget? |

Instrument each step separately. A single "retrieval latency" metric hides which stage is slow.

## Index freshness

A retrieval index is a cache of the truth. It goes stale in predictable ways.

| Change | Action |
|---|---|
| A policy paragraph is edited | Re-index that document |
| A policy is deleted | Remove its chunks, not just the page |
| A product is discontinued | Tombstone it so old answers cannot cite it |
| Permissions change | Re-evaluate ACL metadata |
| Embedding model changes | Rebuild the whole index |

Full rebuilds are simple but expensive. Incremental updates are cheaper but need a reliable change feed. Whichever you choose, make staleness visible: record the last indexed time per source.

## A minimum viable pipeline

For a first version, keep it boring:

1. One authoritative source, parsed cleanly.
2. Structure-aware chunks with source and update metadata.
3. One embedding model, versioned.
4. Vector search with a permission filter.
5. A reranker if the first results are noisy.
6. Citations in the answer.
7. A trace that records retrieved IDs, scores, and token counts.

Add complexity only when a measured failure demands it.

## Lab: trace one question end to end

1. Pick a real question, such as "Can I return a damaged item after 40 days?"
2. Write the query the user typed and the query the system actually searched.
3. List the top 5 retrieved chunk IDs and their scores.
4. Mark which chunk contains the answer. If none does, the failure is upstream.
5. Mark which chunks were dropped by reranking or the budget.
6. Measure the time spent in each step.
7. Write the first layer you would fix, with evidence.

## Checklist

- [ ] The offline index and online query path are separate concerns.
- [ ] Every source has an owner and an update cadence.
- [ ] Parsing removes navigation, drafts, and hidden text.
- [ ] Chunks carry source, section, freshness, and permission metadata.
- [ ] The embedding model is versioned with the index.
- [ ] Permissions are applied before retrieval.
- [ ] Each query-path step has a latency budget and a metric.
- [ ] Staleness is visible per source.

Next: [choose chunk sizes and search methods that survive real questions](/docs/mlops/llmops/context-and-retrieval/chunking-hybrid-search-and-freshness).
