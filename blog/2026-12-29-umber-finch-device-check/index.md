---
slug: umber-finch-device-check
title: "Umber Finch: What Claude Desktop Scanned, How It Left the Machine, and How It Was Fixed"
description: A diagram-by-diagram teardown of the Claude Desktop device check — the encrypted module, the server-held key, the 136 fields, the sealed upload, the shared-host problem, the evidence that forced a fix, and what the fix leaves open.
authors: [vinay]
tags: [security, anthropic, ai]
---

On 27 December 2026, a developer posting as [WildVariable](https://x.com/WildVariable01/status/2137028909870858703) published a numbered list of things Claude Desktop had asked their computer. It ran past a hundred entries. A few of them were ordinary application telemetry. One was the machine's TPM endorsement public key. One was whether port 7890 was listening, a port proxies commonly use. One was a five-second count of keyboard and mouse events inside the Claude window.

Within two days Anthropic had shipped a build without the module, published a [help-center note](https://support.claude.com/en/articles/19289096-removing-a-fraud-prevention-test-from-claude), and promised to delete the data. The reversal is not the interesting part. The design that made the reversal necessary is: **a 255 KB encrypted program inside the app, a key that only Anthropic's servers could send, and a report sealed so the person who owned the machine could not read what left it.**

<!-- truncate -->

This post takes that design apart in the order it happened, one diagram per question:

1. **What was on the disk** — the artifact and why its shape is the issue.
2. **How it was switched on** — the flag, the grant, the key.
3. **What it asked for** — the fields, the clusters, the three details that matter.
4. **How the data left** — the readable half and the sealed half.
5. **Who else is in the report** — the shared-host problem, which is the part most coverage skipped.
6. **How outsiders proved it** — the diff, the capture, the published script.
7. **How it was fixed** — the three builds, verified by grep.
8. **What good would have looked like** — four rules and four questions.

:::info On sources and on the word "collected"
Three things are load-bearing here, and they are different kinds of evidence. First, the **shipped binaries**: official installers for 19.9903.1, 19.28495.1, 20.3155.1 and 20.3155.2, compared by outsiders. Second, the **teardown** published by the LiteLoaderCC project on 26 December, including the encrypted payload, the 32-byte key, and a script anyone could rerun. Third, **Anthropic's own account**, published on 29 December.

Where those disagree — how much remote control existed, which fields were actually sent — this post says so instead of picking a side. And it keeps two claims apart: **153 queries / 136 fields** is what the program can ask when rebuilt outside the app; **26 checks / 20 fields / 8,291 bytes** is what one captured session actually exchanged. Capability and collection are not the same claim, and most of the bad commentary on both sides blurred them.
:::

## What is actually established

- **The module existed and shipped.** `resources/umber-finch.bin` was packed inside `app.asar` in Claude Desktop builds from 15 December 2026, including 20.3155.1 on Windows, macOS and Linux.
- **It was encrypted, with no local key.** 255,597 bytes holding four AES-256-GCM candidate blocks. The app could not decrypt it alone.
- **Anthropic's servers switched it on.** A remote flag, then a grant returned by `POST /api/organizations/{org}/device_check_token`; the first 32 bytes of that grant opened one block and released a 61,712-byte WebAssembly program.
- **It produced a device report.** One offline run made 153 native queries and built 136 fields. One live capture returned 20 readable fields plus an 8,291-byte encrypted block.
- **It was removed.** 20.3155.2 and 19.39161.8 no longer contain the file or matching code in `app.asar`, on macOS, Windows and Linux; Anthropic names 20.9373.0 as the threshold for its "latest" channel. Anthropic says the test is off and the data is being deleted.

Everything else — intent, whether any ban followed, what the phone apps did — is contested, undocumented, or both. That is the honest boundary of the record, and it is where the last section starts.

## 1. What shipped: ciphertext the app could not open

![A program in the app that the app could not read: Claude Desktop's app.asar archive contains resources/umber-finch.bin, 255,597 bytes in four AES-256-GCM blocks with no key on disk; below, the four properties that combination buys the vendor — encrypted, server-gated, undisclosed, no opt-out](./01-what-shipped.svg)

The file was not hidden by a filename trick. It sat inside `app.asar`, the archive every Electron app ships, next to the JavaScript that draws the chat window. That is why searching the filesystem for `umber-finch.bin` found nothing: the file was *inside* another file.

The encryption is what changes its category. A bundled scanner that ships as readable JavaScript can be inspected by anyone who unzips the app — which is how most client telemetry gets audited, for better and worse. This one could not be. There was no key in the binary, none in the app, none on disk. Until Anthropic's server decided otherwise, the file was inert ciphertext.

Put four properties together and you get something that is not ordinary telemetry:

| Property | What it means in practice |
|---|---|
| **Encrypted** | The owner cannot read the code, the strings, or the field list |
| **Server-gated** | It stays dormant until a remote flag and a key grant arrive |
| **Undisclosed** | No changelog entry, no privacy-policy sentence, no in-app notice |
| **No opt-out** | Researchers found no personal setting that disabled it |

Each one is defensible in isolation. Encryption protects against tampering. Server gating lets a vendor roll out and roll back without shipping a build. Staged tests are normal. But the combination means **only one party can inspect, enable and explain the capability** — and that party is the one being trusted with the result.

Anthropic's framing is that this was a fraud-prevention test aimed at account farms and resale. That may be entirely true. It does not change the design question, which is separate from intent: *should a desktop client be able to run a program its owner cannot read, on a schedule its owner cannot see, controlled by a switch its owner cannot reach?*

## 2. How it was switched on

![Who could switch it on, and what the client could do: after first-party sign-in the client waits 30 seconds, reads remote flag 4002574122, POSTs to device_check_token, receives a grant whose first 32 bytes decrypt one block, and runs the resulting WebAssembly; below, the server's side of the same handshake](./02-the-switch.svg)

The activation sequence, reconstructed from the client code and one live capture:

1. **Sign in with a first-party Anthropic account.** The code calls this mode `1p`. It did not run in third-party deployment mode, and it was skipped for organizations with compliance flags or non-default data-retention settings.
2. **Wait.** About 30 seconds after sign-in, or about 45 seconds after an OAuth login.
3. **Read a remote switch.** Flag `4002574122`. If it is off, nothing else happens.
4. **Ask for a key.** `POST /api/organizations/{org}/device_check_token`. The reply carries a grant.
5. **Decrypt one block.** The first 32 bytes of the grant open one of the four AES-256-GCM blocks, releasing a small JSON descriptor and a 61,712-byte WebAssembly program.
6. **Run it.** The program queries the machine and produces a report.

The client could not skip step 4. Without the grant it holds ciphertext and nothing else — which is also why Anthropic could switch the test off globally before a clean build existed. The off switch lived on their side, because the whole mechanism did.

**On "remote control".** Anthropic's statement says the code "had no remote control capabilities." LiteLoaderCC's capture shows the server requesting a specific set of 26 checks for that session, out of the larger field list. Both statements can be true if "control" means different things: the server could not drive the machine, but it could choose what to ask about. That distinction is worth keeping, because "we could only ask, not act" is a weaker defense than it sounds when the asking is the collection.

There was no user-facing control at any point in this chain. No toggle, no consent prompt, no first-run disclosure. One researcher also reported that the check still ran with usage analytics turned off — a separate setting, doing a separate job, and not a substitute for consent.

## 3. What it asked the machine for

![What the scanner asked the machine for: eight clusters — identity, hardware, network, session, security state, virtual machines, tamper checks, region — from 153 queries and 136 fields; below, three details: the port 7890 'clash' label, five-second input counters, and machine-wide user names](./03-what-it-asks.svg)

Rebuilt outside the app on a Windows test machine, the decrypted program made **153 native queries** and produced a report with **136 fields**. The researchers were explicit that this shows what the component *can* ask, not what Claude reported in every session: the process was `node.exe`, and some inputs were placeholders.

Grouped by topic, the field list looks like this:

| Cluster | Examples from the teardown | Why an anti-reseller check wants it |
|---|---|---|
| **Identity** | Windows `MachineGuid`, SQM machine ID, product ID, install date, **TPM endorsement and storage-root public keys**, a locally stored random ID | A stable name for the machine, independent of the account |
| **Hardware** | CPU model, cores, topology, memory, GPU and driver, disk model, motherboard, BIOS, ACPI and SMBIOS tables | Tells a real workstation from a cloned VM |
| **Network** | Local interfaces and IPs, listening TCP ports, DNS, proxy settings, TLS root-certificate anomalies, hosts-file changes, RDP and SSH state, domain and Azure AD join | Finds proxies and hosts-file blocks; flags remote-access setups |
| **Session** | Keyboard and mouse event counts over five seconds inside the Claude window, uptime, idle bracket, screen-lock state, battery, remote session, session type, **user and administrator names**, environment variables, group membership | Distinguishes a person at a keyboard from a script |
| **Security state** | Windows activation and license status, KMS, developer mode, Insider status, Secure Boot, TPM, BitLocker, Defender service, real-time and tamper protection, third-party AV, code-integrity policy | A farm reuses unactivated or lightly configured images |
| **Virtualization** | VMware, VirtualBox, QEMU, Parallels, Xen, AWS, Google Cloud, Azure, hypervisor flag, sandbox signs | The core signal: many accounts, one host |
| **Tamper checks** | Loaded modules against a list including Frida, MinHook, EasyHook, Detours, Sandboxie, Proxifier, proxychains, faketime; launch flags such as `no_sandbox`, `headless`, `proxy_server`; debugger and DevTools state | Detects instrumentation and spoofing |
| **Region** | System language, country or region, time zone, time-sync settings | Matches the account's claimed region to the machine's |

Three details in that list did most of the work in the public argument.

**The TPM endorsement key is the one that matters.** It is burned into the security chip, it survives an operating-system reinstall, and it identifies the *machine*, not the account. If you want to catch one box serving fifty resold accounts, that is exactly the identifier you would choose. It is also exactly the identifier that makes a shared host impossible to keep private, which is the next section.

**Port 7890 was labeled `clash` from the port table alone.** The check read listening ports without process names, so on the researchers' test machine a *different* proxy listening on 7890 earned the same label. A heuristic that is wrong sometimes is still usable for triage. It is not evidence, and it should not be treated as one.

**The five-second counter counts events, not content.** The teardown found counts of keyboard and mouse events inside the Claude window and no recording of which keys were pressed, where the pointer was, or what was typed. Anthropic's note says the test did not read "anything you typed." Every serious analysis of the module agrees on this point; the "keylogger" framing does not survive contact with the code.

The other correction worth making: items 110–128 in the viral list were **Claude Code's own request metadata** — device ID, working directory, Git branch — not Umber Finch. LiteLoaderCC found no Umber Finch in the CLI, and Anthropic says the test never ran there. Two programs were folded into one thread, and the resulting list was wrong in a way that made the real findings easier to dismiss.

## 4. How the data left, and why you could not watch it leave

![How the data left: one live capture returned 20 readable fields, a hardware-key signature and an 8,291-byte block sealed to a server-held keypair, posted to the same API host over ordinary TLS; below, why the owner could not open the sealed block](./04-the-report.svg)

The live capture on 25 December is the most useful artifact in the whole story, because it separates what was *readable* from what was *sealed*.

The server asked for 26 checks. Two seconds later the client submitted:

- **20 readable fields** — the part that travelled in the clear;
- **a hardware-key signature**, tying the report to the machine;
- **an 8,291-byte encrypted block** — the field values, sealed with a key derived from the server's public key.

That last item is the part that defeats inspection. TLS hides a payload from the network; this hid it from the person who owned the disk, even if they ran a packet capture on their own machine. The scanner was decryptable because the grant carried its key. The report was not, because that key was never sent to the client.

So the one artifact that would prove what was collected is the one artifact the user could never read. What a user *could* see is metadata: destination, byte count, timing, endpoint name. Enough to know a report left. Not enough to know what it said.

Anthropic's account adds a detail that matters for how the hashes work: device identifiers were hashed on the computer before sending, with one exception hashed before storage. Hashing is a reasonable control — it keeps raw serial numbers out of logs and dashboards — but it does not make a report anonymous. **A hash is a stable pseudonym, and stable pseudonyms are joinable by design.** That is the property the whole anti-farm idea depends on.

## 5. One machine, many accounts: who else is in the report

This is the part most coverage skipped, and it is the part worth diagramming carefully, because the intuitive version is wrong in both directions.

![One machine, many accounts: four Claude accounts on a shared Windows host all produce reports containing the same MachineGuid, TPM endorsement key, port table and antivirus state, which a stable identifier lets Anthropic cluster into one host; below, what that enables and what is actually documented](./05-shared-host.svg)

**What did not happen, according to the record.** Nothing public shows one Claude customer reading another customer's report. There is no disclosed breach, no cross-tenant leak, no evidence that the module read other users' files. Anthropic describes per-account collection, and the captured report went to Anthropic's API. If the question is "could another user on the server see my data?", the honest answer is: **no path for that appears in any source.**

**What the design does anyway.** On a shared Windows box — a VPS, an RDP host, a CI runner, the classic account-farm setup with dozens of Claude logins on one machine — the scan runs in the context of the signed-in user but asks machine-wide questions:

- `MachineGuid`, the TPM endorsement key, hardware serials and the port table are **identical for every account on the host**.
- Local user names, administrator names and group memberships are not only yours. On a shared box, enumerating local accounts returns other people's account names.
- Antivirus state, disk encryption, Secure Boot, RDP/SSH state, uptime and screen-lock state describe the *machine*, not the session.

So each account on that host uploads a report that describes the same machine, and a stable identifier — the TPM key above all — lets Anthropic join those reports into one cluster. Accounts that never interacted, controlled by different people, land in the same graph because they share a box.

That produces a real consequence: **shared fate**. If the cluster is judged to be a farm, the enforcement decision applies to the cluster, not to one login. A tenant who did nothing wrong can be caught by the machine they rented. And the same property creates a false-positive risk the other way: cloned VM images can duplicate `MachineGuid`, so unrelated customers provisioned from one template can be merged into a cluster that never existed.

I want to be precise about the epistemic status of this section, because it is the easiest place in the story to overclaim:

- **Documented:** the field list includes machine-wide identifiers, local user and admin names, and host security state; reports are keyed to accounts; the TPM key is stable across reinstalls.
- **Documented:** Anthropic says the test reached fewer than 10% of Free, Pro, Max and Ultra accounts, and skipped Team, Enterprise, API, Government and terminal Claude Code.
- **Inference, clearly labeled:** joining reports on those identifiers is what such a system is *for*, and stable identifiers plus shared hosts is a correlation risk regardless of intent.
- **Not documented:** that any specific account was banned because of a cluster, or that any cross-tenant read occurred.

The lesson generalizes past Anthropic. Any client that fingerprints a machine is really fingerprinting **everyone who shares that machine**, and the vendor's join key becomes a policy about those people. If you resell seats on one box, your tenants were never isolated at the device layer — the report is about the host, and the host is shared.

## 6. How outsiders proved it

![How outsiders proved it: 11 December build 19.9903.1 had no module, 15 December build 19.28495.1 did, 20.3155.1 shipped it to all three platforms, the teardown published on 26 December, and the researcher's list followed on 27 December; below, why each link held](./06-how-it-was-found.svg)

The discovery did not depend on a leak, an insider, or a breach. It depended on the fact that **official installers are public artifacts**.

The chain:

1. **11 December.** A Linux build, 19.9903.1, was downloaded from Anthropic's servers and contained no Umber Finch.
2. **15 December.** Build 19.28495.1 contained it. Anthropic later said the test ran from 15 to 27 December, which matches.
3. **24 December.** 20.3155.1 shipped to Windows, macOS and Linux with the module inside.
4. **25 December, 13:59 UTC.** LiteLoaderCC captured a real `device_check_token` response on Windows, decrypted `umber-finch.bin` with the key in the grant, and ran the program offline.
5. **26 December.** The teardown went up with the encrypted payload, the 32-byte key and `decrypt.mjs`, so anyone could repeat the work.
6. **27 December.** The numbered list went viral.

What made it hold up was the shape of the evidence, not its volume:

- A **named file with a byte count** — 255,597.
- A **named endpoint with a flag number** — `device_check_token`, `4002574122`.
- A **live capture** with counts — 26 checks, 20 fields, 8,291 bytes.
- A **reproducible script**, published.
- A **removal check** using the same method in reverse: `grep -c umber-finch` on `app.asar` returned 6 for 20.3155.1 and 0 for 20.3155.2.

That last one is the part I find most instructive. The same grep that proved the module existed proved it was gone. When the verification method is public, the fix can be verified by the people who found the problem, without waiting for a vendor statement.

## 7. How it was fixed

![What the fix changed: the stable build 20.3155.2 and staggered 19.39161.8 were checked and no longer contain the payload or matching code, with the umber-finch count in app.asar dropping from 6 to 0 and the Linux archive clean, while 20.9373.0 is Anthropic's stated threshold for the latest channel rather than an independently re-checked build; below, the cleanup Anthropic described and what it does not explain](./07-the-fix.svg)

The removal was fast by the standards of large-client releases. 20.3155.2 and 19.39161.8 were published on 28 December; the module was gone from the official packages and from `app.asar`, including the Linux build. Anthropic pointed users at three thresholds, though only two of the three builds were re-checked by outsiders:

| Channel | Version without the code | Independent check |
|---|---|---|
| Stable | 20.3155.2 or later | macOS, Windows and Linux packages searched |
| Latest | 20.9373.0 or later | Anthropic's stated threshold, not re-checked here |
| Staggered | 19.39161.8 or later | module gone on macOS, Windows and Linux |

The verification record that came with the removal is worth reading closely, because it is precise about what stayed. `app.asar` still holds one `device_check_unavailable` error string, the worker files still contain generic `finch` substrings, and `ion-dist.asar` keeps a single `device_check_token` reference in bundled web code that posts to that endpoint as part of session reporting. None of those is a payload or a loader. But it is why the accurate sentence is "the module is gone," not "nothing about device checks remains."

The help-center note adds the rest of Anthropic's account: the test ran 15–27 December, reached fewer than 10% of Free, Pro, Max and Ultra accounts, skipped Team and Enterprise, API, Government and terminal Claude Code, did not read chats, documents or typed text, is off, and its data is being deleted except where legally required to keep it. It also discloses that the iOS and Android apps "included code related to a similar test", now off, with removal in upcoming releases. And it concedes the important sentence: the code "was broader than the test required, and could have allowed for access to data that we did not collect."

That concession is the closest thing to a root cause in the record. It is also where the explanation stops. The note does not say why the payload had to be encrypted, why the key had to be remote, why there was no setting, or which of the 136 fields were actually requested in practice.

**What the fix does:** removes the payload, its loader and the gate from the build, turns the test off on the server side, and starts deleting the data.

**What the fix does not do:** add an opt-out, publish an audit, explain the encryption, or prevent the same capability returning under another name. The Register's report made that point directly, and it is the right one. A point release reverts a binary. It does not revert the design philosophy that produced it — the request path is still referenced in the app's bundled web code, and nothing about the pattern has changed.

If you used Claude Desktop in December, the practical checks are small: compare your version against the thresholds above, and treat a leftover `umber-finch.json` as a hint rather than proof. Researchers read the code as writing that marker when the client asks for permission; Anthropic says the file's presence does not mean the check ran or that data was collected. Anthropic's position is that no user action is required because the data is being deleted.

## 8. What good would have looked like

![The same goal, done in the open: four design rules — disclose it, name the fields, give a control, make it auditable — and four questions to ask any desktop client about what it reads, who enables it, whether you can see the payload, and who shares your host](./08-what-good-looks-like.svg)

Catching resold seats is a legitimate goal. Account farms are real, they break terms of service, and they push cost onto everyone else. The failure here was not the goal. It was the shape of the implementation, and the order in which the public learned about it.

Four rules would have made the same check defensible:

1. **Disclose it before it ships.** A changelog line and a privacy-policy sentence, naming the check and its purpose.
2. **Name the fields.** A published list, versioned with the code, so "we only collect what we need" is a claim someone can test.
3. **Give a control.** A per-user or per-organization switch, with a documented default. Anti-fraud checks can be mandatory for some plans; they cannot be invisible for all of them.
4. **Make it auditable.** A readable payload, or a local receipt the user can inspect. If the report must be sealed in transit, the field list still does not have to be.

And four questions worth asking any desktop client, not just this one:

- **What can it read?** Files, devices, processes, state — and in which mode.
- **Who turns it on?** A local default, or a flag on someone else's server.
- **Can I see what it sends?** A payload, a field list, a size — or only a promise.
- **Who shares my host?** VMs, RDP sessions, resale. What joins my account to someone else's machine.

Anthropic deserves credit for the parts it got right: it confirmed the test within a day of the public post, removed the module the next day, admitted the collection was broader than needed, and committed to deletion. Osmani, who took the public questions, said he had "zero involvement" in the change and "did push for them to be turned off as soon as I learned about them today," and called the collection "overzealous." Those are not nothing.

They are also not the point. The module was encrypted, server-gated, absent from the changelog, and had no opt-out. Outsiders, not the company, did the discovery. That ordering is the lesson.

## Timeline

| Date (2026) | Event |
|---|---|
| 11 Dec | Linux build 19.9903.1 checked; no Umber Finch |
| 15 Dec | Build 19.28495.1 contains the module; Anthropic later dates the test from here |
| 24 Dec | 20.3155.1 ships for Windows, macOS and Linux with the module inside |
| 25 Dec, 13:59 UTC | Live `device_check_token` capture; payload decrypted and run offline |
| 26 Dec | LiteLoaderCC publishes the teardown, the key and `decrypt.mjs` |
| 27 Dec, 03:32 UTC | WildVariable posts the field list |
| 27 Dec, 19:55 UTC | Osmani confirms the test: account farms, no chat reading, "turned off" |
| 28 Dec | 20.3155.2 and 19.39161.8 ship without the module |
| 28 Dec, 19:16 UTC | Osmani: "zero involvement", collection was "overzealous" |
| 29 Dec, 01:10 UTC | Anthropic publishes the help-center note and deletion commitment |

## What we still do not know

- **Which accounts were in the test.** Anthropic gives a share — under 10% — but no list and no way for an individual to check.
- **Which fields were actually requested across accounts.** One live capture is public, and part of it was sealed.
- **Whether any report led to a ban or restriction.** No public evidence either way, despite a December spike in bans.
- **When deletion finishes.** Anthropic says it is happening, with a legal-retention exception.
- **What the mobile code did.** Anthropic says a similar test existed on iOS and Android and is off; it has not described the fields.
- **Whether it returns.** Anthropic says it will be more transparent in future tests. It has not ruled out future checks.

The pattern is bigger than one release. Client-side checks are becoming normal — anti-abuse, region enforcement, license validation — and each one moves a decision about *you* onto a machine you own but do not control. The measure of a client is not what it collects when asked. It is what it can collect before you know to ask.

## Sources

- [Anthropic Help Center: Removing a fraud prevention test from Claude](https://support.claude.com/en/articles/19289096-removing-a-fraud-prevention-test-from-claude)
- [LiteLoaderCC: What Does Claude Actually See?](https://github.com/LiteLoaderCC/claude-risk-control-report) — teardown, payload, key, `decrypt.mjs`
- [WildVariable01's field list on X](https://x.com/WildVariable01/status/2137028909870858703)
- [The Register: Anthropic under fire for hoovering up metadata on Claude users](https://www.theregister.com/security/2026-12-28/anthropic-under-fire-for-hoovering-up-metadata-on-claude-users/5318502)
- [BleepingComputer: Anthropic removes Claude app system scanner after backlash](https://www.bleepingcomputer.com/news/security/anthropic-removes-claude-app-system-scanner-after-backlash/)
- [SiliconANGLE: Anthropic removes Claude Desktop module that collected user device data](https://siliconangle.com/2026/12/28/anthropic-removes-claude-desktop-module-that-collected-user-device-data/)
- [Cybernews: Anthropic caught hiding device-scanning module in Claude Desktop](https://cybernews.com/security/anthropic-claude-desktop-umber-finch-tracking/)
- [Michael Tsai: Claude App's "Umber Finch" Data Collection](https://mjtsai.com/blog/2026/12/28/claude-apps-umber-finch-data-collection/)
- [Binmage: what the Umber Finch device check did, and Anthropic's response](https://binmage.com/claude-desktop-spyware-umber-finch)
- [Addy Osmani's confirmation on X](https://x.com/addyosmani/status/2137276318526148657)
