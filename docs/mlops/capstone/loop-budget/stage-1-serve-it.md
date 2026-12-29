---
sidebar_position: 2
title: 1. Serve it
description: Build a Dory2.0-capable llama.cpp from the pinned fork, pick a quant that fits in 7.7 GB of RAM, and prove one answer comes back on a two-core CPU.
---

# Stage 1 — Serve it

Before any measurement, one question: does this model come back with an answer on
hardware that has no GPU and 7.7 GB of RAM?

Short answer: yes, at a speed that rules out a chat product and permits a
measurement harness. Both halves of that sentence matter, so this stage records
the second one as evidence rather than a caveat.

## The build

Dory 2.0 is not in a llama.cpp release. [`ggml-org/llama.cpp#32766`](https://github.com/ggml-org/llama.cpp/pull/32766)
("Add Dory 2.0 support", 38 files) is still open, so the model card points at a
fork. This project pins the same commit the card uses:

```bash
bash scripts/build_llama.sh
# clone --branch nemotron-academia https://github.com/shan18/llama.cpp
# checkout --detach c7a2009584dce855eb7dece379010e89f1ceb521
# cmake -DLLAMA_BUILD_SERVER=ON -DGGML_NATIVE=ON, CPU only
```

Pinning is not fussiness. The PR moves; a branch name does not pin anything. If the
fork rebases past this commit and the build breaks, the failure is legible because
the SHA is in the script.

Three flags from the model card are deliberately dropped, because the card's
commands target Metal and CUDA:

| Card flag | Why it is not here |
|---|---|
| `-ngl 999` | no GPU to offload to; `-ngl 0` is the CPU build |
| `--flash-attn on` | a GPU kernel concern on this backend |
| `--reasoning on` | not a `llama-server` flag in this build; thinking is a chat-template argument |

That last one is worth knowing before you write a harness: if you copy the card's
command verbatim, the server rejects it. The flags that *do* matter are the two
metadata overrides, and they are the whole model:

```bash
--override-kv "dory2.num_loops=int:2,dory2.recurrent_kv_cache_mode=str:per_loop"
```

`num_loops` is read while the model loads, and `dory2.cpp` validates it against the
recurrence metadata before allocating anything. There is no per-request field, so
this is a *restart*, not a parameter. Stage 3 lives with that.

## The quant

| Format | Size | Fits in 7.7 GB with an OS running? |
|---|---|---|
| BF16 (NVIDIA) | 8.24 GB | no |
| Q8_0 | 4.39 GB | margin too thin |
| **Q4_K_M** | **2.69 GB** | **yes** |
| IQ3_M | 2.11 GB | yes, if the browser stays open |

Those are the published file sizes of each variant. Only **Q4_K_M was downloaded and
run here** — 2,763,124,960 bytes, and every number in this capstone is that file. The
other rows are there so the choice is visible, not to imply four quants were compared.

```bash
bash scripts/fetch_model.sh   # 2.69 GB into ~/src/models
```

Q4_K_M costs accuracy, and that cost is *not* separated from the loop effect in
this project. It is the same quant at all four loop counts, so the differences
between rungs are the loop effect; the absolute numbers are a Q4_K_M CPU number
and are labelled as such everywhere.

## The first answer

```bash
make serve K=2        # llama-server on :8080, two loops
```

```bash
curl -s http://127.0.0.1:8080/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"dory","messages":[{"role":"user","content":"What is 47 + 68? Answer with the number only."}],"max_tokens":32}'
```

```json
{"text": "115", "finish_reason": "stop", "prompt_tokens": 32,
 "completion_tokens": 4, "prompt_per_second": 3.39, "predicted_per_second": 1.01,
 "wall_s": 12.46}
```

That is the whole verdict in one response: the model is correct, and it is slow.
32 prompt tokens went in at **3.39 tok/s of prefill** and 4 output tokens came out at
**1.01 tok/s of decode**, for 12.46 s end to end on a request a GPU would answer
before the TCP handshake finished.

## Two settings that mattered more than the model

**Threads.** The CPU has two physical cores and four logical CPUs. Four threads
forces the scheduler to interleave two compute-bound threads per core, which is
worse than useful here. Measured on one hard item, same seed, `k=4` and `k=1`:

| Threads | k=1 decode | k=4 decode | k=1 wall | k=4 wall |
|---|---|---|---|---|
| 4 | 1.87 t/s | 0.87 t/s | 12.9 s | 31.3 s |
| **2** | **2.59 t/s** | **1.02 t/s** | **11.4 s** | **27.1 s** |

Everything after this stage runs at `-t 2`. The general lesson is not "use fewer
threads"; it is that `nproc` is not a performance setting.

**Page cache.** The first load of the 2.76 GB file took **28.6 s**; the same load
with the file already cached took **3.5 s**. The gap between those two numbers is
the difference between a boot test and a user-visible cold start, and it is why
`bench/server.py` records boot time per rung instead of averaging it away.

Note also that `k=4` is **2.4× slower per request** than `k=1` on the same item —
124 layer visits against 52 is 2.38×, so on a CPU the loop ladder is close to
purely linear. Stage 2 measures whether the accuracy is.

## What this machine cannot do

Recorded here so no later stage has to pretend:

| Feature | Why not |
|---|---|
| Self-speculative decoding | `loop_draft` exists in the vLLM branch only; needs a GPU |
| Per-request loop count | `vllm_xargs.num_loops` is a vLLM field; llama.cpp is load-time |
| 256K context | fits in no RAM here, and would take days to fill |
| Depth distillation | 7T pretraining tokens and NeMo RL; out of scope by orders of magnitude |
| NVIDIA's benchmark numbers | BF16 on H100/B200 with NeMo Evaluator; not comparable to Q4_K_M on two cores |

The claim this project can support is narrower and more useful: *on the hardware
you own, here is what each loop buys and costs, and here is the policy that spends
it well.*

## Checklist

- [x] fork builds on CPU with `-DGGML_NATIVE=ON`
- [x] Q4_K_M loads in 7.7 GB and answers
- [x] `dory2.num_loops` changes depth without changing the file
- [x] the server exposes an OpenAI-compatible endpoint the harness can use
- [x] every unsupported feature is named, not skipped quietly

Next: [measure the ladder](/docs/mlops/capstone/loop-budget/stage-2-measure-the-ladder/).
