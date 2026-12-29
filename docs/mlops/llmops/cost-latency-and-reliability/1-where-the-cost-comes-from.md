---
sidebar_position: 1
slug: where-the-cost-comes-from
title: Where the Cost Comes From
description: How tokens, context growth, retries, tool results, and model choice combine into the cost of one agent turn, and why cost per resolved turn is the only number that matters.
---

# Where the Cost Comes From

An agent's bill is not one number. It is the sum of every model call, every retried call, every retrieved passage, and every tool result you fed back into the context.

Most teams look at the price per token and stop there. That is the least interesting part of the problem.

![One support-agent turn priced end to end: system prompt and tool definitions, conversation history, retrieved passages, tool results, model output, and retry overhead. Retries are the largest single share at 30%.](/img/mlops/cost-anatomy.svg)

## The four prices

Every provider prices at least these separately:

| Price | What it covers | Typical relative cost |
|---|---|---|
| **Input tokens** | Prompt, context, tool results | Baseline |
| **Cached input tokens** | A stable prefix reused across calls | Often a fraction of input |
| **Output tokens** | Generated text and tool-call JSON | Several times input |
| **Tool or API calls** | Your own infrastructure | Varies |

Two consequences follow immediately:

1. **Output is expensive.** A verbose answer, a chatty tool call, or a long chain of thought costs more than the same information in the input.
2. **Caching is asymmetric.** A cached prefix is cheap; a changed prefix is not. One character of drift resets the discount for the whole block.

The exact ratios change with vendors and over time. The shape does not.

## One turn, decomposed

Take a single `support-agent` turn: "Where is order #1042?"

| Component | Tokens | Why it is there |
|---|---|---|
| System prompt | 900 | Persona, rules, output format |
| Tool definitions | 1,200 | Five tools with schemas |
| Conversation history | 600 | Earlier turns |
| Retrieved passages | 800 | Policy sections |
| Tool result | 400 | Order status |
| Model output | 120 | The answer |
| **Second model call (retry)** | **2,400** | Re-prompt after a tool error |

The first call reads about 3,900 tokens to produce 120. The retry reads the same context again. The retry is not a rounding error; it is a second full turn.

This is the most common surprise in agent economics: **the model call is the unit of cost, not the user request.**

## The five multipliers

### 1. Retries

A failed tool call usually triggers another model call with the entire context. If your retry rate is 12%, you are paying for roughly 1.12 turns per turn, and the retried ones are the expensive ones because they carry error text and extra tool results.

Retries are also where duplicate writes live, so the reliability fix and the cost fix are the same fix.

### 2. History growth

Every turn resends the conversation. In a long thread, turn twelve can cost three times turn one without any change in the question.

| Turn | Approx. input tokens | Cost index |
|---|---|---|
| 1 | 1,800 | 1.0× |
| 4 | 3,100 | 1.7× |
| 8 | 4,900 | 2.7× |
| 12 | 6,800 | 3.8× |

Summarize or truncate history deliberately. "Keep the last ten messages" is a policy; make it an explicit one.

### 3. Cache misses

Cached prefixes are cheap. Anything that changes the prefix invalidates the cache:

- a timestamp in the system prompt,
- tool definitions ordered differently per request,
- a user name interpolated into the system message,
- a per-request nonce.

Put volatile data in the **suffix**, after the stable prefix. This one change often cuts input cost more than switching models.

### 4. Model choice

A frontier model answering "where is my order?" is margin loss. A small model handling a multi-step dispute is a quality loss.

Routing by difficulty (Module 6, page 4) is the highest-leverage cost lever that does not degrade quality, because most support turns are simple.

### 5. Verbose tools and results

A tool that returns the whole database row costs tokens and leaks data. Return the fields the task needs.

```json
{
  "order_id": "order_1042",
  "status": "delivered",
  "delivered_at": "2026-11-02",
  "total_cents": 8499,
  "refundable": true
}
```

That is 40 tokens. The full row with customer profile, line items, and payment metadata is 600.

## Cost per turn versus cost per resolved turn

