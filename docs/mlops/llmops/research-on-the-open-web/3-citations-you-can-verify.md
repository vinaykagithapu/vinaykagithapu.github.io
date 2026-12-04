---
sidebar_position: 3
slug: citations-you-can-verify
title: Citations You Can Verify
description: How to attach every claim to a specific span, measure citation recall and precision, and avoid the citations that look rigorous but cannot be checked.
---

# Citations You Can Verify

A citation is not a link at the bottom of an answer. It is a claim with a receipt.

If a reader cannot open the source, find the sentence, and see that it says what the answer says, the citation is decoration. Most agent citations fail that test, and the research is unambiguous about it.

![Three claims mapped to three sources. The first is supported by the versioned policy, the second is only partially supported by a help page, and the third is unsupported and comes from a forum. Citation recall and precision are defined, with ALCE finding that even the best models lack complete citation support about half the time on open-ended questions.](/img/mlops/citation-graph.svg)

## Claim-level, not document-level

| Citation level | Example | Checkable? |
|---|---|---|
| **Answer-level** | "Sources: example.com" | No |
| **Document-level** | "See the refund policy" | Barely |
| **Claim-level** | "30 days — refund-policy v7, §2" | Yes |
| **Span-level** | Quote plus character offsets | Yes, automatically |

Only the last two support verification. Aim for span-level; accept claim-level when the source is short.

## The two metrics

Citation evaluation has two independent dimensions, formalized by ALCE.

| Metric | Question | Failure it catches |
|---|---|---|
| **Recall** | Does every claim have at least one supporting citation? | Unsupported claims |
| **Precision** | Does every citation actually support its claim? | Decorative or wrong citations |

They fail differently:

- High recall, low precision: everything is cited, but the citations do not support the sentences. This is the common failure of models that have learned to cite something.
- High precision, low recall: the few citations are correct, but most claims float free.
- Low both: the answer reads confidently and cannot be checked at all.

ALCE's finding is worth sitting with: on open-ended questions, even the best models lacked complete citation support about **half the time**. A polished citation style is not evidence of groundedness.

## Anatomy of a citation

```json
{
  "claim_id": "c2",
  "claim": "Marketplace items follow the same 30-day window.",
  "source": {
    "url": "https://example.com/help/marketplace",
    "title": "Marketplace returns",
    "published_at": "2026-11-20",
    "fetched_at": "2026-12-04T10:14:02Z",
    "content_hash": "9c02b7"
  },
  "span": {
    "text": "Marketplace items are covered by the seller's own return policy.",
    "start": 1841,
    "end": 1907
  },
  "status": "partial",
  "reason": "Source says the window varies by seller; it does not confirm 30 days."
}
```

The `status` field matters as much as the link. A citation that is technically present but does not support the claim should be downgraded, not displayed as support.

| Status | Meaning | What to show |
|---|---|---|
| `supported` | Span entails the claim | Normal citation |
| `partial` | Span is related but weaker | "Partially supported" |
| `contradicted` | Span says otherwise | Show the conflict |
| `unverified` | No span found | "Could not verify" |

## The verification pipeline

```text
answer draft
  → split into atomic claims
  → for each claim, retrieve candidate spans
  → entailment check: does the span support, weaken, or contradict?
  → assign status
  → drop, soften, or cite
```

### Splitting claims

An atomic claim contains one assertion. "Refunds are 30 days and marketplace items are 60" is two claims with different sources. If you cite it once, one half is wrong.

| Sentence type | Risk |
|---|---|
| Conjunction | Two claims, one citation |
| Comparison | Two sources, one link |
| Numeric | Easy to misquote |
| Temporal | Date drift |
| Negation | Model flips polarity |
| Conditional | Scope lost |

### Entailment, not similarity

A span can be semantically similar and still not support the claim.

| Claim | Span | Verdict |
|---|---|---|
| "Refunds within 30 days" | "Refunds within 30 days of delivery" | Supported |
| "Refunds within 30 days" | "Refunds within 14 days" | Contradicted |
| "Marketplace items follow 30 days" | "Marketplace items vary by seller" | Partial |
| "The window changed in 2026" | "Policy updated 2026" | Partial |

Use an NLI model or a judge model for the first pass, then spot-check with humans. Judges are useful but not neutral: they share the generator's blind spots, so calibrate them against a labeled sample.

### Numbers and dates

Numbers deserve their own check. A model can copy "30" from a page that says "30 days for unopened items" and drop the condition.

| Check | Example |
|---|---|
| Unit | Days vs business days |
| Scope | All items vs unopened |
| Effective date | From 1 Jan 2026 |
| Jurisdiction | EU vs US |
| Version | Policy v6 vs v7 |

## Showing citations well

| Element | Purpose |
|---|---|
| Inline marker | Ties the sentence to the source |
| Source card | Title, domain, date, link |
| Span preview | The sentence that supports the claim |
| Freshness stamp | "Fetched 2 hours ago" |
| Status | Supported, partial, unverified |
| Conflict notice | "Another source says otherwise" |

The most valuable state is **unverified**. An agent that says "I found a page but could not confirm this" is more useful than one that cites a forum post as policy.

## Anti-patterns

| Anti-pattern | Why it fails |
|---|---|
| Citing a search-results page | The reader cannot find the claim |
| Citing a homepage | No specific assertion |
| Citing a summary of a source | Second-hand, loses the span |
| Citing ten sources for one claim | Precision collapses |
| Citing a source that cites another | Provenance laundering |
| Hiding a contradiction | Reader trusts a false consensus |
| Auto-linking every sentence | Citation theater |

## Measuring

```text
citation_recall    = claims_with_support / total_claims
citation_precision = citations_that_support / total_citations
```

Track them per intent class. A policy answer and a product-spec answer have different tolerances.

| Segment | Recall target | Precision target |
|---|---|---|
| Policy and refunds | 98% | 98% |
| Product specifications | 95% | 95% |
| News and announcements | 90% | 95% |
| General research | 85% | 90% |

If recall is high and precision is low, the model is citing without checking. If precision is high and recall is low, it is answering without sources.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Document-level citations | Uncheckable | Span-level |
| One citation for a compound claim | Half wrong | Split claims |
| Similarity instead of entailment | Plausible but wrong | NLI or judge |
| Trusting the judge blindly | Shared blind spots | Human calibration |
| Numbers without conditions | Misquoted policy | Check unit and scope |
| No unverified state | False confidence | Add the state |
| Hiding disagreement | False consensus | Surface conflict |
| Measuring only recall | Decorative citations pass | Measure precision too |

## Lab: verify ten claims

1. Take one research answer with at least ten claims.
2. Split it into atomic claims.
3. For each, record the source URL and the span.
4. Label each as supported, partial, contradicted, or unverified.
5. Compute recall and precision.
6. Find the claim with the weakest support.
7. Rewrite the answer to soften or drop it.
8. Add the case to your eval set.
9. Compare your labels with a judge model.
10. Record where the judge disagreed and why.

## Checklist

- [ ] Citations point to a specific span, not a document.
- [ ] Compound sentences are split into atomic claims.
- [ ] Each claim has a status: supported, partial, contradicted, unverified.
- [ ] Verification checks entailment, not similarity.
- [ ] Numbers are checked for unit, scope, and date.
- [ ] The interface can show "could not verify."
- [ ] Contradictions are surfaced, not averaged away.
- [ ] Recall and precision are measured separately.
- [ ] Targets exist per intent class.
- [ ] Judge models are calibrated against human labels.

Next: [treat every fetched page as untrusted input](/docs/mlops/llmops/research-on-the-open-web/web-content-is-untrusted-input).
