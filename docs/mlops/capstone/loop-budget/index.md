---
sidebar_position: 1
slug: /mlops/capstone/loop-budget
sidebar_label: Start here
title: The compute-budget capstone
description: Run NVIDIA's Dory2.0 4B looped model on a two-core CPU, measure what each loop count buys and costs, route requests between two warm tiers, and gate CI on a pinned compute budget.
---

# The compute-budget capstone

Every other project on this site treats the model as fixed and the infrastructure
as variable. This one inverts that. The model's accuracy is a function of a number
you pass it, so the interesting engineering is *choosing that number*, measuring
what it cost, and making a regression in it fail a build.

The model is [Dory2.0 4B](https://research.nvidia.com/labs/nemotron/dory2.0/), a
looped language model from NVIDIA's Nemotron Labs. A shared 24-layer recurrent
block runs `k` times per token, `k ∈ {1,2,3,4}`, from a single checkpoint.

<figure className="doc-map">
  <img
    src="/img/capstone/loop-budget-ladder.svg"
    alt="Animated diagram of Dory2.0: a 14-layer input block runs once, a shared 24-layer recurrent block runs k times, and a 14-layer output block runs once, giving effective depth 28 plus 24k — 52 layer visits at one loop and 124 at four. Each loop re-adds the input block output and receives a loop conditioning vector built from progress and budget. An adaptive-delta update moves the state only partway toward each loop's revision. A ladder panel shows the four budgets, and a callout lists what looping does not change: parameter count, weight memory, and the model file."
  />
</figure>

Read it in one minute:

- **Depth is a request parameter.** `D_eff(k) = 28 + 24k`. One checkpoint, four
  compute budgets, no extra parameters.
- **The gain is front-loaded.** Most of the accuracy move comes from the second
  loop; NVIDIA's own recommendation is to start at two.
- **The cost curve belongs to the harness, not the model.** On a GPU the extra loops
  pay for themselves by shortening the answer. Here the answers were already 2–6
  tokens, so cost per solved task rose 1.41× at two loops instead of falling — measured,
  in stage 2.
- **The knob is load-time in llama.cpp.** Changing `k` means restarting the server,
  so "routing" here means choosing between warm processes.
- **On a CPU, the trade is worse than on an H100.** That disagreement is the
  finding, not a bug.

## What this project is

Four stages, each one an artifact you can run:

| Stage | Question | You end up with |
|---|---|---|
| [1. Serve it](/docs/mlops/capstone/loop-budget/stage-1-serve-it/) | Can a 2016 laptop CPU run a looped 4B model at all? | a pinned build, a quant that fits, one verified answer |
| [2. Measure the ladder](/docs/mlops/capstone/loop-budget/stage-2-measure-the-ladder/) | What does each loop count buy and cost? | accuracy, throughput, cost per solved task, peak RSS |
| [3. Route by budget](/docs/mlops/capstone/loop-budget/stage-3-route-by-budget/) | Which policy spends loops best? | four policies compared on the same items |
| [4. Gate it](/docs/mlops/capstone/loop-budget/stage-4-gate-it/) | How does a budget regression fail a build? | a CI job that holds `k` constant |

Everything lives in
[`vinaykagithapu/capstones/mlops/capstone/loop-budget`](https://github.com/vinaykagithapu/capstones/tree/main/mlops/capstone/loop-budget),
next to `support-agent`.

## The one idea worth taking away

A model whose accuracy is a function of compute breaks a hidden assumption in most
eval pipelines: that "the model's score" is a property of the model. Here the score
belongs to the pair *(checkpoint, budget)*.

That has three consequences, and each one is a stage of this capstone:

1. **An eval result without a budget is not a result.** `results/baseline.json`
   records the pinned loop count next to the accuracy, and
   [`bench/gate.py`](https://github.com/vinaykagithapu/capstones/blob/main/mlops/capstone/loop-budget/bench/gate.py)
   refuses to compare across budgets.
2. **The cheapest budget that clears the bar beats the best budget.** Stage 3 is
   entirely about which policy finds it.
3. **Your hardware changes the answer.** A loop that is nearly free on a GPU is the
   most expensive thing you can do on two CPU cores, because decode is
   bandwidth-bound and looping adds layer visits without adding bytes to read.

## What was measured, and where

| Evidence | File |
|---|---|
| The loop ladder, per item | `results/ladder.jsonl` |
| The loop ladder, per loop count | `results/ladder-summary.csv` |
| KV cache modes, peak RSS | `results/kv-probe.jsonl` |
| Four routing policies | `results/routing.json` |
| The gate's baseline | `results/baseline.json` |
| Signed-off platform | [`ENVIRONMENT.md`](https://github.com/vinaykagithapu/capstones/blob/main/ENVIRONMENT.md) |

The chart on the stage 2 page is generated *from* those files by
`scripts/plot.py`, and CI fails if the committed chart stops matching the
committed numbers.

## What this project does not claim

- It does not reproduce NVIDIA's benchmark numbers. Those are BF16 on H100 and B200
  with a 13-benchmark harness; this is Q4_K_M on a laptop CPU with 24 items.
- It does not benchmark Dory2.0. It benchmarks *operating* Dory2.0 on hardware you
  actually own.
- It cannot test self-speculative decoding (vLLM only), per-request loop counts
  (vLLM only), or 256K contexts (no RAM, no patience). Those are named in stage 1
  and left there.
