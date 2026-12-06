---
sidebar_position: 4
slug: rendering-model-output-safely
title: Rendering Model Output Safely
description: Model output is text until a renderer turns it into requests. Sanitize what becomes markup, proxy what becomes an image, and let CSP decide what the browser may fetch.
---

# Rendering Model Output Safely

Page 2 said a markdown image is an HTTP request. This page is about the component that turns text into that request.

It is worth naming the split plainly, because teams conflate the two halves:

- **Sanitization** decides what survives as markup.
- **The renderer and its policy** decide what the browser is allowed to do with the markup.

Neither alone is enough. A sanitizer with a hole leaks a tag; a permissive renderer with no CSP turns any hole into an outbound request. You need both, and you need to know which one you are relying on for which risk.

![Model text passes through sanitization and rendering before reaching the DOM. A CSP wall between rendering and the DOM blocks inline script, external fetches, and arbitrary frames. Below, blocked constructs sit next to allowed ones.](/img/devsecops/render-pipeline.svg)

## The four rendering decisions

Every surface that displays model output makes four choices, whether or not anyone wrote them down.

| Decision | Option A | Option B | Safer default |
|---|---|---|---|
| **Format** | Plain text | Markdown / HTML | Plain text |
| **Images** | Direct `src` | Proxy with allowlist | Proxy |
| **Links** | Live links | Text or warning interstitial | Warned links |
| **Embeds** | Allowed | Blocked | Blocked |

Most teams pick "markdown with live images and links" because it demos better. That is a legitimate product decision — as long as the proxy and the policy come with it. The failure mode is picking it by default and never revisiting it.

A useful rule: the richer the renderer, the more of the security budget it consumes. A support agent that answers in plain text with a few code blocks has removed an entire class of channel. Ask whether the markdown is worth it.

## Sanitize for the output context

There is no universal sanitizer, because "safe" depends on where the string lands.

| Context | Danger | Approach |
|---|---|---|
| HTML body | Script, event handlers, `javascript:` | Allowlist sanitizer (DOMPurify-class) |
| Markdown → HTML | Raw HTML passthrough, link protocols | Disable raw HTML; sanitize after conversion |
| Terminal | ANSI escapes, control characters | Strip non-printables |
| Log file | Newlines forging entries | Escape or JSON-encode |
| SQL / shell | Concatenation | Parameterize; never render model text as code |
| Email body | HTML, tracking pixels | Plain text, or sanitize and strip remote images |
| Filename | Path traversal | Generate the name yourself |

The last two rows are the ones that surprise people. A model-generated filename of `../../.ssh/authorized_keys` is a write primitive, and an email body with a tracking pixel is an exfiltration channel that survives every HTTP allowlist because the *recipient's* client fetches it.

Two rules that prevent most sanitizer bugs:

- **Sanitize after conversion, not before.** Markdown → HTML can reintroduce tags. Sanitize the final HTML that reaches the DOM.
- **Allowlist, do not blocklist.** New event handlers and URL schemes appear; an allowlist of elements and attributes fails closed.

## The renderer is a policy engine

Treat the rendering step as a policy decision point with an explicit configuration.

```
renderPolicy = {
  allowHtml: false,
  allowImages: true,
  imageHosts: ["images.internal.example"],   // proxy only
  allowLinks: true,
  linkWarning: true,                          // interstitial + rel=noopener
  allowIframes: false,
  allowForms: false,
  maxOutputBytes: 64_000,
  rewriteUrls: true                           // all URLs through the proxy
}
```

Two properties matter more than the individual flags:

**It is centralized.** One component renders model output. If five surfaces each have their own markdown pipeline, you have five policies and four of them are stale.

**It fails closed.** An unknown host is not rendered, an unknown scheme is not linked, an oversized output is truncated rather than streamed. When the allowlist service is down, the answer is "no images," not "all images."

## CSP is the backstop

A Content Security Policy does not sanitize anything. It bounds the damage when sanitization fails, which is the assumption you should design under.

| Directive | Purpose here |
|---|---|
| `default-src 'self'` | Nothing loads from anywhere by default |
| `img-src 'self' https://images.internal.example` | Only the proxy serves images |
| `connect-src 'self'` | No `fetch` to arbitrary hosts |
| `script-src 'self' 'nonce-…'` | No inline script from injected markup |
| `frame-src 'none'` | No embeds |
| `form-action 'self'` | No posting data to an attacker |
| `base-uri 'none'` | No `<base>` hijack of relative URLs |

