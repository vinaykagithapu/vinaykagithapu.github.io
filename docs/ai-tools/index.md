---
sidebar_position: 1
slug: /ai-tools
title: AI Tools
description: A curated guide to AI coding tools — OpenCode, Herdr, DeepSeek Harness, Hex, Cursor, Claude Code, and how to choose the right one for your workflow.
image: /img/social/ai-tools.png
---

import {TrackProgress} from '@site/src/components/Progress';

# AI Tools

AI coding tools have moved from autocomplete to **autonomous agents** that can read your repo, run commands, and ship reviewed pull requests. This section is a practical guide to the AI tools I use and recommend, with a focus on terminal-native, open, and model-flexible options.

<TrackProgress track="ai-tools" label="AI Tools progress" />

<figure className="doc-map">
  <img
    src="/img/ai-tools/ai-tools-overview.svg"
    width="1000"
    height="540"
    loading="eager"
    decoding="async"
    alt="Animated layer map of the AI Tools section: Hex for local dictation, Herdr for agent workspaces, OpenCode, DeepSeek Harness, Claude Code, and Cursor as runtimes, modelmux as the model-access capstone, and the models underneath."
  />
</figure>

## At a glance

| Tool | Type | Best for | Open source | Models |
|------|------|----------|-------------|--------|
| **OpenCode** | Terminal coding agent | Complex multi-file changes, builds, tests, deploys | ✅ | Any (Anthropic, OpenAI, Google, OpenRouter, local…) |
| **Herdr** | Agent workspace manager | Running several agents in parallel, durable sessions, SSH/remote work | ✅ | N/A — it hosts any agent |
| **DeepSeek Harness** | Agent harness / runtime | Swappable models and tools, auditable runs, CI and SDK automation | ✅ | DeepSeek, Anthropic, OpenAI, Gemini, any compatible gateway |
| **Hex** | Local voice dictation | Speaking into any app: prompts, notes, PRs, terminal commands | ✅ | On-device speech models (Parakeet, Whisper, Qwen3-ASR, …) |
| **Cursor** | AI code editor | In-editor AI chat, autocomplete, multi-file edits | ❌ | Claude, GPT-4, etc. |
| **Claude Code** | Terminal coding agent | Terminal-native agentic coding with Claude | ❌ | Claude (Anthropic) |

## OpenCode

**OpenCode** is a free, open-source AI coding agent that runs in your terminal. It's the tool I reach for when I need an agent that can plan, edit files across the repo, run builds and tests, open PRs, and hand me a reviewable diff — without vendor lock-in.

- **Why OpenCode?** → [Why OpenCode?](/docs/ai-tools/opencode/why-opencode)
- **Install & first session** → [Getting started](/docs/ai-tools/opencode/getting-started)
- **Full OpenCode guide** → [OpenCode docs](/docs/ai-tools/opencode/what-is-opencode)

OpenCode turns your terminal into a workshop where AI does the labor and you make the calls.

## Herdr

**Herdr** is an open-source (Apache-2.0) terminal workspace manager built for AI coding agents — tmux rebuilt for a world of parallel agents. It keeps panes alive across detach and SSH drops, detects each agent, and rolls `working` / `blocked` / `done` states into a sidebar so you know which project needs you. It is the runtime *around* your agents, not another agent.

- **What it is** → [What is Herdr?](/docs/ai-tools/herdr/what-is-herdr)
- **Install & first session** → [Getting started](/docs/ai-tools/herdr/getting-started)
- **Run agents in parallel** → [End-to-end walkthrough](/docs/ai-tools/herdr/workflow-walkthrough)
- **Full Herdr guide** → [Herdr docs](/docs/ai-tools/herdr)

## DeepSeek Harness

**DeepSeek Harness** (`dsh`) is DeepSeek's open-source (MIT) **agent harness** — the runtime around a model. Its rule is literal: *everything is a plugin*, including the model adapter, the tool registry, the session log, the sandbox, and the agent loop itself. You run it as a desktop app, a local web UI, a headless CI command, or from Python, and you can point it at DeepSeek or any compatible gateway.

