---
sidebar_position: 3
slug: dictation-workflow
title: The Dictation Workflow
description: Hold, toggle, and double-tap modes; cancelling; paste behaviour including terminals; Paste Last; History; and driving dictation from the CLI.
---

# The Dictation Workflow

The product is one loop, but the loop has three ways to start it, four ways to finish it, and a clipboard with opinions. This page is the day-to-day map.

![Animated comparison of three shortcut modes: hold while speaking, tap to start and stop, and double-tap to lock hands-free](/img/hex/shortcut-modes.svg)

## Starting and stopping

| Mode | Setting | How it behaves | Best for |
|---|---|---|---|
| **Hold** (default) | `shortcut_mode hold` | Press and keep holding while you speak; release to finish | Short sentences, quick edits |
| **Hold + lock** (default) | `double_tap_lock on` | Double-tap the shortcut to lock recording hands-free; press once to finish | Long paragraphs, pacing around |
| **Toggle** | `shortcut_mode toggle` | Tap once to start, tap again to stop | Desk work where holding a chord is awkward |

There is a **300 ms** threshold between "tap" and "hold": a release before it is a tap (used for the double-tap gesture), and a hold past it is a normal recording. The practical consequence is that a stray tap does nothing rather than sending an empty dictation.

```bash
# switch modes from the CLI
hex settings set shortcut_mode toggle
hex settings set double_tap_lock on
hex restart
```

`double_tap_only` exists for people who want *only* the double-tap gesture to start a recording, never a hold.

## Cancelling

| Situation | Action |
|---|---|
| Toggle mode recording | `Escape` (or your `cancel_hotkey`) discards it |
| Hold mode, shortcut still held | `Escape` after the hold threshold cancels (macOS) |
| Any mode, from a script | `hex dictation cancel` |

Cancelling means nothing is transcribed, pasted, or written to History. A dictation that is already transcribing is allowed to finish.

## What gets pasted, and where

Hex writes the transcript to the clipboard, sends a synthetic paste to the focused app, then **restores your previous clipboard** — so dictating does not clobber what you copied. Two settings change that:

- **`labs.keep_on_clipboard`** leaves the transcript on the clipboard after pasting. Useful when you want to paste the same text into three places.
- **`paste_with_shift`** sends `Ctrl+Shift+V` instead of `Ctrl+V`. Turn it on for apps that ignore synthetic `Ctrl+V` — most terminals, and some Electron apps. On Linux it is a General › Advanced row.

### Dictating into a terminal

Terminals are the special case, because `Ctrl+V` means something else there. You have two options:

1. **Global terminal paste** — `hex settings set paste_with_shift on` while you work in terminals, then turn it off for normal apps.
2. **A dedicated terminal shortcut** — enable **Labs › Terminal paste shortcut**, then set `terminal_paste_hotkey` (for example `alt+shift+space`). That shortcut dictates normally but always pastes with `Ctrl+Shift+V`, while your main shortcut keeps the global setting.

```bash
hex labs on terminal-paste-shortcut
hex settings set terminal_paste_hotkey "alt+shift+space"
hex restart
```

The second option is the one to keep: your main chord stays consistent, and you reach for the terminal chord only when the cursor is in a shell.

## Paste Last

`Ctrl+Alt+V` on Linux and Windows (`Option+Shift+V` on macOS) pastes the **last dictation again** without recording anything. It is the fastest fix for "the paste landed in the wrong window" — click the right field and repeat.

```bash
hex paste-last
```

The transcript survives restarts because it is part of History, not just the clipboard.

## History

Every finished dictation is stored locally for **7 days** by default (`history_retention`), searchable in the app, and available from the CLI even when Hex is stopped.

```bash
hex history                    # recent dictations
hex history --since 3d         # last three days
hex history --since 2026-11-20
hex history clear --yes        # delete everything retained
```

Two Labs features build on it:

- **`history-stats`** sums up words, speaking speed, top apps, how often Output changed the text, and your daily streak.
- **`history_stats_strip`** shows a compact version in the window.

History is the reason a failed paste is not a disaster: the text is already saved, so you can copy it manually or use Paste Last.

## Driving dictation from the CLI

The shortcut is a convenience; the same actions are scriptable:

```bash
hex dictation start            # start and lock, like a double-tap
hex dictation stop             # finish, transcribe, and paste
hex dictation toggle           # start when idle, stop when recording
hex dictation cancel           # throw the recording away
```

Add `--print` to `stop` to get the transcript on stdout instead of pasting it:

```bash
hex dictation start
# ... speak ...
text="$(hex dictation stop --print)"
printf '%s\n' "$text" >> ~/notes/inbox.md
```

`--raw` on `start` or `toggle` skips the Output steps and pastes exactly what the model heard. `stop --print` exits with code 4 and prints nothing when no speech was detected, which makes it safe in a shell pipeline.

:::caution `start --print` is macOS-only
On Linux and Windows, `start` begins a locked recording and `stop --print` returns the text. Plan scripts around that pair rather than a single blocking call.
:::

## Output steps, per app

By default the transcript is pasted as heard. **Settings › Output** adds steps that run before the paste:

| Step | Example |
|---|---|
| Word replacements | "vllm" → "vLLM", "k eight s" → "K8s" |
| Built-in cleanups | spacing, filler words, spoken formatting |
| Your own script | a TypeScript function in `hex.config.ts` |
| OpenCode rewrite | send the transcript through an OpenCode model |

Steps can differ **per application or website**, which is the useful part: a terminal mode that strips punctuation, an email mode that expands signatures, a chat mode that removes fillers. The setting is a JSON document:

```bash
hex settings get dictation_processing.default_mode
hex settings set dictation_processing.default_mode '{"name":"Global","applications":[],"browser_hosts":[],"post":[]}'
```

The app's UI is the safer way to author these; use the CLI to inspect and copy them between machines.

## Speaking habits that raise accuracy

- **Say punctuation, don't mumble it.** Models infer periods and commas from pauses; a deliberate pause at a sentence end works better than a rushed one.
- **Keep sentences short.** Long clauses with nested asides are where every speech model loses the thread.
- **Teach it names.** Add people, projects, and products to **Vocabulary** once; every model that supports bias terms will spell them right.
- **Enable the Labs you actually want** — `spoken-formatting` for "new line" and "open quote", `spoken-symbols` for "underscore" and "hashtag", `filler-words` to drop "um" and "uh".
- **Correct in place.** Fix a word in your editor, then add the name to Vocabulary. The next dictation starts from a better prior.

## Four recipes

**Standup notes.** Open `standup.md`, hold, and narrate three bullets. Use the double-tap lock so you can think between sentences.

**A PR description.** Dictate the *why* into the PR body, then edit the technical details by hand. Prose is the expensive part; the diff speaks for itself.

**A shell command.** Bind a terminal-paste shortcut, dictate `git rebase --interactive main`, and check it before pressing Enter. Never dictate a destructive command without reading it.

**A prompt for an agent.** Dictate the intent into OpenCode — "add a retry with exponential backoff to the upload client, and a test that fails on the third attempt" — then review the plan. Speaking a paragraph is faster than typing it, and the agent does not care how the text arrived.

:::tip Key takeaway
Hold for short, lock for long, `Escape` to abort, `Ctrl+Alt+V` to repeat. In a terminal, use a terminal-paste shortcut instead of fighting `Ctrl+V`. Everything you dictate is already in History, so a bad paste costs seconds, not the thought.
:::

---

**Next:** [Models and languages →](./4-models-and-languages.md) — which 731 MB file to download, and when to switch.
