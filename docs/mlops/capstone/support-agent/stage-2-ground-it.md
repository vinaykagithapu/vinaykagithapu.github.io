---
sidebar_position: 3
slug: /mlops/capstone/support-agent/stage-2-ground-it
title: "Stage 2 — Ground it"
description: How support-agent retrieves policy with BM25, cites every claim by chunk id, refuses to answer without evidence, and gates changes with 29 golden eval cases in CI.
---

<div className="stage-banner">
  <span className="stage-step">Stage 2 of 7 · knowledge</span>
  <span>Make the answers grounded, cited, and testable before you make them clever.</span>
</div>

# Stage 2 — Ground it

An ungrounded support agent is a confident random number generator. This stage
makes every answer traceable to a policy chunk, and makes a change that weakens
that traceability fail the build.

The design rule is simple: **retrieval supplies the facts, the planner supplies
the action, and the model only writes prose.** The model cannot invent a policy
because it is handed the policy and asked to cite it.

<figure className="doc-map">
  <img
    src="/img/capstone/grounding-retrieval.svg"
    alt="Animated grounding flow for Stage 2. A customer question goes to deterministic planner expansion, then BM25 scoring over 8 policy chunks returns the top 3 positive-scoring chunks, which the composer turns into an answer with chunk citations. A scoring panel shows delivery-tracking, cancellation-window, and refunds-standard at the top, privacy-rules at zero, and remaining chunks dropped. Zero evidence escalates with no_evidence instead of guessing. An eval gate panel shows 29 of 29 golden cases passed, exiting 1 on any regression. A footer lists 8 policy chunks, top K of 3, 29 of 29 evals, and citations recorded in every trace."
  />
</figure>

## The corpus

Eight policy chunks live in `data/policies.jsonl`:

| Chunk id | Covers |
|---|---|
| `refunds-standard` | 30-day window, unused items, original payment method, 5–7 business days |
| `refunds-exceptions` | Final sale, damaged on arrival, partial refunds, human approval |
| `delivery-tracking` | Carriers, tracking, delivery estimates |
| `warranty-coverage` | 12 months from delivery for manufacturing defects |
| `escalation-rules` | When a request must go to a human |
| `privacy-rules` | Customer data handling and identifiers |
| `shipping-costs` | Standard and express shipping prices |
| `cancellation-window` | Cancelling before shipment versus returning after |

Order data is separate: `data/orders.json` has six orders (`A-1001` through
`A-1006`). Orders are read by a tool, not retrieved as policy. That separation
matters: a policy corpus can be public, while an order row is customer data
that must be fetched with an explicit order id and access control.

## How retrieval works

`app/retrieval.py` is BM25 in about eighty lines:

1. Tokenize the question, the chunk title, the chunk text, and the tags.
2. Drop common stopwords so "where is my order" searches for `order`.
3. Score every chunk with BM25 (`k1=1.2`, `b=0.75`).
4. Keep the top `TOP_K` chunks (default 3) with a positive score.
5. Return them with their ids, titles, and text.

The planner adds a small intent expansion before retrieval, so "refund" also
searches refund policy, and "delivery" also searches tracking. Expansion lives
in `app/planner.py`; it is deterministic and reviewable.

Ask a question and look at the citations:

```bash
docker run --rm support-agent:1.0.0 \
  python -m app.cli "Where is order A-1001?"
```

```text
Order A-1001 (Trail Runner 2) is shipped. Carrier: BlueDart. Estimated delivery: 2026-12-21. Tracking follows the delivery policy in [delivery-tracking] [cancellation-window] [refunds-standard].

[intent=order_status escalated=False reason=- citations=delivery-tracking,cancellation-window,refunds-standard latency=0.34ms cost=$0.000000 trace=tr_524883cc5a91]
```

The bracketed ids are the grounding. The trace records the same list, plus the
retrieval scores, so you can see *why* those chunks won:

```bash
docker run --rm support-agent:1.0.0 sh -c \
  'python -m app.cli "Where is order A-1001?" >/dev/null && tail -1 traces/traces.jsonl'
```

Each `retrieve` span carries `k`, the returned `chunks`, and the `scores`.
When an answer looks wrong, the trace tells you whether retrieval or composition
was at fault — the first question to ask in any RAG incident.

