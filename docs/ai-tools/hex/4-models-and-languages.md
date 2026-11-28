---
sidebar_position: 4
slug: models-and-languages
title: Models and Languages
description: The full Hex model catalogue with sizes, language coverage, streaming and vocabulary support — plus how to switch, import your own GGUF, and choose a compute backend.
---

# Models and Languages

Hex ships with a catalogue of speech models instead of one fixed engine. They differ in **language coverage**, **download size**, **whether they stream words while you speak**, and **how they accept vocabulary**. Choosing well is mostly about matching those four columns to your work.

![Decision map for choosing a model, next to horizontal bars comparing download sizes from 252 MB to 2.4 GB](/img/hex/model-choice.svg)

## The catalogue

Sizes and language lists below come from `hex model list` on Hex 3.5.2.

| Model id | Name | Size | Languages | Streams | Vocabulary |
|---|---|---|---|---|---|
| `parakeet_unified_en` | Parakeet Unified English | 731 MB | en | ✅ | bias |
| `parakeet_v2` | Parakeet v2 | 729 MB | en | — | bias |
| `parakeet_v3` | Parakeet v3 | 739 MB | 26 European | — | bias |
| `orukeet` | Orukeet | 739 MB | 26 European | — | bias |
| `fluid_speech_pro` | Fluid Speech Pro | 741 MB | 26 European | — | bias |
| `whisper_large_v3_turbo` | Whisper large-v3-turbo | 886 MB | `*`, auto | — | prompt |
| `qwen3_asr06_b` | Qwen3-ASR 0.6B | 850 MB | 31 | — | prompt |
| `qwencleo_asr_1_7b` | QwenCleo-ASR 1.7B | 2.2 GB | ar | — | prompt |
| `ivrit_whisper_large_v3_turbo` | ivrit.ai Whisper large-v3-turbo | 886 MB | he | — | prompt |
| `sense_voice_small` | SenseVoice Small | 252 MB | zh, yue, en, ja, ko | — | none |
| `cohere_transcribe` | Cohere Transcribe | 2.4 GB | 14 | — | none |
| `underdog_bark_3_pro` | Underdog Bark 3.0 Pro | 739 MB | en | — | bias |
| `underdog_bark_3_clean` | Underdog Bark 3.0 Clean | 739 MB | en | — | bias |
| `nemotron_3_5_asr` | Nemotron 3.5 ASR | 751 MB | 28 | ✅ | bias |
| `gigaam_v3` | GigaAM v3 | 273 MB | ru | — | none |
| `nb_whisper_medium` | NB-Whisper Medium | 539 MB | no | — | prompt |
| `kb_whisper_medium` | KB-Whisper Medium | 539 MB | sv | — | prompt |
| `granite_speech_5` | Granite Speech 5.0 | 505 MB | 8 | — | none |

`*` means the model declares broad language coverage and asks you to pick a language; `auto` means it can detect one. Vocabulary modes are explained below.

## The default is a good default

**Parakeet Unified English** is the model Hex downloads first, and for an English-speaking developer it is the right starting point:

- **It streams.** Words appear while you speak (with Labs › Live text), and the paste after release is fast because most of the audio is already transcribed.
- **It is mid-sized.** 731 MB is smaller than Whisper turbo and much smaller than Cohere.
- **It takes bias terms**, so your project names can be taught.

Measured on the test machine (i5-7200U, AMD Radeon R5 M330, Vulkan): **16.5 seconds of speech transcribed in about 2.5 seconds**, including process start and model load. Short clips finished in 1.3–3.1 seconds.

## When to switch

| Your need | Model | Why |
|---|---|---|
| English, live words, low latency | `parakeet_unified_en` | The only English-first streamer besides Nemotron |
| Many languages, one model | `parakeet_v3` or `nemotron_3_5_asr` | 26–28 languages without swapping files |
| Broadest language coverage | `whisper_large_v3_turbo` | Whisper's `*` coverage and language auto-detect |
| Smallest download | `sense_voice_small` (252 MB) | Also covers zh, yue, ja, ko |
| Arabic specifically | `qwencleo_asr_1_7b` | Purpose-built for Arabic |
| Hebrew | `ivrit_whisper_large_v3_turbo` | ivrit.ai's Hebrew tuning |
| Russian | `gigaam_v3` | 273 MB, Russian-only |
| Norwegian / Swedish | `nb_whisper_medium` / `kb_whisper_medium` | National-language tuning |
| Accuracy over speed | `cohere_transcribe` | 2.4 GB, 14 languages, slowest to load |

