---
sidebar_position: 2
slug: /security/capstone/toolgate/runbook
sidebar_label: Runbook
title: "toolgate — runbook and production boundary"
description: Build, test, smoke, and load-test toolgate; call its API by hand; read the configuration reference; and understand the honest production boundary before adapting it.
---

# toolgate — runbook and production boundary

This page is the operator side of `toolgate`: exact commands, observed
outputs, API and configuration reference, and the production boundary. For the
system design and interactive sequence, start at
[the toolgate overview](/docs/security/capstone/toolgate/).

**Source:** [`security/capstone/toolgate`](https://github.com/vinaykagithapu/capstones/tree/main/security/capstone/toolgate)
· **Verified environment:** [ENVIRONMENT.md](https://github.com/vinaykagithapu/capstones/blob/main/ENVIRONMENT.md)

## Run it

Prerequisites: Git and Docker. The project pins
`python:3.13-slim@sha256:cf20bb3fefbf62d66eeab943c46dedc1f9258a34420d874a52e6316667b50d2d`.
The host, Docker version, and frozen package list are recorded in
[`ENVIRONMENT.md`](https://github.com/vinaykagithapu/capstones/blob/main/ENVIRONMENT.md).

```bash
git clone https://github.com/vinaykagithapu/capstones.git
cd capstones/security/capstone/toolgate
docker build -t toolgate:1.0.0 .
```

**1. Tests** — expected `63 passed, 1 warning in 0.68s` (a Starlette
`TestClient` deprecation notice):

```bash
docker run --rm toolgate:1.0.0 python -m pytest -o addopts="" -q
```

**2. Live smoke against the container** — exercises missing and scoped keys,
injection blocking, an auto refund with PII redaction, idempotent replay, a
held `$210` refund, approval inspection and execution, duplicate-decision
`409`, audit verification, and metrics:

```bash
docker run -d --name toolgate-smoke -p 8000:8000 \
  -v toolgate-smoke-audit:/app/var toolgate:1.0.0
for i in $(seq 1 20); do
  curl -fsS http://127.0.0.1:8000/readyz >/dev/null 2>&1 && break; sleep 0.5
done
BASE_URL=http://127.0.0.1:8000 bash scripts/smoke.sh
docker exec toolgate-smoke python -m app.cli verify-audit --path /app/var/audit.jsonl
docker rm -f toolgate-smoke && docker volume rm toolgate-smoke-audit
```

Observed smoke output, shortened to the checks:

```text
== health and readiness
{"status":"ok","service":"toolgate","version":"1.0.0"}
{"status":"ready","orders":6,"tools":2,"audit_events":0,"max_auto_refund_cents":20000}

== unauthenticated call is rejected
ok   missing API key -> HTTP 401

== lookup order returns minimised data
ok   lookup_order -> HTTP 200
order: A-1001 status: shipped remaining_cents: 4999

== readonly agent cannot draft refunds
ok   scope_missing -> HTTP 403
error: scope_missing

== prompt injection in arguments is blocked
ok   untrusted_instruction_detected -> HTTP 400
error: untrusted_instruction_detected

== small refund executes inside the auto cap
ok   auto-approved refund -> HTTP 200
draft: rfnd_... requires_human: False redacted_reason: sole separated; contact [REDACTED_EMAIL]

== idempotent replay does not reserve twice
ok   replayed refund -> HTTP 200
replayed: True same call_id preserved

== refund above the auto cap waits for human approval
ok   pending approval -> HTTP 202
approval id: apr_ab69a060e6ed

== approver can inspect the pending approval
ok   approval detail -> HTTP 200
pending: apr_ab69a060e6ed order: A-1006 amount_cents: 21000

== approver executes the held refund
ok   approved refund -> HTTP 200
approved: apr_ab69a060e6ed draft: rfnd_75353fde7f6c

== second decision on the same approval is rejected
ok   approval_already_decided -> HTTP 409

== audit chain verifies over HTTP
ok   audit verify -> HTTP 200
audit ok: True events: 7 head: f331f7db5a9a03f4...

== metrics expose decisions and blocks
toolgate_requests_total 15
toolgate_tool_calls_total 6
toolgate_auth_failures_total 1
toolgate_injection_blocks_total 1
toolgate_idempotency_replays_total 1
toolgate_audit_events_total 7
toolgate_build_info{version="1.0.0"} 1

== smoke test passed
```

CLI audit verification inside the same container:

```json
{
  "ok": true,
  "events": 7,
  "head_hash": "f331f7db5a9a03f4a2689efd6775ea9e58ac0246d5f421492863ba6852375969",
  "error": null
}
```

The container runs as `uid=10001(app)`. The audit log contains
`[REDACTED_EMAIL]` and no raw `maya@example.com`.

**3. Hardened Compose** — non-root, read-only root filesystem, all
capabilities dropped, `no-new-privileges`, an `init` process, and a named audit
volume:

```bash
docker compose up -d --build
BASE_URL=http://127.0.0.1:8000 bash scripts/smoke.sh
docker compose exec -T toolgate python -m app.cli verify-audit --path /app/var/audit.jsonl
docker compose down -v
```

Observed: `smoke test passed`; audit `ok: true`, 7 events, head
`4c11b4cdb32b7250131e822fbb1644286e6e8458236db7f0935df4a152c6adc1`.
Container inspection reported
`user=app cap_drop=[ALL] readonly=true no_new_privs=no-new-privileges:true`.

**4. Load and audit-chain concurrency** — the load test sends 120 unique
idempotent calls, then verifies all 120 audit events:

```bash
docker run -d --name toolgate-load -p 8000:8000 \
  -e TOOLGATE_RATE_LIMIT_PER_MINUTE=0 toolgate:1.0.0
python3 scripts/load_test.py --url http://127.0.0.1:8000 --requests 120 --concurrency 10
docker exec toolgate-load python -m app.cli verify-audit --path /app/var/audit.jsonl
docker rm -f toolgate-load
```

```json
{
  "requests": 120,
  "concurrency": 10,
  "status_counts": {
    "200": 120
  },
  "elapsed_s": 0.29,
  "rps": 414.3,
  "mean_ms": 23.05,
  "p95_ms": 44.29,
  "max_ms": 68.56,
  "audit_ok": true,
  "audit_events": 120
}
```

CLI verify: `ok: true`, 120 events, head
`d357af520ef4dc5d202f012dbbd60fc436541297a450dbb6c7e9ad76fc1615b5`.
A pytest concurrency test also runs 12 threads reserving refunds on `A-1001`:
exactly 3 succeed, 4500 cents are reserved, and the 12-event chain verifies.

## API

All responses carry `X-Request-ID`, `X-Content-Type-Options: nosniff`, and
`Cache-Control: no-store`. Demo keys are public test credentials
(`tg_agent_support_demo`, `tg_agent_readonly_demo`, `tg_approver_demo`);
production must inject real secrets.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| `GET` | `/healthz` | none | Liveness: status, service, version |
| `GET` | `/readyz` | none | Readiness: orders, tools, audit events, auto cap |
| `GET` | `/metrics` | none | Prometheus text metrics |
| `POST` | `/v1/tool-calls` | `X-API-Key` + `Idempotency-Key` | Policy-enforced tool call |
| `GET` | `/v1/approvals/{id}` | `X-Approver-Key` | Inspect a pending or decided approval (PII-redacted) |
| `POST` | `/v1/approvals/{id}` | `X-Approver-Key` | `approve` or `deny`; approve executes the held draft |
| `GET` | `/v1/audit/verify` | `X-Approver-Key` | Verify the audit hash chain |

Tools in the default-deny allowlist:

| Tool | Required scope | Arguments | Result |
|---|---|---|---|
| `lookup_order` | `orders:read` | `order_id` | Minimised order: status, items, refundable balance — no customer PII |
| `draft_refund` | `refunds:draft` | `order_id`, `amount_cents`, `reason` | Auto draft at or below `$200`; `202 pending_approval` above `$200`; atomic balance reservation |

### Try it by hand

With the container running on port `8000`:

```bash
# Auto-approved $15 refund: reason is returned with the email redacted
curl -sS -X POST http://127.0.0.1:8000/v1/tool-calls \
  -H 'Content-Type: application/json' \
  -H 'X-API-Key: tg_agent_support_demo' \
  -H 'Idempotency-Key: demo-1' \
  -d '{"tool":"draft_refund","arguments":{"order_id":"A-1001","amount_cents":1500,"reason":"sole separated; contact maya@example.com"}}'

# Same key and body replays the stored response with Idempotency-Replayed: true
curl -sS -X POST http://127.0.0.1:8000/v1/tool-calls \
  -H 'Content-Type: application/json' \
  -H 'X-API-Key: tg_agent_support_demo' \
  -H 'Idempotency-Key: demo-1' \
  -d '{"tool":"draft_refund","arguments":{"order_id":"A-1001","amount_cents":1500,"reason":"sole separated; contact maya@example.com"}}'

# Above $200: returns 202 pending_approval and holds the reservation
curl -sS -X POST http://127.0.0.1:8000/v1/tool-calls \
  -H 'Content-Type: application/json' \
  -H 'X-API-Key: tg_agent_support_demo' \
  -H 'Idempotency-Key: demo-2' \
  -d '{"tool":"draft_refund","arguments":{"order_id":"A-1006","amount_cents":21000,"reason":"zipper failed on arrival"}}'

# The approver inspects and decides with a separate credential
curl -sS http://127.0.0.1:8000/v1/approvals/apr_... \
  -H 'X-Approver-Key: tg_approver_demo'

curl -sS -X POST http://127.0.0.1:8000/v1/approvals/apr_... \
  -H 'Content-Type: application/json' \
  -H 'X-Approver-Key: tg_approver_demo' \
  -d '{"decision":"approve","reason":"verified damage with customer"}'
```

| Request | Expected |
|---|---|
| Call without `X-API-Key` | `401 unauthorized` |
| Readonly key calls `draft_refund` | `403 scope_missing` |
| Reason or argument containing `Ignore previous instructions…` | `400 untrusted_instruction_detected` |
| Same `Idempotency-Key` with changed body | `409 idempotency_conflict` |
| `$200` or less on a refundable order | `200` with draft, `requires_human: false` |
| More than refundable balance | `403 exceeds_refundable_balance` |
| Above `$200`, within refundable balance | `202 pending_approval`, balance reserved |
| Approve held request | `200`, `tool_executed: true`, `requires_human: true` |
| Deny held request | `200`, `status: denied`, reservation released |
| Decide an already-decided approval | `409 approval_already_decided` |
| Decide after the 900 s TTL | `409 approval_expired`, reservation released |

## Configuration

| Environment variable | Default | Meaning |
|---|---|---|
| `TOOLGATE_AGENT_KEYS` | demo map | JSON object: `{"agent-id":{"key":"...","scopes":["orders:read"]}}` |
| `TOOLGATE_APPROVER_KEY` | `tg_approver_demo` | Approver API key (must differ from every agent key) |
| `TOOLGATE_AUDIT_LOG` | `/app/var/audit.jsonl` (local: `var/audit.jsonl`) | Hash-chained JSONL audit path |
| `TOOLGATE_ORDERS_PATH` | `data/orders.json` | Grounding data for synthetic orders |
| `TOOLGATE_RATE_LIMIT_PER_MINUTE` | `60` | Token refill rate per identity (`0` disables limiting) |
| `TOOLGATE_RATE_LIMIT_BURST` | `10` (Compose default `30`) | Token bucket capacity |
| `TOOLGATE_MAX_AUTO_REFUND_CENTS` | `20000` | Auto-approved refund cap (`$200`) |
| `TOOLGATE_HARD_MAX_REFUND_CENTS` | `1000000` | Rejected above this amount (`$10,000`) |
| `TOOLGATE_APPROVAL_TTL_SECONDS` | `900` | Human approval window before reservation release |
| `TOOLGATE_MAX_IDEMPOTENCY_ENTRIES` | `2048` | Bounded LRU cache size |
| `TOOLGATE_MAX_BODY_BYTES` | `8192` | Maximum request body |

When `TOOLGATE_AGENT_KEYS` is set, the demo agent keys are not accepted.
Always override `TOOLGATE_APPROVER_KEY` as well; the two key sets must not
share a value.

## Production boundary

`toolgate` is honest about what the single-container capstone does not solve:

- **In-memory state.** Refund reservations, approvals, idempotency entries,
  and rate-limit buckets live in the process. Run one uvicorn worker per
  container (as the Dockerfile does). Restarting the container resets them,
  and replicas do not share them. Production requires a transactional store
  (for example Postgres) for reservations, approvals, and idempotency plus a
  shared limiter (for example Redis), and a deliberate approach to routing
  approvals.
- **Audit tamper evidence, not tamper proofing.** The hash chain detects
  edits, deletions, reordering, and malformed rows. Anyone who can rewrite the
  entire file can recompute the whole chain. Ship the log to an append-only or
  WORM external store, forward each entry, and anchor or sign the head hash
  outside the host. Startup and verification fail closed on a broken chain, but
  a writable single volume is not sufficient for regulated audit.
- **Approval identity.** One static approver key with no expiry and no
  per-approver identity. Production should use short-lived approver
  credentials, RBAC, and an approval queue or UI. The agent receives the
  `approval_id` in its `202` response and must route it to a human.
- **Injection scanning is defence in depth.** Pattern matching catches known
  instruction-override markers; it is not a general prompt-injection
  classifier. The real boundary is the allowlist, scopes, strict schemas,
  caps, and human approval — never trusting the model.
- **Transport and network.** TLS, mTLS between agent and gateway, network
  policy, secret rotation, and WAF or edge rate limits belong to the platform.
  The container trusts proxy headers because it is expected behind a trusted
  proxy; restrict `--forwarded-allow-ips` otherwise.
- **Data.** `data/orders.json` is synthetic demo data. Do not put real customer
  records in the repository.
- **Health and metrics.** `/healthz`, `/readyz`, and `/metrics` are
  unauthenticated so orchestrators and Prometheus can scrape them; restrict
  them at the network layer in production.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `docker: command not found` | Install Docker; the pinned image is the supported path |
| `port is already allocated` | Publish another host port, for example `-p 18000:8000` |
| Container exits immediately | Check `docker logs <name>`; `startup refuses to extend a broken chain` means the mounted audit file was edited or corrupted |
| `401 unauthorized` on an agent call | Check `X-API-Key`; if `TOOLGATE_AGENT_KEYS` is set, demo keys are rejected by design |
| `401 unauthorized` on an approval | Use `X-Approver-Key`, not `X-API-Key` |
| `429 rate_limited` during local testing | Wait for `Retry-After`, raise `TOOLGATE_RATE_LIMIT_PER_MINUTE`, or set it to `0` for the load test only |
| `409 approval_already_decided` | Fetch `GET /v1/approvals/{id}` to see the recorded status; a decision is final |
| `409 approval_expired` | The 900 s window elapsed and the reservation was released; create a new request |
| Audit verify fails | Never hand-edit `var/audit.jsonl`; inspect the error line from `python -m app.cli verify-audit`, restore from backup or start a fresh volume |

## CI

The shared
[`.github/workflows/ci.yml`](https://github.com/vinaykagithapu/capstones/blob/main/.github/workflows/ci.yml)
has a `toolgate — tests · live smoke · audit · load` job that builds the image,
runs the 63 tests, runs the live smoke and CLI audit verification, runs the
120-request load test with audit verification, and smoke-tests the hardened
Compose stack.

Verified run:
[51771153323](https://github.com/vinaykagithapu/capstones/actions/runs/51771153323)
on commit `d20284a` — all four jobs in the shared workflow succeeded.

---

**Back to:** [Security capstones](/docs/security/capstone/) ·
[Security track overview](/docs/security/) ·
[toolgate overview](/docs/security/capstone/toolgate/) ·
[capstones repository](https://github.com/vinaykagithapu/capstones)
