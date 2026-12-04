---
sidebar_position: 1
slug: why-agents-are-hard-to-observe
title: Why Agents Are Hard to Observe
description: Why a transcript is not observability, what gets lost between the model call and the API call, and the join key that makes an agent reconstructable.
---

# Why Agents Are Hard to Observe

The customer says something strange happened. The answer was wrong, or the refund was late, or the agent promised something it should not have.

You open the chat transcript. You see what the customer saw. You do not see:

- which prompt version ran,
- which documents were retrieved,
- what the tool returned,
- which guardrail allowed the action,
- how many times the model retried,
- whether a second worker handled the same request.

That is not an observability problem you can fix by scrolling harder. The evidence was never recorded.

![Three records of one request: what the user saw, what the model saw, and what the system did. They live in different places and do not line up unless a trace ID joins them.](/img/mlops/observability-gap.svg)

## Traditional monitoring assumes a fixed path

A web request handler does roughly the same thing every time. A database query returns rows or an error. A dashboard of latency, error rate, and throughput tells you most of what you need.

An agent does not have a fixed path.

```text
turn 1: classify → no tools → answer
turn 2: classify → retrieve → answer
turn 3: classify → retrieve → tool A → tool B → answer
turn 4: classify → tool C fails → retry → tool C fails → escalate
```

Each turn is a different program, assembled at runtime. The number of steps varies. The tools vary. The cost varies. Two requests with the same input can take different paths and produce different answers.

That means:

| Assumption | Reality for an agent |
|---|---|
| One request, one code path | The path is chosen per turn |
| Errors are exceptions | Errors are sometimes valid outputs |
| Latency is in the service | Latency is spread across models and tools |
| Success is HTTP 200 | Success is a judgment about content |
| Logs describe the handler | Logs must describe a decision |

## The four gaps

### 1. The context gap

The model's behavior depends on what was in the prompt. If you do not store the prompt, the retrieved passages, and the tool results, you cannot explain the answer.

A transcript shows the conversation. It does not show the system prompt, the retrieved chunk that contradicted it, or the stale order row the tool returned.

### 2. The causality gap

Logs record events. They do not record why one event followed another.

```text
INFO tool_call issue_refund order_1042
INFO tool_call issue_refund order_1042
```

Two lines. Was the second a retry, a second customer request, or a bug? Without a parent span and an idempotency key, the log cannot tell you.

### 3. The sampling gap

You cannot store every full prompt and response forever. Cost and privacy force sampling.

But uniform sampling destroys the evidence you need most. The interesting traces are rare, and rare events are the ones uniform sampling drops.

Sample by outcome, not only by volume: keep every error, every refusal, every escalated action, every guardrail block, and every high-value write.

### 4. The semantics gap

A `200 OK` from a tool means the call completed. It does not mean the call was correct.

The refund endpoint returned 200 because it refunded the wrong order. The retrieval endpoint returned 200 with a passage from a deprecated policy. The model returned 200 with a confident, unsupported claim.

Observability for agents has to record **meaning**, not just status.

## What "observable" means for an agent

An agent is observable when you can answer these questions from stored evidence, without reproducing the bug:

| Question | Evidence needed |
|---|---|
| What did the customer ask? | Input text, channel, session |
| What did the model see? | Prompt version, full context, tool definitions |
| What did it decide? | Tool proposals, arguments, stop reason |
| Why was it allowed? | Policy checks, approvals, guardrail results |
| What actually ran? | Spans, tool calls, retries, versions |
| What did it cost? | Tokens, model, cache hits, latency |
| What did the user get? | Final output, citations, redactions |
| Was it correct? | Eval case, score, human label |

If any row is missing, you have a partial story. Partial stories turn into guesses, and guesses turn into "let's just add a better prompt."

## The unit of observability is the turn, not the request

A web request maps cleanly to one trace. A conversation turn may include several model calls and tool calls, and a conversation may span many turns.

Record at three levels:

```text
conversation  ──  session, customer, channel, long-term state
   └── turn   ──  one user message and the full agent loop
        └── span  ──  one model call, retrieval, tool call, guardrail
```

The **turn** is usually the right unit for debugging: it contains the full loop from input to output, and it is small enough to replay.

The **conversation** is the right unit for understanding drift: did the agent get worse after turn four? Did earlier context poison later answers?

## The join key

Every record needs a shared identifier.

```text
trace_id = 8f2c...    # one turn
span_id  = a41b...    # one step inside the turn
case_id  = eval-1042  # the eval case that covers this scenario
```

With a `trace_id`, you can gather:

- the chat transcript entry,
- the prompt and context snapshot,
- every span in the turn,
- the tool calls and their results,
- the guardrail decisions,
- the metrics emitted for that turn,
- the eval case that would have caught it.

Without it, you have four systems that each know a different third of the story.

## What to instrument first

Do not start with a vendor. Start with the questions you cannot answer today.

| Symptom | First instrumentation |
|---|---|
| "The answer was wrong and we don't know why" | Store prompt version and retrieved passage IDs per turn |
| "It did something we didn't expect" | Log tool proposals before execution, with the decision |
| "It's slow sometimes" | Span every model and tool call with latency |
| "It costs too much" | Token and cache metrics per turn and per customer |
| "We can't reproduce it" | Full input, context, and seed for a sample of turns |
| "We didn't notice for a week" | Alert on outcome metrics, not only errors |

Instrument the question, then choose the tool. The tool is the easy part.

## Common misconceptions

| Misconception | Reality |
|---|---|
| "The transcript is our log" | It shows output, not the decision |
| "We log every API call" | You log calls, not the reasons for them |
| "Tracing is for microservices" | An agent loop is a distributed system inside one process |
| "We'll add observability later" | Retrofitting trace context is far harder than adding it now |
| "Sampling saves money" | Uniform sampling hides exactly the failures you need |
| "A 200 means it worked" | A 200 means it ran |

## The cost of not observing

The expensive failures are not the ones that throw. They are:

- a policy answer that cites an expired document,
- a refund that is technically allowed but commercially wrong,
- an agent that silently escalates 40% of conversations,
- a prompt change that improves the average and breaks one vulnerable segment,
- a duplicate write nobody notices until finance reconciles.

None of these appear in a stack trace. All of them appear in a well-instrumented trace.

## Lab: write down what you cannot answer

1. Pick one recent bad agent interaction.
2. Write the question you most wanted to answer.
3. List the evidence you would need.
4. Mark which evidence you actually have today.
5. Identify the first missing piece.
6. Decide where it should be recorded: log event, span attribute, metric, or eval case.
7. Instrument only that one piece.
8. Reproduce the question and confirm you can now answer it.

Repeat weekly. Observability is a practice, not a purchase.

## Checklist

- [ ] I can list the prompt version, context, tool calls, and guardrails for a given turn.
- [ ] Every turn has a trace ID shared by logs, spans, and metrics.
- [ ] Tool proposals are logged before execution, with the decision.
- [ ] A 200 response is not treated as evidence of correctness.
- [ ] Sampling keeps all errors, refusals, escalations, and writes.
- [ ] Token, cost, and latency are recorded per turn.
- [ ] Live traces link to eval cases.
- [ ] I can answer "why did this happen?" without reproducing it.

Next: [record the right events, with the right structure](/docs/mlops/llmops/observability-and-tracing/structured-logs-events-and-spans).
