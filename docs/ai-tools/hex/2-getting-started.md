---
sidebar_position: 2
slug: getting-started
title: Getting Started (Install & First Dictation)
description: Install Hex on Linux, macOS, or Windows, download a speech model, fix shortcut conflicts, and verify the whole pipeline before you trust it with real work.
---

# Getting Started (Install & First Dictation)

From nothing to a working dictation loop in about ten minutes — plus the one step the quick-start guides skip: **proving that the shortcut, the model, and the paste path all work on your machine** before you rely on them.

![Animated timeline: the shortcut is pressed, a waveform shows speech, the key is released, the model transcribes, and the sentence is pasted into an editor](/img/hex/hold-to-talk.svg)

:::info Prerequisites
- **Linux:** x86_64 with AVX2 (Intel Haswell / AMD Excavator or newer), or ARM64. X11 or a wlroots-based Wayland compositor. A working Vulkan driver — Hex's window needs one even when inference runs on the CPU. Audio through ALSA, which includes PipeWire via its ALSA compatibility layer.
- **macOS:** macOS 15 or later.
- **Windows:** Windows 10/11 on x64 or ARM64.
- About **1 GB free** for the default model, and a microphone.
:::

## 1. Install

### Linux — user-level installer (recommended)

```bash
curl -fsSL https://anoma.ly/hex/install-linux.sh | sh
```

This installs to `~/.local/bin/hex`, verifies the release signature and checksum against Anomaly's signed manifest, and sets up the desktop entry and the `hex.service` user unit. No `sudo` is needed.

The installer refuses directories that are group- or world-writable. If it stops with `Hex refuses a group- or world-writable directory`, fix the permissions it names:

```bash
chmod 755 ~/.local/bin ~/.local/share/applications ~/.config/systemd/user
mkdir -p ~/.config/autostart && chmod 755 ~/.config/autostart
```

### Linux — Debian package or plain binary

```bash
# Debian/Ubuntu package
curl -fLo /tmp/hex.deb https://anoma.ly/hex/download/linux-x64-deb
sudo apt install /tmp/hex.deb

# or a single binary, x64 (use linux-arm64 on ARM)
curl -fLo ~/.local/bin/hex https://anoma.ly/hex/download/linux-x64
chmod +x ~/.local/bin/hex
```

Package installs update through the package manager; script and binary installs update themselves.

### macOS

```bash
brew install --cask anomalyco/tap/hex
# or download the Apple silicon DMG from https://anoma.ly/hex/
```

### Windows

```powershell
powershell -ExecutionPolicy Bypass -Command "iwr https://anoma.ly/hex/install-windows.ps1 -OutFile install-windows.ps1; ./install-windows.ps1"
```

