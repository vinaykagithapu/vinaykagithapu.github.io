---
sidebar_position: 5
slug: cli-and-automation
title: CLI and Automation
description: Drive Hex from scripts with the hex CLI and its versioned JSON replies, transform transcripts with hex.config.ts, and expose meeting notes to agents over MCP.
---

# CLI and Automation

Hex is a GUI app with a **complete command-line control surface**. That is unusual enough to be the reason to choose it: dictation becomes a step in a pipeline, not a feature trapped behind a menu.

![Animated diagram of the hex CLI: commands reach the running app over a private socket, or work directly on models, history, and the hex.config.ts workspace](/img/hex/cli-flow.svg)

## Two kinds of command

| Kind | Examples | Needs Hex running? |
|---|---|---|
| **Control** | `status`, `dictation`, `settings`, `paste-last`, `window`, `vocabulary` | Yes — they drive the running app over an owner-only socket |
| **Offline** | `model list/install/use/transcribe`, `history`, `logs`, `commands`, `mcp`, `transcribe` | No — they work on files and the model store |

`hex start` and `hex restart` are the only control commands that launch the app. Everything else fails fast with **exit code 3** instead of silently starting a second instance.

## Exit codes

| Code | Meaning |
|---|---|
| `0` | Done, or nothing to change |
| `1` | Refused or failed |
| `2` | Usage error |
| `3` | Hex isn't running |

These are stable enough to branch on in shell scripts — `3` in particular lets a script start Hex and retry rather than fail.

## JSON replies

Every command accepts `--json` and returns a **versioned** object. The top-level `version` field lets a script detect a schema change instead of guessing.

```bash
hex status --json | jq '{model: .model.id, listener: .listener.status, mic: .permissions}'
```

A trimmed reply from the test machine:

```json
{
  "version": 4,
  "status": "status",
  "app_version": "3.5.2",
  "pid": 17231,
  "listener": { "running": true, "status": "Enabled" },
  "capture": { "state": "idle", "pending_jobs": 0 },
  "model": {
    "id": "parakeet_unified_en",
    "installed": true,
    "backend": { "kind": "vulkan", "device": "AMD Radeon R5 M330 (RADV HAINAN)" }
  },
  "features": { "meetings": false, "release_microphone_while_idle": false, "history_retention": "week" },
  "permissions": { "ready": true, "microphone": "ready", "accessibility": "ready", "transcription_model": true }
}
```

Other useful JSON commands:

```bash
hex model list --json          # catalogue with sizes, languages, stream and vocabulary support
hex model status --json
hex history --json
hex settings list              # keys, values, and whether each is settable
hex labs list
```

## Recipes

### Dictate into a file

```bash
#!/usr/bin/env bash
set -euo pipefail

hex dictation start
# speak now; press Enter in this terminal to finish
read -r _
text="$(hex dictation stop --print)" || exit 0   # exit 4 = no speech
printf '%s\n' "$text" >> "$HOME/notes/inbox.md"
```

`stop --print` returns the transcript instead of pasting it, and exits `4` with no output when the recording contained no speech — safe for `set -e` pipelines when you handle it.

### Transcribe a folder of recordings

```bash
for f in ~/recordings/*.{wav,mp3,m4a}; do
  [ -e "$f" ] || continue
  printf '## %s\n\n' "$(basename "$f")"
  hex transcribe "$f"
  printf '\n'
done > ~/recordings/transcripts.md
```

This uses no app, no History, and no clipboard: a pure batch transcriber.

### Check that a machine is ready

```bash
if ! hex status --json >/dev/null 2>&1; then
  hex start
fi
hex status --json | jq -e '.model.installed and .permissions.microphone == "ready"'
```

### Provision a fresh machine

```bash
curl -fsSL https://anoma.ly/hex/install-linux.sh | sh
hex model install parakeet_unified_en
hex settings set shortcut_mode hold
hex settings set dictation_hotkey "control+alt+space"
hex launch-at-login on
```

`hex model install` can download while Hex is stopped on Linux and Windows, so this works over SSH before anyone logs into a desktop.

### Shell completions

```bash
hex completions zsh  > ~/.zfunc/_hex
hex completions bash > /etc/bash_completion.d/hex
```

## Transforms: `hex.config.ts`

Output steps can be built in the UI, or written as TypeScript in `~/.config/hex/hex.config.ts`. Hex runs the file in an embedded QuickJS engine (ES2023 modules) and reloads it about a third of a second after any file in the folder changes. A config that fails to load keeps the previous one, and the error appears in Hex.

```bash
hex commands init       # create the folder with hex.d.ts, AGENTS.md, tsconfig.json
hex commands check      # load it as Hex would, and report what registers or why it fails
```

A minimal config:

