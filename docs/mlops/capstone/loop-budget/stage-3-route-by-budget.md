---
sidebar_position: 4
title: 3. Route by budget
description: Four routing policies on the same eval set — cheap tier always, a static rule, escalation, expensive tier always — with the memory cost of a second warm tier measured rather than assumed.
---

# Stage 3 — Route by budget

If accuracy is a function of a number, someone has to choose that number on every
request. That is a routing problem, and it has the usual routing shape: a cheap
signal at the edge, an expensive resource behind it.

The unusual constraint here is that **the loop count is fixed at load time**. In
this llama.cpp build `dory2.num_loops` is read while the model loads, so a "tier" is
a process, and routing is process selection. (vLLM's branch has
`vllm_xargs.num_loops` per request; that path needs a GPU.)

<figure className="doc-map">
  <img
    src="/img/capstone/loop-budget-routing.svg"
    alt="Animated routing diagram: a client posts a chat completion, the policy classifies the prompt in microseconds, and the request goes to a warm tier at one loop or two loops. Escalation sends everything to one loop first, runs a structural check on the answer — empty, hedged, truncated, or missing a requested number — and re-asks at two loops only when the check fails. Both tiers mmap the same gguf file, so the kernel keeps one copy of the weights and a second tier costs its KV cache and buffers. A lower panel compares four policies and what each one pays."
  />
</figure>

## Two facts that decide the design

**1. Two processes, one copy of the weights.** `llama-server` mmaps the `.gguf`.
Start a second tier over the same file and the kernel serves both from the same page
cache. The second tier costs its KV cache and its own buffers, not another 2.69 GB.
That is what makes an elastic router possible at all in 7.7 GB — and it is measured
by `scripts/measure_tiers.sh` rather than asserted here.

Measured with `scripts/measure_tiers.sh` at `ctx 2048`, `-t 2`, one request served by
each tier before anything is torn down:

| | RSS | of which **file** (shareable) | of which **anonymous** (private) |
|---|---|---|---|
| tier `k=1` | 3183 MB | 2643 MB | 540 MB |
| tier `k=2` | 3083 MB | 2506 MB | 577 MB |

**The second tier cost 519 MB of available memory.** Not 2.7 GB — 0.5 GB. The naive
sum of the two RSS values is 6.3 GB, which is why the number people quote from `ps`
is roughly double the truth: 2.5 GB of each process is the same mmapped `.gguf`,
counted once in each process and stored once in the page cache.

That is the mechanism that makes an elastic router possible in 7.7 GB, and it is also
where the margin went. The first attempt at this stage ran the two tiers at `ctx 4096`
and the kernel **OOM-killed one of them**:

```
Out of memory: Killed process 314350 (llama-server)
  total-vm:7007260kB, anon-rss:2369928kB, file-rss:8kB
```

`anon-rss: 2.4 GB, file-rss: 8 kB` is the tell: under swap pressure the file-backed
pages had been dropped, so the process was carrying its working set in private memory
and there was nothing left to share or reclaim. Two tiers fit in 7.7 GB, but not with
2× the context *and* a box that is already swapping. Stage 3 therefore runs at
`ctx 2048`, and that is a real trade: routing costs you context length.

**2. Two tiers, two cores.** The memory is shared; the CPU is not. Two servers on
two physical cores contend, so a request that lands on the busy tier waits. The
threads-per-tier setting is the knob that trades throughput against p95, and it is
set to 2+2 in `app/tiers.py` for exactly that reason.

## The policy

`app/policy.py` is deliberately boring: regex markers on the prompt, then a
structural check on the answer. No classifier model, because a classifier would cost
a model call on the same two cores it is trying to save.

```python
HARD_MARKERS = (r"\bhow many\b", r"\d+\s*[+\-*/^%]\s*\d+", r"\bpercent\b|%",
                r"\bsequence\b", r"\bsql\b", r"\bcomplexity\b", r"```", ...)