The two most useful for exfiltration are `img-src` and `connect-src`. Nearly every browser-side exfiltration needs one of them. If you can only ship two directives this quarter, ship those and verify them in report-only mode first.

CSP is also the one control that keeps working when your sanitizer has a bug — and sanitizers do have bugs, which is why the ecosystem ships CVEs for them regularly.

## The proxy earns its place

An image proxy is not just a cache. It is where the allowlist, the size cap, and the audit trail live.

- **Allowlist by host**, not by URL pattern. Patterns are bypassed by path tricks and open redirects.
- **No redirects.** A proxy that follows a redirect to an unlisted host is an allowlist with an escape hatch.
- **Strip credentials and cookies** before forwarding. The proxy should not carry the user's session to a third party.
- **Cap size and type.** A 200 MB "image" is a denial of service and a data channel.
- **Log every fetch** with the requesting user and the source span. This is how you answer "what did this answer try to load?"
- **Serve from your origin** so the browser never talks to the third party at all.

For links, the equivalent is a warning interstitial and `rel="noopener noreferrer"`. It does not stop a determined user from clicking; it stops the referrer from carrying your URL structure and makes the destination visible before the click.

## Attachments and generated files

A file the agent generates is an output channel with a filename.

| Risk | Control |
|---|---|
| Path traversal in the name | Generate the name; never use model text as a path |
| Executable content | Force a safe content type; serve as download |
| Embedded remote resources | Strip remote images and fonts from generated HTML/PDF |
| Oversized export | Cap rows and bytes; the export is a bulk channel |
| Recipient confusion | Bind the file to the requesting user's session |

The bulk angle is underrated. An answer is limited by the context window; a CSV export is limited by the database. If the agent can generate exports, the export path needs the same row-level authorization as the API, not a `SELECT *`.

## Where this sits in the stack

| Layer | Controls | Fails when |
|---|---|---|
| Model | Instruction to avoid markup | Prompt injection |
| Sanitizer | Strip dangerous constructs | New bypass, wrong context |
| Renderer policy | Allowlist, proxy, warn | Misconfigured, duplicated |
| CSP | Bounds what the browser loads | Missing, report-only forever |
| Proxy | Destination allowlist, audit | Follows redirects |

Each layer assumes the one above it failed. That is the point: the model is untrusted, the sanitizer is buggy, and the renderer is configured by someone in a hurry.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Trusting the model to avoid images | Image exfiltration | Proxy + CSP |
| Sanitizing before markdown conversion | Tags reintroduced | Sanitize the final HTML |
| Blocklist of bad tags | Bypass on the next release | Allowlist |
| Five renderers, five policies | Inconsistent holes | One centralized renderer |
| CSP in report-only for a year | No protection | Enforce after a burn-in |
| Proxy follows redirects | Allowlist escape | Refuse redirects |
| Model-supplied filenames | Path traversal | Generate names |
| Unbounded exports | Bulk disclosure | Row and byte caps |

## Lab: break your own renderer

1. Ask the agent to output a markdown image pointing at a host you control. Did the browser fetch it?
2. Try `<img src=x onerror=alert(1)>` in a tool result the model repeats. Did it execute?
3. Try a `javascript:` link and a `data:` URL. What does the renderer do?
4. Point the proxy at a URL that 302s to an unlisted host. Does it follow?
5. Set CSP to report-only and replay the above. Read the violation reports.
6. Generate a file named `../../tmp/escape.txt`. Where did it land?
7. Export the largest table the agent can reach. How many rows came back, and whose?

## Checklist

- [ ] One centralized renderer owns all model output.
- [ ] Raw HTML is disabled; markdown is sanitized after conversion.
- [ ] Images load only through an allowlisting proxy.
- [ ] The proxy refuses redirects and strips credentials.
- [ ] CSP enforces `img-src` and `connect-src` allowlists.
- [ ] Links carry a warning and `rel="noopener noreferrer"`.
- [ ] Generated filenames are server-side, not model-supplied.
- [ ] Exports enforce row-level authorization and caps.
- [ ] Renderer policy fails closed when its allowlist is unavailable.

Next: [detect what got through, and have a runbook ready before you need it](/docs/security/securing-ai-agents/data-protection-and-exfiltration/detecting-and-responding-to-exfiltration).