There is also an x64/ARM64 installer on the [download page](https://anoma.ly/hex/).

### Verify

```bash
hex --version
# hex 3.5.2
```

## 2. Start Hex

```bash
hex start          # open it if needed and wait until it answers
hex status         # what it is doing right now
```

`hex start` is the one command that launches the app; the rest talk to the running instance over an owner-only socket. To open the window instead of just the background process:

```bash
hex app            # open the window, starting Hex if needed
```

Useful lifecycle commands:

| Command | Effect |
|---|---|
| `hex start` | Start in the background and wait for a reply |
| `hex app` | Open the Hex window |
| `hex window show` / `hide` | Show or close the window, keeping Hex running |
| `hex restart` | Quit and reopen |
| `hex quit` | Stop Hex completely |
| `hex launch-at-login on` | Start at login (also available in Settings) |

On Linux the installer writes `~/.config/systemd/user/hex.service` and an autostart entry. If you manage services yourself, `hex service` runs Hex in the foreground as systemd's entry point.

## 3. Install a speech model

The first run has no model, so the listener waits. Install the default:

```bash
hex model install
```

That downloads **Parakeet Unified English** (731 MB), verifies its SHA-256, and switches to it. Progress appears in `hex status`:

```text
Model        Parakeet Unified English (en), not installed; preparing parakeet_unified_en (440 MB)
```

Two behaviours worth knowing:

- **Downloads resume.** If the connection drops, the partial file is kept and the next `hex model install` continues from where it stopped. On a slow link this matters: the same 731 MB took several attempts here at roughly 40 KB/s.
- **`hex model install` can run while Hex is stopped** on Linux and Windows, which is handy for scripted provisioning.

Browse the catalogue before committing:

```bash
hex model list
hex model status          # installed? checksum-verified?
```

## 4. Permissions

Hex needs two things:

| Permission | Why | Where |
|---|---|---|
| **Microphone** | Capture speech | OS privacy settings; on Linux, ALSA access |
| **Accessibility / input monitoring** | See the shortcut and send the paste | macOS Privacy & Security; Linux X11 grabs or the desktop's shortcuts portal |

`hex status` reports both:

```text
Permissions  microphone ready, accessibility ready, model missing
```

On Wayland, paste support depends on the compositor: `wl-copy` from `wl-clipboard` is required, and `wtype` on wlroots compositors and niri.

## 5. The shortcut conflict you will probably hit

Hex's default is **`Alt+Space` held**. On many Linux desktops that chord is already taken — on XFCE it opens the window menu, and Hex reports:

```text
Listener  waiting: Couldn't enable (Alt+Space is already in use by another X11 client: ... GrabKey ...)
```

You have two clean options.

**A. Free `Alt+Space` for Hex** (keeps the documented default). On XFCE:

```bash
xfconf-query -c xfce4-keyboard-shortcuts -p "/xfwm4/custom/<Alt>space" -s ""
xfwm4 --replace &        # reload the window manager's grabs
hex restart
```

The window menu is still available by right-clicking a title bar, so nothing is lost.

**B. Give Hex a different chord**:

```bash
hex settings set dictation_hotkey "control+alt+space"
hex restart
```

Check that the listener actually came up — `waiting:` means the grab failed, `Enabled` means it is live:

```text
Listener     running: Enabled
```

:::caution One grab per chord
Two apps cannot own the same global shortcut. If the listener stays in `waiting`, something else holds the chord; pick another or disable the other app's binding. This is the single most common "Hex does nothing" cause on Linux.
:::

## 6. Prove the pipeline before you trust it

You do not need to speak to test the model. Transcribe any audio file:

```bash
hex transcribe ~/Music/voice-note.wav
```

`hex transcribe` reads WAV, MP3, FLAC, M4A/MP4/MOV, CAF, AIFF, Ogg, and WebM, prints the text, and touches neither History nor the clipboard. It works even while Hex is stopped. If this prints sensible text, capture-independent stages are fine and only the microphone/paste path remains.

Then do one real dictation:

1. Click into a scratch text file in your editor.
2. **Hold `Alt+Space`**, say *"This is a dictation test."*, release.
3. Wait a beat. The sentence should appear at the cursor.
4. Press **`Ctrl+Alt+V`** — the same sentence should paste again.

If step 3 fails, go to [Troubleshooting](/docs/ai-tools/hex/troubleshooting); the failure is almost always the grab (step 5), the microphone selection, or terminal paste.

## 7. Updates and removal

```bash
hex check-for-updates          # ask now; Hex shows what it finds
```

Script installs update themselves through the release service. Package-manager installs update with the package manager.

To remove a script install:

```bash
curl -fsSL https://anoma.ly/hex/install-linux.sh | sh -s -- uninstall
```

## What "done" looks like

```text
$ hex status
Hex 3.5.2 (pid 17231)
Listener     running: Enabled
Capture      idle
Model        Parakeet Unified English (en)
Features     meetings off, release mic while idle off, history week
Permissions  ready
```

:::tip Key takeaway
Install → `hex start` → `hex model install` → **fix the shortcut grab** → `hex transcribe` a file → dictate one sentence. Do those six things in order and you have isolated every layer before you depend on it.
:::

---

**Next:** [The dictation workflow →](./3-dictation-workflow.md) — the three shortcut modes, Paste Last, History, and dictating into a terminal.
