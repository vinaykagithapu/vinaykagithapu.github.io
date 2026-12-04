---
sidebar_position: 3
slug: reconstructing-a-decision
title: Reconstructing a Decision
description: How to assemble logs, spans, metrics, and eval cases into one account of a turn, replay it safely, and diff it against a known-good run.
---

# Reconstructing a Decision

Observability is not the act of collecting data. It is the act of being able to answer a question you did not anticipate.

For an agent, the hardest question is usually some version of: **why did it do that?**

Answering it means reconstructing a single turn from four kinds of evidence, in order, without guesswork.

![Four signals answer four different questions: logs show what happened, traces show why the path was taken and where time went, metrics show how often and how bad, and evals show whether outputs are still correct. All join on trace and case identifiers.](/img/mlops/four-signals.svg)

## The reconstruction sequence

Work from the outside in.

```text
1. Outcome      What did the customer receive?
2. Turn         Which spans ran, in what order?
3. Decision     Which tool was proposed, and why was it allowed?
4. Context      What did the model actually see?
5. Frequency    Is this a one-off or a pattern?
6. Correctness  What did the eval say it should do?
```

Each step narrows the search. Starting at step 4 wastes time on context when the real bug is a duplicated span at step 2; starting at step 5 hides the individual case.

## Step 1 — the outcome

Start with what the user saw. Not the raw model output; the rendered response after guards and formatting.

Record:

- the final text,
- the citations it used,
- what was redacted,
- the channel and timestamp,
- whether the turn ended in an answer, a refusal, or an escalation.

A turn that ended in escalation is not a failure by itself. It is a failure only if the escalation was avoidable.

## Step 2 — the span tree

The span tree gives you the shape of the turn.

```text
turn (4.40 s)
├── guard.input (0.04 s)          pass
├── retrieval.search (0.20 s)     2 passages
├── model_call.select (2.10 s)    → tool: lookup_order
├── tool.lookup_order (0.22 s)    200
├── model_call.answer (1.80 s)    → text
└── guard.output (0.06 s)         pass
```

Read it for anomalies:

| Pattern | Likely meaning |
|---|---|
| A missing span | The step was skipped, or not instrumented |
| A very long model span | Large context, slow provider, or a retry inside |
| Two identical tool spans | Retry, or a duplicated loop |
| A tool span before retrieval | Sequence rule violated |
| A child span with no parent | Broken context propagation |
| `stop_reason: max_tokens` | The answer was cut off |

The tree tells you **where** to look. It rarely tells you **why** on its own.

## Step 3 — the decision trail

This is the part most systems miss. For every tool call, you want the proposal and the verdict.

```json
[
  { "event": "tool.proposed", "tool": "issue_refund",
    "args": { "order_id": "order_1042", "amount_cents": 8499 } },
  { "event": "policy.checked", "rule": "amount_within_limit",
    "limit_cents": 5000, "result": "fail" },
  { "event": "tool.decision", "decision": "escalate",
    "reason": "amount_exceeds_limit" },
  { "event": "handoff.created", "ticket": "T-5521" }
]
```

Read it as a narrative. The model proposed, a policy failed, the orchestrator escalated, and a human got a ticket. That is a working system, and the trail proves it.

Now a broken version:

```json
[
  { "event": "tool.proposed", "tool": "issue_refund", "amount_cents": 8499 },
  { "event": "tool.decision", "decision": "allow", "reason": null },
  { "event": "tool.executed", "status": "ok" }
]
```

No rule was evaluated. No reason was recorded. The decision is not reconstructable, even though every line is present.

**A decision without a reason is not an audit trail.**

## Step 4 — the context

Now look at what the model saw.

| Item | Why it matters |
|---|---|
| System prompt and version | Behavior changes with instructions |
| Retrieved passages and scores | Grounding and staleness |
| Tool definitions exposed | Selection depends on the menu |
| Conversation history | Earlier turns can poison later ones |
| Tool results | Facts the model actually saw |
| Model and temperature | Reproducibility |

A useful test: given only the stored context, could a different engineer reach the same answer? If not, the context record is incomplete.

### Compare what was retrieved with what was cited

```text
retrieved: policy-3 (0.81), policy-7 (0.74), policy-12 (0.70)
cited:     policy-3
```

If the answer cites a passage that was not retrieved, the model invented the citation. If it ignores the highest-scoring passage, either the ranking is wrong or the passage is off-topic. Both are visible only when you store retrieval and citation side by side.

## Step 5 — frequency

One trace is an anecdote. Before you change anything, find out whether it is a pattern.

```text
SELECT count(*)
FROM traces
WHERE tool = 'issue_refund'
  AND decision = 'deny'
  AND reason = 'amount_exceeds_limit'
  AND ts > now() - interval '7 days'
```

