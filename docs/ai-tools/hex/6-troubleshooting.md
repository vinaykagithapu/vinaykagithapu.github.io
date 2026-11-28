---
sidebar_position: 6
slug: troubleshooting
title: Troubleshooting
description: "Fix the failures that actually happen with Hex on Linux and the other platforms: shortcut grabs, model downloads, Vulkan, microphones, and paste targets."
---

# Troubleshooting

Most Hex failures are one of five things: **the shortcut was never grabbed**, **there is no model**, **the microphone is wrong**, **the paste chord is wrong for the app**, or **the GPU/Vulkan stack is unhappy**. Work down this list in order — it is roughly the order in which the pipeline can break.

Start with the one command that names the broken stage:

```bash
hex status
```

```text
Hex 3.5.2 (pid 37972)
Listener     running: Enabled
Capture      idle
Model        Parakeet Unified English (en)
Features     meetings off, release mic while idle off, history week
Permissions  ready
Window       closed
```

`Listener waiting:` means no dictation can start. `Model ... not installed` means capture is refused. `Permissions` names the missing capability.

## 1. The shortcut does nothing

**Symptom:** holding `Alt+Space` has no effect, or `hex status` shows:

```text
Listener     waiting: Couldn't enable (Alt+Space is already in use by another X11 client: X11 error X11Error { error_kind: Access, ... request_name: Some("GrabKey") })
```

**Cause:** a global shortcut is exclusive. Another X11 client already owns that chord — on XFCE, `Alt+Space` opens the window menu by default.

**Fix A — free the chord.** On XFCE:

```bash
xfconf-query -c xfce4-keyboard-shortcuts -p "/xfwm4/custom/<Alt>space" -s ""
xfwm4 --replace &
hex restart
```

On other desktops, find the binding in the keyboard settings and clear it. The window menu is still available by right-clicking a title bar.

**Fix B — move Hex.**

```bash
hex settings set dictation_hotkey "control+alt+space"
hex restart
hex status | grep Listener
```

`Listener running: Enabled` is the only success state. `waiting:` means try another chord.

**Related causes:**

- **A modifier-only shortcut** that the desktop reserves (for example `Super` alone) will also fail. Prefer a modifier plus a letter or space.
- **Two dictation shortcuts** configured to the same chord. Check `second_dictation_hotkey` and `terminal_paste_hotkey`.
- **Wayland:** Hex needs the desktop's shortcuts portal or a supported wlroots compositor. On unsupported compositors the grab silently stays unregistered; run `hex status` and prefer X11 or a wlroots session.

## 2. `hex: Hex is not running` (exit code 3)

Control commands do not launch the app. Start it:

```bash
hex start
hex status
```

If `hex start` fails on Linux, check the user unit:

```bash
systemctl --user status hex.service
journalctl --user -u hex.service -n 50 --no-pager
```

Over SSH or from a cron job there is no desktop session, so there is no display, no microphone, and no focused window to paste into. Export the session environment explicitly if you must poke a running desktop instance:

```bash
export DISPLAY=:0
export XDG_RUNTIME_DIR=/run/user/$(id -u)
export DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$(id -u)/bus
hex status
```

## 3. The model will not download

**Symptom:** `Couldn't reach huggingface.co: the connection failed (timeout: receive body)`.

The download is resumable. Hex keeps the partial file and continues on the next attempt:

```bash
hex model status          # installed and verified?
hex model install         # resume
hex model cancel          # stop a download or load in progress
```

Check the partial file while it runs:

```bash
ls -lh ~/.local/share/hex/models/*.partial
```

Things that help on a bad link:

- **Retry in a loop** rather than babysitting it. Each attempt resumes from the current byte count.
- **Try a smaller model.** `sense_voice_small` is 252 MB versus 731 MB for the default.
- **Check the proxy.** Hex honours the system proxy; if `huggingface.co` resolves but the CDN does not, the download will stall mid-file. A mirror or VPN is the usual fix.
- **Free disk space.** The default model needs about 1 GB including the partial file.

Once downloaded, the checksum is verified. `hex model status` prints `installed  verified` only when it matches.

## 4. Hex will not start, or the window is blank

On Linux, Hex needs **Vulkan** even when inference runs on the CPU. The loader alone is not enough — you need an ICD for a real or software GPU.

```bash
ls /usr/share/vulkan/icd.d/
hex model devices
```

- **No ICD files:** install a driver (`mesa-vulkan-drivers` on Debian/Ubuntu) or the vendor driver.
- **Old CPU:** x86_64 needs AVX2 (Haswell / Excavator or newer). Hex shows a message and quits on older chips.
- **Hybrid graphics:** the wrong GPU may be selected. `hex model check` prints the device it loaded on; force CPU inference with `hex settings set transcription_device cpu` to isolate a GPU problem.
- **Software rendering:** Mesa's `lavapipe` works for the window, but inference will be slow. Treat it as a diagnostic, not a daily setup.

