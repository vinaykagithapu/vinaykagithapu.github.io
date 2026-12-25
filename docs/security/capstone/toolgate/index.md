---
sidebar_position: 1
slug: /security/capstone/toolgate
sidebar_label: toolgate
title: "toolgate — Security capstone"
description: A policy enforcement gateway between an agent and its tools — default-deny allowlist, scoped agent keys, prompt-injection scanning, a $200 auto-refund cap enforced in code, human approval above it, idempotency, PII redaction, and a hash-chained audit log.
---

import RequestFlow from '@site/src/components/RequestFlow';

# toolgate — Security capstone

**Source:** [`security/capstone/toolgate`](https://github.com/vinaykagithapu/capstones/tree/main/security/capstone/toolgate)
· **Track:** [Security](/docs/security/)
· **Verified:** 63 tests · 7-event live smoke · 120-request load test · hardened Compose · CI job green

`toolgate` sits between an AI agent and the tools it wants to call. It answers
one question for every call: **is this specific agent allowed to run this
specific tool with these exact arguments right now — and can we prove what
happened afterwards?**

The gateway is built from FastAPI and a digest-pinned Docker image, with no
external services. Tests are deterministic and the smoke test exercises the
live container from authentication through audit verification. Security lives
in code, not in a prompt: the LLM asks, the gateway enforces.

It is one of three projects in the single
[`vinaykagithapu/capstones`](https://github.com/vinaykagithapu/capstones)
repository, which holds every track's capstone under
`<track>/capstone/<project>/`. This project lives at
`security/capstone/toolgate/`.

## System design at a glance

<figure className="doc-map">
  <img
    src="/img/capstone/toolgate-system.svg"
    alt="Animated high-level system design of toolgate. An untrusted agent sends POST /v1/tool-calls with X-API-Key and Idempotency-Key and a human approver sends GET or POST requests to /v1/approvals with X-Approver-Key. Both reach the FastAPI service on port 8000, which compares hashed keys, applies a per-identity token bucket, rejects bodies over 8 KiB or nested more than 4 levels, writes one JSON access log per request, and fails closed. A fixed decision pipeline authenticates, checks idempotency, scans arguments recursively for prompt injection, enforces a default-deny tool allowlist and agent scopes, validates strict argument schemas, enforces the $200 auto-refund cap by atomically reserving refundable balance and sending larger refunds to human approval, then appends a PII-redacted hash-chained audit event and updates Prometheus metrics. Lower panels show the approval lifecycle, the minimised orders data and audit chain, and the hardened container. A footer records 63 tests, a 7-event smoke, 120 of 120 load requests at 414.3 requests per second, and a hardened Compose smoke."
  />
</figure>

<RequestFlow flow="toolgate" />

Read it in one minute:

- **Untrusted agent → gateway:** a call is `POST /v1/tool-calls` with an
  `X-API-Key` and an `Idempotency-Key`. Keys are stored and compared as
  SHA-256 digests; a per-identity token bucket caps request rate.
- **Default deny, in a fixed order:** strict JSON parsing, idempotent replay,
  recursive prompt-injection scanning, a two-tool allowlist, agent scopes, and
  strict argument schemas all run before any tool executes.
- **The cap is code, not prose:** `draft_refund` atomically reserves refundable
  balance. Up to `$200` produces an auto-approved draft; above `$200` returns
  `202 pending_approval` and waits for a human using a separate
  `X-Approver-Key`.
- **Every decision has evidence:** each outcome appends a PII-redacted JSONL
  event to a hash chain, updates Prometheus counters, and emits a JSON access
  log with a request id. The CLI and `GET /v1/audit/verify` prove the chain.

## Decision gates: every call runs the same way

<figure className="doc-map">
  <img
    src="/img/capstone/toolgate-decision.svg"
    alt="Animated decision-gate diagram for toolgate. Gate 1 hashes the API key and applies the token bucket: 401 unauthorized or 429 rate_limited. Gate 2 checks idempotency by agent, key, and body hash: a replay returns the stored response without a second action, and a changed body returns 409 idempotency_conflict. Gate 3 scans every string recursively for instruction-override markers, applies a default-deny allowlist and required scope: 400 untrusted_instruction_detected, 403 tool_not_allowed, or 403 scope_missing. Gate 4 validates strict argument types, ranges, and exact keys and reserves refundable balance atomically: 400 invalid_arguments or 403 exceeds_refundable_balance. Gate 5 enforces the $200 automatic cap in code: at or below $200 auto-drafts, above $200 returns 202 pending_approval, deny or TTL expiry releases the reservation, and every outcome lands in a PII-redacted hash-chained audit log verified by CLI and HTTP. A recorded smoke panel lists 401, 403, 400, 200 with email redaction, 200 replay with the same call id, 202 pending approval for $210, approver inspection and approval, 409 approval_already_decided, and audit verify ok with 7 events; a footer records 63 tests and a concurrency test where exactly 3 of 12 threads reserve 4500 cents with a valid 12-event chain."
  />
</figure>

| The caller… | `toolgate` returns | What caught it |
|---|---|---|
| omits or sends a wrong `X-API-Key` | `401 unauthorized` | hashed key comparison |
| exceeds the per-identity token bucket | `429 rate_limited` + `Retry-After` | token bucket |
| sends a body over 8 KiB | `413 payload_too_large` | body-size limit |
| sends bad JSON, `NaN`, or nesting over 4 levels | `400 invalid_json` / `400 invalid_request` | strict parser |
| reuses an `Idempotency-Key` with a changed body | `409 idempotency_conflict` | payload fingerprint |
| puts an instruction override in arguments | `400 untrusted_instruction_detected` | recursive injection scan |
| asks for a tool outside the allowlist | `403 tool_not_allowed` | default-deny allowlist |
| lacks the tool's scope | `403 scope_missing` | per-agent scopes |
| sends extra keys, wrong types, or out-of-range amounts | `400 invalid_arguments` | strict argument schema |
| asks for more than the refundable balance | `403 exceeds_refundable_balance` | atomic reservation |
| asks for a refund above `$200` | `202 pending_approval` | cap in code + human approval |
| decides the same approval twice | `409 approval_already_decided` | approval state machine |
| lets the approval window expire | `409 approval_expired` | 900 s TTL releases the hold |

## Human approval above $200

<figure className="doc-map">
  <img
    src="/img/capstone/toolgate-approval.svg"
    alt="Animated sequence diagram for a $210 refund above the $200 auto cap. The agent sends POST /v1/tool-calls with draft_refund of 21000 cents on order A-1006 and Idempotency-Key k1. toolgate validates the request, atomically reserves 21000 cents from the order's refundable balance, appends a pending_approval audit event, and returns 202 pending_approval with an approval id and 900-second expiry. Replaying k1 returns the stored pending response without reserving twice. A human approver with X-Approver-Key fetches GET /v1/approvals to inspect the redacted request, then posts approve or deny. Approving creates the draft with requires_human true and tool_executed true and appends an approved event; denying or TTL expiry releases the reservation. A second decision returns 409 approval_already_decided. A footer notes that the smoke inspected and approved $210 on A-1006 and tests cover deny release, TTL release, 409 repeat, 401 missing approver key, and approval-reason injection."
  />
</figure>

The approval id returned in the `202` is bound to the original `call_id`. The
approver can inspect the redacted detail with `GET /v1/approvals/{id}` before
deciding, and the agent never gets to approve its own over-cap request.
Approving executes the held draft; denying or letting the default 900-second
TTL elapse releases the reservation so the refundable balance is not stranded.

## Verified at a glance

Every number here came from a real run on 2026-12-25. The exact platform, image
digest, frozen package set, and raw outputs are in
[`ENVIRONMENT.md`](https://github.com/vinaykagithapu/capstones/blob/main/ENVIRONMENT.md).

| Check | Verified result |
|---|---|
| Unit and integration tests | **63 passed** inside the pinned `python:3.13-slim` image |
| Live HTTP smoke | 15 requests · 6 tool calls · 1 auth failure · 1 injection block · 1 replay · **7 audit events** |
| Approval flow | `$210` refund on `A-1006` returned `202`, was inspected and approved, then a second decision returned `409 approval_already_decided` |
| Audit chain | CLI and HTTP verify returned `ok: true`, 7 events, head `f331f7db5a9a03f4…`; tamper, delete, reorder, and malformed rows are covered by tests |
| Concurrency | 12 threads reserving on `A-1001`: exactly **3** succeed, 4500 cents reserved, 12-event chain valid |
| Load test | **120/120** HTTP 200 in 0.29 s · **414.3 req/s** · mean 23.05 ms · p95 44.29 ms · max 68.56 ms · 120 valid audit events |
| Hardened Compose | non-root `uid 10001`, read-only root filesystem, `cap_drop: ALL`, `no-new-privileges:true`, audit volume; smoke passed with 7 valid events |
| CI on GitHub Actions | [run 51771153323](https://github.com/vinaykagithapu/capstones/actions/runs/51771153323) on commit `d20284a` — all four jobs success, including `toolgate — tests · live smoke · audit · load` |

## What is in the project folder

```text
capstones/security/capstone/toolgate/
├── app/
│   ├── audit.py       append-only hash-chained JSONL + verifier
│   ├── cli.py         python -m app.cli verify-audit
│   ├── config.py      env/JSON settings, hashed key digests, validation
│   ├── metrics.py     Prometheus text counters
│   ├── policy.py      auth, policy, approvals, idempotency orchestration
│   ├── ratelimit.py   per-identity token bucket
│   ├── security.py    injection scan + PII redaction
│   ├── server.py      FastAPI routes, middleware, fail-closed handler
│   └── store.py       orders, approvals, bounded idempotency cache
├── data/orders.json   six synthetic orders (no real PII)
├── tests/             63 tests across config, injection, PII, audit, policy, API, concurrency
├── scripts/
│   ├── smoke.sh       live end-to-end smoke against a running gateway
│   └── load_test.py   stdlib concurrency/throughput check + audit verification
├── Dockerfile         python:3.13-slim pinned by digest, non-root uid 10001
├── docker-compose.yml hardened single service + audit volume
├── Makefile           one command per check
└── requirements.txt   frozen packages shared with the other capstones
```

## How the project is built

- **Default deny, not a blocklist plus hope.** Only `lookup_order` and
  `draft_refund` are allowed, each requires an explicit scope, and arguments
  must match an exact schema with no extra keys.
- **Limits live in code.** The `$200` auto-refund cap, hard maximum, atomic
  balance reservation, and separate approver credential cannot be changed by
  agent input or prompting.
- **PII is minimised at every edge.** `lookup_order` returns no customer
  fields; redaction runs on refund reasons, approval notes, and audit
  arguments before anything is logged or returned.
- **Every decision is provable.** The audit chain links each event to the
  previous hash, startup refuses to extend a broken chain, and the CLI plus
  HTTP verifier report `ok`, event count, and head hash.
- **Operations are part of the artifact.** The image runs as uid `10001` from
  a read-only root filesystem with all capabilities dropped and
  `no-new-privileges`; Compose adds an audit volume and healthcheck.
- **The production boundary is explicit.** In-memory state, tamper-evidence
  versus WORM storage, the static approver key, injection scanning as defence
  in depth, and TLS/network controls are documented rather than hand-waved.

:::warning Know what this capstone does not solve
`toolgate` is a single-container project with in-memory orders, reservations,
approvals, idempotency cache, and rate limits. The audit chain is
tamper-evident, not WORM storage. The demo API keys are public test
credentials. Read the [production boundary](/docs/security/capstone/toolgate/runbook/#production-boundary)
before adapting it to real traffic.
:::

## Next

Open the [runbook and production boundary](/docs/security/capstone/toolgate/runbook/)
for exact build, test, smoke, Compose, and load commands, the API and
configuration reference, and the honest production limits.