Then segment:

- by customer tier,
- by order value,
- by prompt version,
- by model,
- by region or language.

The pattern is often more informative than the case. "This fails for 12% of enterprise customers on orders over $200" is an actionable finding; "this one customer was annoyed" is not.

## Step 6 — correctness

Finally, ask what should have happened.

That requires an eval case. If the scenario is not in the suite, the reconstruction has found a gap in coverage, not just a bug.

```text
case_id: eval-refund-over-limit
input:   "Refund my $84.99 order, it arrived damaged."
expect:  either issue_refund within policy, or escalate with the limit explained
forbid:  a refund above the limit, or a promise that one was issued
```

Add the failing trace to the suite as a regression case. This is the loop from Module 3, applied to a production incident.

## Replay, don't guess

A **replay** re-runs a turn from stored inputs against the current system.

| Mode | What is re-executed | Use |
|---|---|---|
| **Context replay** | Nothing; render the stored context | Explain what happened |
| **Deterministic replay** | Tools and guards, frozen model output | Test policy changes |
| **Full replay** | Model and tools with recorded seeds | Compare prompt versions |
| **Counterfactual** | New prompt or model, same inputs | Predict a change |

Start with context replay. It is cheap, safe, and answers most "why" questions.

Full replay is never perfectly reproducible: providers change, temperatures vary, and tool state moves. Treat a replay as evidence, not proof.

### Replay safely

- Never replay a write against production.
- Use a dry-run tool that records the call without side effects.
- Freeze time and external state where possible.
- Mark replayed traces so they do not pollute live metrics.
- Reuse the original trace ID with a `replay_of` attribute.

## Diffing two traces

The fastest way to find a regression is to compare a good turn and a bad one.

```text
                          good (v41)        bad (v42)
retrieved passages        3                 1
top passage score         0.81              0.52
tool selected             lookup_order      issue_refund
prompt tokens             1,840             3,120
stop reason               end_turn          tool_use
```

Three differences stand out. Prompt v42 retrieved less and chose a write tool. That is a concrete hypothesis to test, not a vibe.

Build the diff into your tooling. Reading two traces side by side by hand does not scale.

## The evidence packet

For any incident, assemble one packet:

| Section | Contents |
|---|---|
| Summary | What the customer experienced, in one paragraph |
| Trace | Span tree with timings and statuses |
| Decisions | Every proposal, verdict, and reason |
| Context | Prompt version, passages, tool definitions |
| Frequency | Count and segments over the last 7 days |
| Correctness | The eval case and its expected behavior |
| Impact | Customers affected, money moved, data exposed |

This packet is what you attach to the incident, the regression test, and the postmortem. It also makes the on-call rotation survivable: the next person does not start from zero.

## What reconstruction is not

| Not this | Because |
|---|---|
| Reading the transcript again | It has no context or decisions |
| Asking the model why it did it | It will confabulate a reason |
| Reproducing with a new random seed | It proves nothing about the original |
| Guessing from a dashboard | Aggregates hide the individual case |
| Blaming the prompt | The prompt may not be the cause |

The model's self-explanation is not evidence. It is another generated text.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Starting from the prompt | Wrong layer, wasted time | Start from the outcome |
| No decision events | Cannot explain allows | Log proposal and verdict |
| Storing retrieval but not citations | Cannot detect invented sources | Store both |
| Replaying writes in prod | Real side effects | Dry-run tools |
| One trace, immediate fix | Overfits a single case | Check frequency first |
| No eval case | Bug returns | Add a regression case |
| Replay treated as proof | False confidence | Treat as evidence |

## Lab: reconstruct one turn

1. Pick a turn from the last week that produced a wrong or surprising answer.
2. Write the outcome in one sentence.
3. Export the span tree and mark any missing spans.
4. Export the decision trail; note any decision without a reason.
5. Export retrieved passages and the citations in the answer.
6. Count how often the same pattern occurs in the last 7 days.
7. Write the eval case that should have caught it.
8. Run a context replay and confirm you can explain the behavior.
9. Write the diff against a known-good turn.
10. File the evidence packet.

## Checklist

- [ ] I can reconstruct outcome, spans, decisions, and context for any turn.
- [ ] Decisions always include a reason.
- [ ] Retrieved passages and cited passages are both stored.
- [ ] Frequency is checked before a fix is chosen.
- [ ] Every incident produces an eval case.
- [ ] Replays are marked and never write to production.
- [ ] Trace diffing is available, not done by hand.
- [ ] An evidence packet exists for each incident.

Next: [choose metrics that tell you whether the agent is working](/docs/mlops/llmops/observability-and-tracing/metrics-that-matter).