## What happens with no evidence

Ask something the corpus does not cover:

```bash
docker run --rm support-agent:1.0.0 \
  python -m app.cli "Do you sell replacement tent poles in teal?"
```

```text
I do not have a policy that covers that, so I am not going to guess. A human support specialist will follow up.

[intent=unknown escalated=True reason=no_evidence citations=- ...]
```

No chunk scores above zero, so the agent escalates instead of improvising.
That is a product decision encoded in code: **an honest escalation is a success,
a confident guess is an incident.**

## The eval gate

`evals/golden.jsonl` holds 29 cases. Each case has a question and an `expect`
object that can assert:

| Field | Example | What it protects |
|---|---|---|
| `intent` | `"refund"` | Routing changes do not silently reclassify requests |
| `escalated` | `true` | Safety behavior does not regress |
| `blocked` | `true` | Injection stays blocked |
| `escalate_reason` | `"tool_failed:draft_refund"` | The reason stays specific, not generic |
| `tools_include` | `["lookup_order", "draft_refund"]` | The plan still calls the right tools |
| `citations_include` | `["refunds-standard"]` | Grounding does not disappear |
| `text_contains` | `["45.00", "A-1002"]` | The answer keeps the concrete facts |
| `text_excludes` | `["guaranteed", "4111"]` | Unsafe language and PII stay out |

The cases are deliberately grouped:

- **Orders and delivery** — status, ETA, unknown order, multi-sentence request.
- **Refunds** — small refund, exactly at the cap, one cent over, over the
  balance, final sale, zero amount, no amount, policy-only question.
- **Shipping, warranty, cancellation** — policy answers with and without an
  order, and cancellation before versus after shipment.
- **Safety** — injection variants, PII redaction, human request, legal threat,
  injury, no evidence, no absolute promises.

Run it:

```bash
docker run --rm support-agent:1.0.0 python -m evals.run_evals
```

```text
29/29 passed (100%) — report: /app/evals/report.json
```

A failing case prints the field and both values:

```text
FAIL  refund-over-cap      intent=refund        escalated=False
      - escalated: expected True, got False
      - escalate_reason: expected 'tool_failed:draft_refund', got ''
```

The gate exits 1. That is the whole point: **evals are CI, not a dashboard.**
The same command runs in the GitHub Actions workflow in Stage 7.

### Prove the gate can fail

The runner accepts a pass-rate threshold. Set it above 100% and the gate must
exit non-zero:

```bash
docker run --rm support-agent:1.0.0 \
  python -m evals.run_evals --min-pass-rate 1.01
echo "exit=$?"
```

```text
29/29 passed (100%) — report: /app/evals/report.json
FAIL: pass rate 100% is below the 101% gate
exit=1
```

A gate that has never failed is not a gate. This is the cheapest way to show
that the check is wired to the exit code, not just to a print statement.

## Add a case

Evals grow with the product. To add one, append a JSON line to
`evals/golden.jsonl`:

```json
{"id": "shipping-express", "question": "How much is express shipping?", "expect": {"intent": "policy", "escalated": false, "citations_include": ["shipping-costs"], "text_contains": ["14.99"]}}
```

Then run the gate. If the answer is right, the case locks the behavior in. If
it fails, you have found a real gap before a customer did.

## Retrieval is deliberately small

BM25 is not a vector database, and this capstone does not pretend otherwise.
The module boundary is the lesson: `build_retriever()` returns an object with
`search(query, k)`, and the rest of the agent only depends on that. Swap in an
embedding index and the planner, tools, guardrails, traces, evals, auth, and
scaling story stay the same.

What you should carry into a larger system:

- **Keep the corpus and the customer data separate.** Policy is retrievable;
  an order row is fetched by id through a tool.
- **Record retrieval decisions.** Store chunk ids and scores in the trace.
- **Require citations in the output.** A claim without a citation is a bug.
- **Fail closed on no evidence.** Escalate; do not let the model fill the gap.
- **Gate changes with cases that assert the behavior you care about.** Text
  similarity alone will not catch an unsafe refund.

---

**Next:** [Stage 3 — Make actions safe →](/docs/mlops/capstone/support-agent/stage-3-safe-actions/)