def decide(strategy, prompt, cheap=1, expensive=2):
    if strategy == "floor":    return cheap      # cheapest tier, always
    if strategy == "ceiling":  return expensive  # most expensive tier, always
    if strategy == "rule":     return expensive if classify(prompt) == "hard" else cheap
    return cheap                                 # escalate starts cheap

def needs_escalation(prompt, answer, truncated):
    if truncated or not answer.strip():                      return True
    if any(h in answer.lower() for h in HEDGES):             return True
    if wants_a_number(prompt) and not has_a_digit(answer):   return True
    return False
```

Four policies, because each one pays somewhere different:

| Policy | What it spends | What it bets |
|---|---|---|
| `floor` | the cheap tier, every request | the cheap answer is usually right |
| `rule` | up front, on the classifier | the prompt reveals the difficulty |
| `escalate` | the cheap tier, plus the expensive one when the check fails | bad answers are structurally detectable |
| `ceiling` | the expensive tier, every request | accuracy is worth any latency |

The two fixed policies are named `floor` and `ceiling` rather than after a loop count,
and the harness prints them with the tier they actually used — `always1`, `always2` —
so a run on different tiers cannot be mislabelled in a table.

## The comparison

Same 24 items, same checkpoint, same graders, same two tiers — only the policy
changes.

**How these numbers were produced, stated up front.** The live comparison needs both
tiers warm for the length of a 96-request run, and on this host that could not be
sustained: the second attempt ran for over an hour with the `k=2` tier's prefill
degraded to **0.02 tokens/second** before `httpx` gave up. The host has 3.4 GB of the
desktop already in swap, `ulimit -l` is 8 MB so the weights cannot be pinned, and two
tiers plus a browser do not fit. So the table below is a **replay**: the same policy
code (`app/policy.py`), applied to the per-item wall times and answers already
measured at each tier in `results/ladder.jsonl`. Every item is the same item it was in
stage 2; the only thing not re-measured is the several-microsecond policy decision
itself. The replay re-grades all 96 outcomes and reports **96/96 verdicts matching the
committed measurement**, so it cannot quietly disagree with stage 2.

The proxy itself is not a replay. `make router` + `make smoke` brings both tiers up and
asserts against the running service — **7 of 7 checks pass**, including that an easy
prompt is served by `k=1` and a reasoning-shaped one by `k=2`. `/stats` from that run
is real measured traffic:

```json
{"strategy":"rule","tiers":[
  {"loops":1,"boot_s":3.7,"served":1,"p95_s":4.671,"mean_s":4.671,"peak_rss_mb":3184.1},
  {"loops":2,"boot_s":10.9,"served":1,"p95_s":62.174,"mean_s":62.174,"peak_rss_mb":3042.9}]}
