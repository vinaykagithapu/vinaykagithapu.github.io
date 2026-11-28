---
sidebar_position: 5
slug: /ai-tools/hex
title: Hex
description: Hex — free, open-source, local-first voice dictation for macOS, Windows, and Linux. Hold a key, speak, and the words appear at your cursor, transcribed on your own machine.
---

# Hex

**Hex** is local voice dictation: hold a key, say what you mean, let go, and the text appears at the cursor in whatever app is focused. The speech model runs on your computer, so the audio never leaves the machine. It is free, open source under the **MIT license**, written in **Rust**, and built by [Anomaly](https://anoma.ly/) — the team behind [OpenCode](/docs/ai-tools/opencode/what-is-opencode).

If OpenCode is *how you write code by typing*, Hex is *how you stop typing* — for commit messages, standup notes, PR descriptions, terminal commands, and the long explanatory paragraph you would otherwise skip.

![Animated diagram: a microphone feeds a local speech model on the same machine, and the transcript is pasted into the focused app; a crossed-out cloud shows no audio leaves the device](/img/hex/hex-overview.svg)

## At a glance

| Aspect | Detail |
|---|---|
| **What** | Local-first voice dictation with automatic paste |
| **Maker** | Anomaly (the OpenCode team) |
| **License** | MIT, open source, written in Rust |
| **Platforms** | macOS 15+, Windows x64/ARM64, Linux x86_64/ARM64 (beta) |
| **Default shortcut** | `Alt+Space` hold (`Option+Space` on macOS) |
| **Repeat last** | `Ctrl+Alt+V` on Linux and Windows, `Option+Shift+V` on macOS |
| **Speech models** | Parakeet, Whisper, Qwen3-ASR, SenseVoice, Cohere, Nemotron, and more |
| **Where audio goes** | Nowhere — transcription is on-device |
| **Automation** | `hex` CLI with `--json`, a transforms config, an MCP server, and a TypeScript SDK |

## The 30-second version

```bash
# Linux — official user-level installer
curl -fsSL https://anoma.ly/hex/install-linux.sh | sh

# start Hex in the background and check it
hex start
hex status

# download the default model (731 MB, English, streams while you speak)
hex model install
```

Then:

1. Put the cursor in any text field.
2. **Hold `Alt+Space`**, speak a sentence, release.
3. The text is pasted where the cursor was.
4. Press **`Ctrl+Alt+V`** to paste the same transcript again.

That is the whole product loop. Everything else — models, vocabulary, Output steps, History, meetings, scripts — is refinement around those four steps.

:::info Tested for this guide
Ubuntu 26.04 on an X11/XFCE desktop, Intel i5-7200U with an AMD Radeon R5 M330. Hex 3.5.2 installed from the official signed release feed; the default Parakeet Unified English model transcribed 16.5 seconds of speech in about 2.5 seconds. Linux is a **beta** target — the commands below were run on this machine, and platform gaps are called out where they matter.
:::

## Why it belongs in an AI-tools guide

Voice is the fastest input channel you already own, and coding work is full of prose that is slow to type: issue reports, review comments, commit bodies, design notes, prompts for an agent. Hex removes the friction between the thought and the text field.

- **Private by construction** — no account, no upload, no per-minute billing. The model file is downloaded once, then inference is offline.
- **Works in every app** — it pastes at the cursor, so it does not care whether that is an editor, a browser, a terminal, or an agent's prompt box.
- **Programmable** — the CLI exposes dictation, models, history, and settings; `hex.config.ts` runs your own transforms on the transcript before it is pasted.
- **A good companion to agents** — dictate the *intent* into OpenCode or Claude Code instead of typing a paragraph, and keep your hands on the keyboard for the parts that need precision.

## Full guide

- [What is Hex?](/docs/ai-tools/hex/what-is-hex) — the pipeline, the privacy model, and what it is not
- [Getting started](/docs/ai-tools/hex/getting-started) — install per platform, first model, permissions, shortcut conflicts
- [The dictation workflow](/docs/ai-tools/hex/dictation-workflow) — hold, tap, double-tap, paste last, History, terminals
- [Models and languages](/docs/ai-tools/hex/models-and-languages) — how to choose, switch, and import a model
- [CLI and automation](/docs/ai-tools/hex/cli-and-automation) — scripts, JSON, transforms, MCP, SDK
- [Troubleshooting](/docs/ai-tools/hex/troubleshooting) — grabs, downloads, Vulkan, microphones, and paste failures

---

**See also:** [AI Tools overview](/docs/ai-tools) — Hex sits next to [OpenCode](/docs/ai-tools/opencode/what-is-opencode) and [Herdr](/docs/ai-tools/herdr) in the same local-first, open-source family. Use Hex to dictate the prompt, OpenCode to do the work, and Herdr to keep several agents running while you talk.