## 5. It records silence, or the wrong microphone

```bash
hex devices                                # ALSA capture devices Hex can see
hex settings get microphone
hex settings set microphone "HDA Intel PCH, ALC3227 Analog"
```

Notes:

- **PipeWire is supported through ALSA compatibility.** If `hex devices` is empty, the ALSA plugin layer is missing, not Hex.
- **Bluetooth headsets** switch profiles when the mic opens. `avoid_bluetooth_microphone` is on by default; keep it on unless you specifically want the headset mic.
- **`release_microphone_while_idle`** frees the mic between dictations. If another app grabs it in that gap, the next dictation can fail — turn the setting off while debugging.
- **Muted hardware switch** or a laptop mic-mute key will produce a silent WAV that transcribes to nothing. Check `Capture` in `hex status` and the system input meter.

## 6. The text is transcribed but not pasted

The transcript is in History even when the paste fails, so nothing is lost. Check in this order:

1. **Is the target a terminal?** Terminals use `Ctrl+Shift+V`. Either turn on `paste_with_shift`, or bind a terminal-paste shortcut:

   ```bash
   hex labs on terminal-paste-shortcut
   hex settings set terminal_paste_hotkey "alt+shift+space"
   ```

2. **Does the app block synthetic input?** Password fields, secure-input fields, some remote-desktop clients, and a few Electron apps ignore synthetic paste. Use Paste Last after clicking a normal field, or copy from History.
3. **Wayland clipboard:** install `wl-clipboard` (`wl-copy`), and `wtype` on wlroots compositors and niri.
4. **Clipboard restore races:** Hex restores your previous clipboard after pasting. If a clipboard manager grabs the transcript first, the paste can land stale. `labs.keep_on_clipboard` avoids the restore entirely.
5. **Focus moved:** the paste goes to whatever had focus at the end of the dictation. Click the field first, dictate, and do not switch windows mid-sentence.

```bash
hex paste-last       # retry the last transcript at the current focus
hex history          # find the text if the paste is truly lost
```

## 7. It is slow, or words lag behind

- **Check the backend:** `hex model check` names the device. A weak discrete GPU can be slower than the integrated one; try `transcription_device cpu` and compare.
- **Streaming models feel faster.** Parakeet Unified and Nemotron stream while you speak; the others transcribe after release, so the wait is more visible.
- **First dictation after launch pays model load.** Keep the app running, or turn off Labs › Unload idle.
- **Long dictations are bounded by memory, not patience.** Very long holds are better split into sentences; the double-tap lock makes that natural.
- **Watch the logs** for fallback messages:

  ```bash
  hex logs -n 200
  hex logs --process -n 200
  ```

  `live.ndjson` is the event log; `--process` shows Rust and native diagnostics.

## 8. The words are wrong

| Problem | Fix |
|---|---|
| Names and products misspelled | Add them to **Vocabulary**; prefer a `bias` model |
| Punctuation missing or odd | Speak sentence ends with a deliberate pause; try a different model |
| Fillers everywhere | Labs › Filler words |
| "new line" pasted literally | Labs › Spoken formatting |
| "underscore" not turned into `_` | Labs › Spoken symbols |
| Wrong language | `hex model use <id> --language <code>` or a language-specific model |
| Consistent replacement needed | Output step, not vocabulary: "vllm" → "vLLM" |

## 9. History is empty

- **Retention:** the default is one week (`history_retention week`). Older entries are gone by design.
- **`hex history`** works while Hex is stopped and shows what is retained; `hex history --since 3d` narrows it.
- **Stats** are a separate Labs feature: `hex labs on history-stats`.
- **`hex history clear --yes`** deletes everything. There is no undo.

## 10. Collecting a useful bug report

```bash
hex --version
hex status --json > hex-status.json
hex logs -n 200 > hex-logs.txt
hex logs --process -n 200 > hex-process.log
```

Include the desktop session type (`echo $XDG_SESSION_TYPE`), the distribution, and whether the listener was `Enabled`. For a download failure, add the error text from `hex model status` and the size of the `.partial` file.

:::tip Key takeaway
`hex status` localises almost every problem: `Listener waiting` is a shortcut grab, `Model not installed` is a download, `Permissions` is the OS, and a transcript with no paste is a clipboard or terminal issue. Fix the named stage instead of reinstalling.
:::

---

**Back to:** [Hex overview](/docs/ai-tools/hex) · [AI Tools](/docs/ai-tools)