```bash
hex model install parakeet_v3      # download, verify, and switch
hex model use parakeet_v3          # switch to an already-installed model
hex model use parakeet_v3 --language fr
hex model status                   # installed and checksum-verified?
```

`hex model use` never downloads. `hex model install` downloads and then switches. On Linux and Windows, `hex model install` works while Hex is stopped, which makes it usable from a provisioning script.

### Two models, one shortcut

If you dictate in two languages, enable **Labs › Model switch shortcut** and set `model_switch_hotkey` and `model_switch_other`. The shortcut swaps the dictation model — and its language — and swaps back. It is faster than opening Settings mid-sentence.

Keyboard-driven switching is separate: **`keyboard_model_switching.enabled`** maps a keyboard language to a model, so changing the input language changes the speech model.

## Vocabulary

Vocabulary is one list of names Hex should spell right — people, projects, products — with optional "sounds like" spellings. It is shared across models, but models consume it differently:

| Mode | Models | Behaviour |
|---|---|---|
| **bias** | Parakeet, Underdog Bark, Nemotron | Terms bias the decoder directly; strongest effect, with a term cap |
| **prompt** | Whisper, Qwen3-ASR, ivrit, NB/KB-Whisper | Terms are injected into the prompt; limited by a character budget |
| **none** | SenseVoice, Cohere, GigaAM, Granite | The model ignores the list; replacements and search still use it |

Parakeet reads up to **64 terms**; prompt-based models read as many as their character budget allows. The app tells you when a model reads only part of your list.

```bash
hex vocabulary add "Kit Langton"
hex vocabulary add "Kubernetes" --sounds-like "cooper netties"
hex vocabulary list
hex vocabulary remove "Kubernetes"
```

The `hex vocabulary` commands are documented as macOS-only, but they work on Linux 3.5.2 (verified: add, list, remove). The window's Vocabulary sheet is the cross-platform path.

:::tip Vocabulary beats retyping
If a term comes out wrong twice, stop correcting it in the editor and add it to Vocabulary. One entry fixes every future dictation, in every app.
:::

## Compute backend

Inference runs on **Vulkan** when a usable GPU is present and falls back to the **CPU** otherwise. The choice is automatic, with guard rails:

- A GPU that hangs or fails while transcribing is remembered for its current driver, and Auto uses the CPU on it until the driver changes.
- An integrated GPU too slow to meet streaming deadlines is timed against the CPU once, and Auto keeps the faster one.
- The window itself still needs a Vulkan driver, even when inference is on the CPU.

```bash
hex model devices                  # Vulkan and CPU devices Hex can use
hex model check                    # load and prewarm the model; prints the device
hex settings set transcription_device cpu    # auto | gpu | cpu
```

On the test machine, `hex model devices` listed two Vulkan devices (Intel HD 620, AMD R5 M330) and the CPU, and `hex model check` reported:

```text
ready	AMD Radeon R5 M330 (RADV HAINAN) (vulkan)
```

If a weak discrete GPU is slower than the integrated one, `transcription_device cpu` is often the pragmatic choice for short dictations.

## Bringing your own model

`hex model import` copies a GGUF speech model into Hex after checking its header, leaves the original in place, and prints the id:

```bash
hex model import ~/models/my-parakeet.gguf --name "My Parakeet"
```

The model must be a GGUF built for Hex's `transcribe.cpp` runtime. Importing is the escape hatch for a fine-tune, an internal model, or a language the catalogue does not cover.

## Disk, memory, and idle behaviour

- Models live in `~/.local/share/hex/models/` and are checksum-verified after download.
- Partial downloads are kept: a dropped connection resumes on the next `hex model install`.
- **Labs › Unload idle** frees the model's memory after `labs.unload_idle_minutes` (15 by default); the next dictation reloads it.
- **Labs › Keep microphone open** keeps the mic warm for `labs.keep_microphone_open_seconds` after a dictation, so the next one starts instantly.

:::tip Key takeaway
Start with Parakeet Unified English. Switch only for language coverage or hardware constraints, and prefer `bias` models when vocabulary accuracy matters. Check `hex model devices` before blaming the model for latency.
:::

---

**Next:** [CLI and automation →](./5-cli-and-automation.md) — scripts, JSON replies, transforms, MCP, and the SDK.