```text
cost_per_turn          = total_cost / turns
cost_per_resolved_turn = total_cost / turns_with_outcome("resolved")
```

The first rewards cheap failure. The second rewards actually helping.

Consider two configurations:

| Config | Cost per turn | Resolve rate | Cost per resolved turn |
|---|---|---|---|
| A | $0.010 | 70% | $0.0143 |
| B | $0.014 | 88% | $0.0159 |

A looks cheaper until you count the repeat contacts that failures generate. Add the human cost of a repeated conversation and B usually wins.

Report both, but make decisions with the second.

## Where the budget goes

A useful way to set targets: start from a unit-economics ceiling.

```text
revenue per resolved conversation   $0.60
target agent cost share             10%
cost per resolved conversation      $0.06
average turns per conversation      2.4
target cost per resolved turn       $0.025
```

Now every design decision has a number to beat. "Should we use the large model for this segment?" becomes "does it fit in $0.025 per resolved turn?"

## Cost is a product constraint, not an ops detail

| Decision | Cost consequence |
|---|---|
| Retrieve 3 passages instead of 10 | Lower input, better precision |
| Stream output | Same cost, better perceived latency |
| Summarize history at turn 6 | Lower input on later turns |
| Return minimal tool results | Lower input, smaller leak surface |
| Route simple intents to a small model | Large savings, needs measurement |
| Cache the stable prefix | Large savings, needs discipline |
| Cap retries at one | Bounds the tail |

None of these are infrastructure chores. They change the product's economics and, often, its quality.

## The tail is the bill

Means lie. A small number of turns dominate spend.

| Percentile | Cost per turn |
|---|---|
| p50 | $0.006 |
| p95 | $0.021 |
| p99 | $0.084 |

The p99 turns are usually long threads, repeated retries, or a tool returning a huge payload. Find them by grouping cost by `trace_id` and sorting descending.

```text
SELECT trace_id, sum(cost_usd) AS cost
FROM spans
WHERE ts > now() - interval '1 day'
GROUP BY trace_id
ORDER BY cost DESC
LIMIT 50
```

Read the top fifty. They usually share one cause.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Optimizing price per token only | Misses retries and growth | Price the whole turn |
| No cost attribution | Cannot find the tail | Cost per span and trace |
| Timestamp in system prompt | Cache never hits | Move volatile data to the suffix |
| Full database rows in tool results | Tokens and leaks | Return task fields |
| Unbounded history | Cost grows with thread length | Summarize or truncate |
| Frontier model for everything | Margin loss | Route by difficulty |
| Cost per turn as the target | Rewards cheap failure | Cost per resolved turn |
| No budget per segment | Surprise at invoice | Set a ceiling per conversation |

## Lab: price one turn

1. Pick a real `support-agent` turn.
2. List every model call, including retries.
3. For each, record input, cached input, and output tokens.
4. Add tool infrastructure cost.
5. Compute the total.
6. Compute cost per resolved turn for the last week.
7. Find the top ten traces by cost and read them.
8. Identify the single largest driver.
9. Change one thing: shrink a tool result, summarize history, or move a volatile field out of the prefix.
10. Re-measure and record the delta.

## Checklist

- [ ] I can price a single turn end to end.
- [ ] Retries are counted as full turns.
- [ ] History growth is measured per turn number.
- [ ] The prompt prefix is stable and byte-identical.
- [ ] Volatile data lives after the stable prefix.
- [ ] Tool results contain only the fields the task needs.
- [ ] Model choice is matched to difficulty.
- [ ] Cost is attributed per trace and per customer.
- [ ] Cost per resolved turn is the headline metric.
- [ ] There is a per-conversation budget.

Next: [treat latency as a budget you spend across steps](/docs/mlops/llmops/cost-latency-and-reliability/latency-is-a-budget).

:::tip See this measured
[The compute-budget capstone](/docs/mlops/capstone/loop-budget/) takes "model
choice is matched to difficulty" and makes the model itself the choice: NVIDIA's
Dory2.0 4B runs a shared block 1–4 times per token, so accuracy and cost per solved
task both move with a number you pick per request.
:::