```ts
import { defineHexConfig } from "@hex/commands"

export default defineHexConfig({
  transformations: {
    "trim-whitespace": {
      name: "Trim whitespace",
      description: "Remove leading and trailing whitespace",
      timeout: 1000,
      transform: (text) => text.trim(),
    },
    "fix-project-names": {
      name: "Fix project names",
      transform: (text) =>
        text
          .replace(/\bv\s*l\s*l\s*m\b/gi, "vLLM")
          .replace(/\bopen code\b/gi, "OpenCode")
          .replace(/\bherd er\b/gi, "Herdr"),
    },
  },
})
```

`transform(text, context)` returns a string or a promise. `context` describes the foreground app and is populated only when known:

```ts
{ application?: string, browserHost?: string, browserUrl?: string,
  windowTitle?: string, source?: "dictation" | "typed-text" }
```

That is what makes app-aware transforms possible:

```ts
transform: (text, context) =>
  context.application === "Terminal" ? text.replace(/[.,;]$/, "") : text
```

### What a transform can use

| Available | Not available |
|---|---|
| Plain JS, `console.log`, timers, `AbortController` | Filesystem, `process`, `require`, `setInterval` |
| `fetch` (http/https, 16 MiB response cap) | Streaming, `FormData`, `Blob` |
| `node:child_process` (`exec`, `execFile`), `node:util` | npm packages |
| Relative imports inside `~/.config/hex` | Dynamic `import()` after load |

The 64 MiB memory limit and the 1–60 second per-transform timeout keep a bad script from taking down dictation. A local model is reachable through `fetch`, which is the common pattern:

```ts
"tidy-with-ollama": {
  name: "Tidy with Ollama",
  timeout: 20000,
  transform: async (text) => {
    const res = await fetch("http://localhost:11434/api/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: "llama3.2",
        prompt: `Fix punctuation and capitalization. Reply with the text only.\n\n${text}`,
        stream: false,
      }),
    })
    if (!res.ok) throw new Error(`Ollama answered ${res.status}`)
    const data: { response: string } = await res.json()
    return data.response.trim()
  },
}
```

### Selecting transforms

A transform exists in the config, but it only runs where you select it. Output modes are stored as JSON on `dictation_processing.default_mode` (global) and `dictation_processing.modes` (per app or site):

```json
{
  "name": "Global",
  "applications": [],
  "browser_hosts": [],
  "replacements": [],
  "transformations": ["trim-whitespace", "fix-project-names"],
  "post_processing": {
    "enabled": false,
    "model": null,
    "prompt": "Rewrite the transcript into clear, natural text while preserving the speaker's intended meaning.",
    "variant": null,
    "deadline_seconds": 30
  }
}
```

`post_processing` is the optional OpenCode rewrite. It is the one step that can send the transcript to a model, so leave `enabled` false if you want a strictly offline pipeline.

## Meetings over MCP

Meeting recording is a Labs feature (`hex labs on meetings`), off by default. When meetings exist, `hex mcp` serves them to agents over **stdio** as a read-only MCP server:

```bash
hex mcp
hex mcp --meetings-dir ~/sync/hex-meetings
```

Point an MCP client at that command and an agent can search transcripts and summaries without any write access. The `--meetings-dir` flag is what makes a mirrored folder on another machine usable.

## The TypeScript SDK

`@kitlangton/hex` wraps the same native inference for your own applications. It is ESM-only, needs Node.js 20.3+, and currently expects you to supply the native command:

```ts
import * as Hex from "@kitlangton/hex"

const transcriber = await Hex.create({
  command: ["/path/to/hex", "service", "--embedded"],
  model: "parakeet_unified_en",
  language: "en",
})

try {
  const result = await transcriber.transcribe(wavBytes)
  console.log(result.transcript, result.durationMs)
} finally {
  await transcriber.close()
}
```

The host application owns recording, microphone permission, and what happens to the text; Hex owns model preparation and inference. Keep the transcriber alive across clips to reuse the loaded model. Cancelling an in-flight `transcribe()` closes that helper by design — create a new transcriber before the next recording.

## A realistic automation

Put the pieces together: a script that turns a spoken standup into a dated note, then hands it to OpenCode.

```bash
#!/usr/bin/env bash
set -euo pipefail

note="$HOME/notes/standup/$(date +%F).md"
hex dictation start
read -r _
body="$(hex dictation stop --print)" || { echo "no speech"; exit 0; }

{
  printf '# Standup %s\n\n' "$(date +%F)"
  printf '%s\n' "$body"
} >> "$note"

opencode run "Summarize today's standup note into three bullets and list any blockers: $(cat "$note")"
```

You spoke for twenty seconds; the note and the agent prompt wrote themselves.

:::tip Key takeaway
Treat `hex` as a Unix tool: `--json` for machines, `--print` for pipelines, exit codes for control flow, and `hex.config.ts` for the text shaping that used to be manual editing. The GUI is optional in every automation.
:::

---

**Next:** [Troubleshooting →](./6-troubleshooting.md) — when the grab fails, the model won't download, or the paste lands nowhere.