```

That `62.174 s` for the first request to the dear tier is worth reading twice: it is
the cold first inference on a box that had already pushed its page cache out, and it is
about three times the `k=2` mean from the ladder. Warm tiers are only warm if the
machine can keep them warm, and on 7.7 GB with a desktop open, it cannot always.

| Policy | solved | accuracy | mean `k` | escalations | mean latency | p95 | cost/solved |
|---|---|---|---|---|---|---|---|
| `always1` (floor) | 13/24 | 54.2% | 1.00 | 0 | 7.2 s | 9.4 s | 13.2 s |
| `escalate` | 13/24 | 54.2% | 1.00 | **0** | 7.2 s | 9.4 s | 13.2 s |
| **`rule`** | **18/24** | **75.0%** | **1.79** | 0 | **9.8 s** | **15.7 s** | **13.0 s** |
| `always2` (ceiling) | 18/24 | 75.0% | 2.00 | 0 | 14.0 s | 33.2 s | 18.6 s |

`rule` reaches the ceiling's accuracy at **30% less wall clock** and a **p95 of 15.7 s
against 33.2 s**, and it has the lowest cost per solved task of any policy — lower than
`always1`, which solves five fewer items.

## Reading the comparison

**The classifier is not clever, but the question is easier than expected.** `rule` sends
19 of 24 prompts to the dear tier and 5 to the cheap one; `mean k = 1.79` is exactly
that. The five it sends cheap are `code-05` (a git question) and the three
instruction-following items, plus `code-01`.

**And that is the uncomfortable part: `rule`'s win here is half luck.** Its one
misclassification is `code-01`, sent cheap and answered wrong (4 instead of 3). It
costs nothing only because `code-01` is *also* wrong at `k=2` — the one item in the
whole set that a dearer tier does not fix. On a set where a misclassified item were
solved at `k=2`, this same policy would lose accuracy with no way to notice. A 24-item
set cannot tell you whether the classifier is good; it can only show you that its
mistake was cheap in this instance.

**`escalate` collapses to `always1`, and that is the real finding of this stage.** It
decided to re-ask **zero** times out of 24. Not because the check is broken, but
because every wrong answer at `k=1` is a confident, well-formed number — the exact
shape the check is designed to look for. The policy that was supposed to buy safety
cheaply bought nothing at all.

**The honest conclusion is not "route" or "don't route".** It is that the routing
signal, not the routing budget, is the thing you have to get right: `rule` pays off
when difficulty is visible in the prompt, and any safety net built on the *answer's
shape* fails against a model that lies fluently in the format you asked for.

## Run it

```bash
make router                  # the proxy on :8099, tiers k=1 and k=2
make smoke                   # live assertions, not prints
curl -s localhost:8099/v1/chat/completions -H 'Content-Type: application/json' \
  -d '{"model":"dory","messages":[{"role":"user","content":"What is 47 + 68?"}]}' | jq '.loops_used, .latency_s'
```

Every response carries `loops_used`, `escalated`, and `latency_s`, so a caller can
audit the routing decision without reading logs. `/stats` aggregates per tier and
`/metrics` exports Prometheus counters and per-tier p95.

## What a router cannot fix

Escalation can only rescue answers whose failure is *visible in their shape*: empty,
hedged, truncated, or missing a number that was asked for. A confident wrong answer
looks exactly like a confident right one, and no structural check separates them.

Here is every `k=1` failure, with what the structural check made of it:

| Item | `k=1` answer | Has a digit? | Escalate? |
|---|---|---|---|
| arith-05 `7²−3³` | `151` | yes | no |
| arith-07 `(18+6)/3` | `21` | yes | no |
| arith-08 `9×8−14` | `50` | yes | no |
| word-01 discount + tax | `22.80` | yes | no |
| word-02 speed | `144` | yes | no |
| word-03 workers/day | `3` | yes | no |
| word-04 two pipes | `5` | yes | no |
| word-06 12% of x | `120` | yes | no |
| word-07 fourth number | `30` | yes | no |
| word-08 pages left | `280` | yes | no |
| code-01 `split('a')` | `4` | yes | no |

**Zero of eleven.** The check asks "was a number requested, and did a number come
back?" — and the model always returns a number. It is wrong 46% of the time at one
loop and never once looks like it.

This is why the capstone does not recommend the escalation pattern for this model. The
pattern works when failure has a shape: a refusal, a truncation, an empty response, a
hedge. Against a 4B model that emits `151` for `7²−3³` with total confidence, it is a
cost with no coverage. Anything that actually catches these has to look at the *answer's
content* — self-consistency across samples, a verifier, a logprob threshold — and every
one of those costs another forward pass, which puts you back where you started: spend
it on the dear tier instead.

That gap is the honest limit of this stage: on this model, at these latencies, the
cheap check saw nothing at all — 0 of 11 failures — so it saved 0% and bought 0
points of accuracy. It is not that it was expensive to be safe here. It is that it was
paid for and was not safe.

Next: [gate it](/docs/mlops/capstone/loop-budget/stage-4-gate-it/).
