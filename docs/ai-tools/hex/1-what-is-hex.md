---
sidebar_position: 1
slug: what-is-hex
title: What is Hex?
description: How Hex turns speech into text — a four-stage local pipeline, a privacy model with no upload, and the boundaries between dictation, History, Output steps, and meetings.
---

# What is Hex?

Hex is a **dictation layer for the whole desktop**. It listens only while you hold its shortcut, transcribes the audio with a speech model stored on your disk, optionally transforms the text, and pastes the result into the app that has focus. There is no Hex account, no subscription, and no server in the transcription path.

The shortest accurate description: *a local speech-to-text engine with a global hotkey and a clipboard.*

![Animated diagram: microphone audio enters the local model, passes through optional Output steps, is placed on the clipboard, and is pasted at the cursor; History and Paste Last branch off the result](/img/hex/paste-pipeline.svg)

## The four stages

| Stage | What happens | Where it runs |
|---|---|---|
| **1. Capture** | The shortcut opens the microphone; audio is buffered (and streamed to the model when the model supports it) | Your machine, via ALSA on Linux |
| **2. Transcribe** | A GGUF speech model turns audio into text | Your machine, on Vulkan GPU or CPU |
| **3. Transform** | Optional Output steps: replacements, cleanups, your scripts, an OpenCode rewrite | Your machine; the OpenCode rewrite is the one opt-in exception |
| **4. Paste** | The text goes to the clipboard and a synthetic paste lands it at the cursor | Your machine |

Stages 1, 2, and 4 are always local. Stage 3 is empty by default: with no Output steps selected, Hex pastes exactly what the model heard.

## Local-first, precisely

"Local-first" is often used loosely, so here is what it means for Hex:

- **The model is a file on your disk.** `~/.local/share/hex/models/` on Linux. Download it once; after that, dictation works with the network unplugged.
- **Audio is never uploaded.** The only network calls in the normal loop are update checks and the initial model download.
- **History is local.** Dictations are kept for **7 days by default** (`history_retention`), searchable in the app, and clearable with `hex history clear --yes`.
- **The one exception is explicit.** If you add an **OpenCode rewrite** Output step, the transcript is sent to the model configured in OpenCode. That is a feature you turn on per app or site, not a background default.

If you need a fully offline setup, do not add the OpenCode rewrite step. Everything else — models, vocabulary, scripts, History — stays on the machine.

## What Hex is not

- **Not a cloud dictation service.** There is no web dashboard and no account. Compare that with subscription dictation tools that bill per minute and keep your audio.
- **Not a meeting recorder by default.** Meeting capture exists under **Labs**, is off by default, and is a separate pane with its own storage and MCP access.
- **Not an input-method replacement.** It pastes finished text; it does not sit in the keystroke path or change how your keyboard behaves.
- **Not an editor.** Corrections happen in your app, or through Output steps; Hex does not keep a document you edit.
- **Not macOS-only anymore.** macOS is the primary release target; Windows and Linux are betas with a shared product loop but not every platform guarantee. On Linux, X11 and wlroots-based Wayland compositors are the supported session types.

## The pieces you will meet

| Piece | What it is | Where it lives |
|---|---|---|
| **Hex app** | The background process that owns the shortcut, microphone, model, and paste | Started by `hex start`, autostarts at login if enabled |
| **`hex` CLI** | Control surface for the running app plus offline tools | `~/.local/bin/hex` |
| **Model store** | Downloaded GGUF speech models and their checksums | `~/.local/share/hex/models/` |
| **History** | Retained transcripts, 7 days by default | App data, readable with `hex history` |
| **Output steps** | Per-app transformations | Settings › Output, plus `~/.config/hex/hex.config.ts` |
| **Labs** | Opt-in features: meetings, live text, spoken formatting, terminal paste shortcut | Settings › Labs |

## How it compares

| | Hex | OS dictation | Cloud dictation apps |
|---|---|---|---|
| **Audio leaves the device** | No | Usually no | Yes |
| **Works in any app** | Yes, via paste | Varies by OS | Usually |
| **Model choice** | 18+ models, importable GGUF | Fixed | Fixed |
| **Languages** | Per model, from English-only to 31+ | OS-dependent | Usually many |
| **Scriptable** | CLI, JSON, transforms, SDK | No | Rarely |
| **Price** | Free, MIT | Bundled | Subscription |
| **Maturity** | macOS release, Windows/Linux beta | Mature | Mature |

The trade-off is polish, not capability: cloud services tend to have smoother onboarding and better punctuation out of the box, while Hex gives you the model, the data, and the pipeline.

:::tip Key takeaway
Hex is one loop — **hold, speak, release, paste** — wrapped in a local model, an optional transform layer, and a CLI. Understand those four stages and every setting in the app has an obvious place.
:::

---

**Next:** [Getting started →](./2-getting-started.md) — install it, download a model, and get the shortcut to actually grab.