- **What it is** → [What is DeepSeek Harness?](/docs/ai-tools/deepseek-harness/what-is-dsh)
- **Install & first task** → [Getting started](/docs/ai-tools/deepseek-harness/getting-started)
- **Fix a repo end to end** → [Walkthrough](/docs/ai-tools/deepseek-harness/workflow-walkthrough)
- **Full DeepSeek Harness guide** → [DeepSeek Harness docs](/docs/ai-tools/deepseek-harness)

## Hex

**Hex** is free, open-source (MIT) **local voice dictation** from Anomaly, the OpenCode team. Hold a shortcut, speak, and the text is pasted at your cursor in whatever app has focus — transcribed by a model running on your own machine, with no account and no upload. It works in editors, browsers, chat, and terminals, keeps a local History, and exposes a CLI with JSON replies plus a TypeScript transform pipeline.

- **What it is** → [What is Hex?](/docs/ai-tools/hex/what-is-hex)
- **Install & first dictation** → [Getting started](/docs/ai-tools/hex/getting-started)
- **The daily loop** → [Dictation workflow](/docs/ai-tools/hex/dictation-workflow)
- **Full Hex guide** → [Hex docs](/docs/ai-tools/hex)

Hex is the input layer of an AI workflow: dictate the intent into OpenCode or Claude Code, then let the agent do the typing that needs precision.

## Cursor

**Cursor** is an AI-native code editor (a fork of VS Code) that brings AI chat, autocomplete, and multi-file editing directly into the editor. It's a great choice when you want AI pair-programming inside a familiar IDE with a graphical interface.

- Best for: in-editor refactoring, autocomplete, and AI chat while you browse files
- Models: Claude, GPT-4, and others
- Not open source; subscription-based

## Claude Code

**Claude Code** is Anthropic's terminal-native coding agent. It's built around Claude and works over the command line, making it a strong alternative to OpenCode when you prefer Anthropic's models and a terminal-first agent workflow.

- Best for: terminal-native agentic coding with Claude models
- Models: Claude (Anthropic)
- Not open source

## How to choose

| If you want… | Start with |
|--------------|------------|
| Open source, any model, full repo agency | **OpenCode** |
| Several agents at once, durable sessions, remote/SSH work | **Herdr** |
| A swappable model/tool/loop runtime with auditable runs and CI automation | **DeepSeek Harness** |
| Dictate text into any app, privately, without a subscription | **Hex** |
| AI inside a visual IDE/editor | **Cursor** |
| A terminal agent powered by Claude | **Claude Code** |

OpenCode, Cursor, and Claude Code all write, edit, and run code. OpenCode is the fully open-source, model-agnostic one — the default recommendation on this site. Herdr is the complement: put OpenCode, Claude Code, and Codex side by side in one persistent, agent-aware workspace. DeepSeek Harness goes one level deeper: it exposes the harness itself, so you can change the tools, the loop, the log, and the sandbox without forking anything. Hex covers the input side: it turns speech into text locally, so the prompt, the issue, or the standup note arrives without typing.

## Capstone

The AI Tools capstone is **`modelmux`**, an OpenAI-compatible model gateway
for agents in the shared
[`vinaykagithapu/capstones`](https://github.com/vinaykagithapu/capstones)
repository. It gives agents stable aliases such as `coding` and `fast`, then
enforces hashed API keys with alias scopes, ordered provider fallbacks, a
per-provider circuit breaker, integer-cent daily budgets with atomic
reservations, a deterministic response cache, SSE streaming, and prompt-hash
traces — without storing prompt text. The other track projects live in
[MLOps](/docs/mlops/capstone/), [DevOps](/docs/devops/capstone/), and
[Security](/docs/security/capstone/).

[Open the AI Tools capstones →](/docs/ai-tools/capstone/) ·
[Run modelmux →](/docs/ai-tools/capstone/modelmux/)

---

> **Next:** Pick a tool above, or dive into the full [OpenCode guide](/docs/ai-tools/opencode/what-is-opencode), the [Herdr guide](/docs/ai-tools/herdr), the [DeepSeek Harness guide](/docs/ai-tools/deepseek-harness), or the [Hex guide](/docs/ai-tools/hex).
