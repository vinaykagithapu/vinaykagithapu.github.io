---
sidebar_position: 5
title: 4. Gate it
description: Pin the compute budget, record it next to the accuracy, and fail CI when either one moves — including when the committed chart stops matching the committed numbers.
---

# Stage 4 — Gate it

The last stage is small and it is the one that makes the rest an engineering
practice instead of a benchmark.

A normal eval gate asks "is the score still good?". That question is unanswerable
here, because the score is a function of a number the caller chooses. Four loops is
always more accurate than one loop; that is not a regression, it is arithmetic. So
the gate has to hold the budget constant and ask the only question that has a stable
answer:

> At the budget we ship, is the score still good, and is the cost still acceptable?

## The baseline is a pair, not a number

`results/baseline.json` records the pinned loop count next to the numbers:

```json
{
  "pinned_loops": 2,
  "accuracy": 0.75,
  "accuracy_tolerance": 0.05,
  "cost_per_solved_s": 18.6,
  "cost_tolerance": 0.15,
  "items": 24,
  "model": "NVIDIA-Nemotron-Labs-Dory2.0-4B-Q4_K_M.gguf",
  "measured_at": "2026-12-29"
}
```

**Why `k=2` and not `k=1` or NVIDIA's recommendation.** The pin is the cheapest rung
that reaches the best accuracy this hardware can produce, which is not the same
question as which rung a GPU paper recommends:

| `k` | accuracy | cost/solved | verdict |
|---|---|---|---|
| 1 | 54.2% | 13.2 s | cheap, and 12 points worse — rejected |
| **2** | **75.0%** | **18.6 s** | **top measured accuracy at the lowest cost — pinned** |
| 3 | 70.8% | 36.3 s | worse than `k=2` and 1.95× its cost — rejected |
| 4 | 75.0% | 48.0 s | ties `k=2` at 2.58× its cost — rejected |

Two rungs reach 75.0%, so the tie is broken on price, and the price difference is not
subtle: **2.58×**. Nothing here says two loops is the right number for Dory2.0. It
says two loops is the right number for Dory2.0 on this machine — which is exactly the
thing a gate is supposed to encode, and exactly the thing a copied vendor number would
have gotten wrong.

The values come from `results/ladder-summary.json`; `budget.yaml` explains why that
rung was pinned. They are committed, so a change to either one shows up in review as
a change to the claim rather than as a silently different eval run.

## Three checks

`bench/gate.py` fails the build on any of:

| Check | What it catches |
|---|---|
| accuracy at the pinned `k` | a prompt, grader, or quant change that costs correctness |
| cost per solved task at the pinned `k` | a change that makes the same answers slower |
| truncation at the pinned `k` | answers squeezed by `max_tokens` — a silent accuracy cap |

```
gate: pinned budget k=2  (24 items)

  [PASS] accuracy         accuracy at k=2 is 0.750, floor 0.700
  [PASS] cost_per_solved  cost per solved task at k=2 is 18.6s, ceiling 21.4s
  [PASS] truncation       0 answers hit max_tokens at k=2

gate: all checks passed
```

A gate that has never failed is a gate nobody has tested. So the failure path was
exercised by pinning a deliberately unreachable baseline — 0.95 accuracy and 12.0 s
per solved task — and running the same committed measurement against it:

```
gate: pinned budget k=2  (24 items)

  [FAIL] accuracy         accuracy at k=2 is 0.750, floor 0.900
  [FAIL] cost_per_solved  cost per solved task at k=2 is 18.6s, ceiling 13.8s
  [PASS] truncation       0 answers hit max_tokens at k=2

gate: 2 check(s) failed
```

Exit code `1`. Two checks fail independently, which is the point: an accuracy
regression and a cost regression are different failures with different responses, and
a gate that reports them as one number cannot tell you which one you have.

## CI cannot re-run the ladder, and that is the design

A full ladder is **1988 s of measured wall clock — 33 minutes** on two cores, and that
is with 24 items and a 64–96 token cap. GitHub's runners have no GPU
and no patience for that, and re-running it per push would also make results
incomparable as the runner fleet changes. So the job runs against the **committed
measurement**:

```yaml
- name: Budget gate at the pinned loop count
  run: python bench/gate.py --summary results/ladder-summary.json --baseline results/baseline.json

- name: Regenerate the chart from the committed results
  run: python scripts/plot.py --summary results/ladder-summary.json --out results/ladder-chart.svg

- name: Chart must match the numbers it claims to show
  run: git diff --exit-code -- results/ladder-chart.svg
```

That third step is the cheap invariant worth stealing. The chart on the stage 2 page
is generated from `ladder-summary.json`, so if someone edits the numbers and forgets
the picture — or the picture and forgets the numbers — CI fails on a byte diff. A
stale chart is a lie with a fixed cost to prevent.

## What the gate still misses

- **Sample drift.** 24 items is enough to see a large regression and not enough to
  resolve a 2-point one. The tolerance is set accordingly, and a real pipeline would
  grow the set before tightening it.
- **Hardware drift.** Cost is wall-clock seconds on one machine. A runner with a
  different CPU would need its own baseline — which is why the cost check lives in
  the local `make gate` path as much as in CI.
- **Quant drift.** The baseline is Q4_K_M. Swapping quant invalidates it entirely,
  and the file name in `budget.yaml` is there so that swap is visible.

## Checklist

- [x] `k` is pinned in a file and recorded next to the accuracy
- [x] the gate compares like with like, never across budgets
- [x] cost is gated, not just accuracy
- [x] the chart is verified against the numbers it draws
- [x] CI holds no GPU and does not pretend to re-measure
