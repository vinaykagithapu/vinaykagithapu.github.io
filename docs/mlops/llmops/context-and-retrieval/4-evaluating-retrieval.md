---
sidebar_position: 4
slug: evaluating-retrieval
title: Evaluating Retrieval
description: How to build a retrieval golden set, measure recall and ranking, and tell a retrieval miss from a generation failure.
---

# Evaluating Retrieval

If the right passage never reaches the model, no prompt can save the answer.

Retrieval evaluation asks a narrower question than answer evaluation: **did we find the evidence?** That separation is what makes debugging possible.

## Two scores, two layers

| Layer | Question | Example metric |
|---|---|---|
| **Retrieval** | Did the right passage appear, and how high? | Recall@k, precision@k, MRR |
| **Generation** | Did the model use it correctly? | Answer correctness, groundedness, citation coverage |

A system can fail either layer:

- Retrieval misses the passage → the model guesses or refuses.
- Retrieval finds it → the model ignores, misreads, or contradicts it.

Measure them separately, or you will spend weeks tuning prompts for a missing document.

## Build a retrieval golden set

An eval set for retrieval is a list of questions with the evidence that should answer them.

Start with 20–50 rows. Each row needs:

| Field | Example |
|---|---|
| Question | "Can I return a damaged item after 40 days?" |
| Expected source | `refund-policy` |
| Expected passage | `policy-refund-3` |
| Acceptable answer | "Yes, damaged items have a 60-day window" |
| Category | policy / order / promotion / out-of-scope |
| Difficulty | easy / ambiguous / adversarial |

The expected passage matters more than exact wording. A good chunk ID lets you check retrieval without judging prose.

### Include negative cases

Not every question has an answer in the corpus. Add:

- questions about a product the store does not sell,
- requests for another customer's data,
- questions the policy explicitly excludes,
- ambiguous questions that need clarification.

A retrieval system that always returns something looks helpful and is dangerous. It must be allowed to return nothing.

### Sample real questions

Pull a random sample of production questions, remove sensitive data, and label them. Synthetic questions are useful for coverage, but real questions expose the vocabulary users actually use.

Refresh the set monthly. A golden set that never changes stops representing the product.

## Metrics that are worth the effort

### Recall@k

Of all questions, how many had the correct passage in the top `k` results?

```text
recall@5 = questions with the right passage in the top 5 / total questions
```

Recall is the first number to fix. If it is low, reranking and prompting are premature.

### Precision@k

Of the top `k` results, how many were relevant?

High precision keeps context small and cheap. Low precision means the model must ignore noise.

### Mean reciprocal rank (MRR)

How high did the first relevant result appear?

| Rank of first relevant result | Reciprocal rank |
|---|---|
| 1 | 1.00 |
| 2 | 0.50 |
| 3 | 0.33 |
| 5 | 0.20 |
| Not found | 0.00 |

MRR is useful when one passage is enough. It is less useful when several passages must be combined.

### Citation coverage

What share of answers cite a passage that actually supports the claim?

This bridges retrieval and generation. A high recall with low citation coverage means the model is not using the evidence it was given.

### Groundedness

Is every factual claim supported by the supplied context?

Groundedness is judged by a human, a rubric, or a model with the sources in front of it. It is not the same as correctness: a grounded answer can be wrong if the source is wrong.

## A small scorecard

For `support-agent`, a practical first scorecard:

| Metric | Baseline | Target |
|---|---|---|
| Recall@5 | 71% | 90% |
| Precision@3 | 54% | 80% |
| MRR | 0.48 | 0.75 |
| Citation coverage | 62% | 95% |
| Unsupported claims | 9% | Under 2% |
| No-answer accuracy | 40% | 85% |

The targets are illustrative. The important part is that each one maps to a failure you can act on.

## Diagnose by layer

When an answer is wrong, resist "the model hallucinated". Walk the layers:

| Symptom | Likely layer | Check |
|---|---|---|
| Right passage absent from top 20 | Index, parsing, or chunking | Is it indexed? Does the chunk contain the answer? |
| Right passage in top 20, absent from top 5 | Retrieval or reranking | Compare scores before and after rerank |
| Right passage in top 5, absent from the prompt | Context assembly | Budget, dedupe, or ordering dropped it |
| Right passage in the prompt, answer ignores it | Generation | Prompt, ordering, contradiction, or model limits |
| Answer cites a stale passage | Freshness | Old chunks still indexed? |
| Answer cites nothing | Prompt or guardrail | Citation requirement not enforced |

A trace should record the retrieved IDs and their ranks at each stage. Without that, diagnosis is guesswork.

## Offline and online

Offline evaluation is repeatable and cheap. Online evaluation is realistic and slow.

| Mode | Use for | Limitation |
|---|---|---|
| **Offline** | Regression testing, configuration changes | Stale questions; misses new behaviour |
| **Online** | Drift, new intents, real vocabulary | Noisy labels; delayed feedback |

Use both. Offline gates releases. Online tells you the golden set is drifting.

Useful online signals for retrieval:

- answers with no citation,
- escalations after a retrieval attempt,
- repeated questions in the same session,
- users correcting the answer,
- clicks on source links.

None is a perfect label. Together they point to where to sample.

## LLM-as-judge, carefully

A model can grade relevance or groundedness at scale, but judges have biases:

- they prefer fluent answers,
- they miss subtle factual errors,
- they are sensitive to prompt wording,
- they can be fooled by a confident citation.

Use a judge for triage, not as the only gate. Calibrate it against a human-labelled sample and re-check when the judge model changes.

## Lab: build a 20-question retrieval eval

1. Collect 20 real questions. Mask names, order IDs, and addresses.
2. For each, record the expected source and passage ID.
3. Add five negative cases that should return nothing.
4. Run the current retrieval and record the rank of the correct passage.
5. Compute recall@5, precision@3, and MRR.
6. Pick the three worst failures and classify them by layer.
7. Write one change and re-run the same 20 questions.

## Checklist

- [ ] Retrieval and generation are evaluated separately.
- [ ] The golden set includes expected source and passage IDs.
- [ ] Negative cases are included.
- [ ] Recall@k is the first metric I fix.
- [ ] Precision and context size are tracked as cost signals.
- [ ] Citation coverage and groundedness are measured.
- [ ] Traces record retrieved IDs and ranks at each stage.
- [ ] Offline gates releases; online signals detect drift.
- [ ] An LLM judge is calibrated against human labels.

Next: [assemble the final context without leaking, burying, or overflowing it](/docs/mlops/llmops/context-and-retrieval/assembling-context-safely).
