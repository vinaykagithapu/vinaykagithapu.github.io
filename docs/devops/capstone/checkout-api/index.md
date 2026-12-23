---
sidebar_position: 1
slug: /devops/capstone/checkout-api
sidebar_label: checkout-api
title: "checkout-api — DevOps capstone"
description: Build, test, and run a production-grade DevOps capstone — idempotent checkout, retry-safe payments, a guarded state machine, JSON access logs, Prometheus metrics, and a verified live smoke test.
---

import RequestFlow from '@site/src/components/RequestFlow';

# checkout-api — DevOps capstone

**Source:** [`devops/capstone/checkout-api`](https://github.com/vinaykagithapu/capstones/tree/main/devops/capstone/checkout-api)
· **Track:** [DevOps](/docs/devops/)
· **Verified:** 9 tests · live HTTP smoke · CI job green

`checkout-api` is the service from the DevOps track, small enough to read in one
sitting and real enough to fail in the ways production services fail: a client
retries a payment, a card is declined, a shipped order gets paid again. The
service is built so those retries are safe, and the smoke test proves it against
a running container.

It is one of the projects in the single
[`vinaykagithapu/capstones`](https://github.com/vinaykagithapu/capstones)
repository, which holds every track's capstone under
`<track>/capstone/<project>/`. This project lives at
`devops/capstone/checkout-api/`. It uses only standard Python plus FastAPI,
Uvicorn, and Pydantic. State is in memory by design — the capstone is about
delivery and reliability behavior, not about being a payment processor.

## System design at a glance

<figure className="doc-map">
  <img
    src="/img/capstone/checkout-api-system.svg"
    alt="Animated high-level system design of checkout-api. A client sends requests with an Idempotency-Key header to the FastAPI service on port 8000. The API validates payloads, serves orders, pay, ship, health, readiness, and metrics endpoints, writes a JSON access log per request, and reads and writes a thread-safe in-memory order store. The store maps idempotency keys to orders and runs a state machine pending to paid to shipped, with failed as a retryable branch. Panels list what the API guarantees and how it is built and operated. Packets animate from client to API to store. A footer shows the verified live smoke counters and 9 passing tests."
  />
</figure>

<RequestFlow flow="checkout-api" />

Read it left to right:

1. **Client → API.** Callers send JSON with an `Idempotency-Key`. FastAPI
   validates every payload (a bad amount is a clean `422`, never a `500`) and
   emits one JSON access log line per request.
2. **API → store.** `POST /orders` creates or replays an order, `/pay` charges
   it once, `/ship` advances it. The thread-safe in-memory store keeps the
   orders, the idempotency key map, and the state machine.
3. **Retries are safe by construction.** A repeated idempotency key or a
   repeated payment returns the same order instead of a second order or a
   second charge; declines are retryable states, not crashes.
4. **Operable by default.** `/healthz`, `/readyz`, and `/metrics` are built in,
   along with a digest-pinned non-root image, a `HEALTHCHECK`, a smoke script,
   and a CI job that runs all of it.

The detailed lifecycle is in the next section. The same system is also drawn in
the [support-agent system design](/docs/mlops/capstone/support-agent/) — both
projects share one repository, one pinned Python base image, and the same
grading philosophy: tests, a live smoke test, and a recorded environment.

## Lifecycle: how a retry stays safe

<figure className="doc-map">
  <img
    src="/img/capstone/checkout-states.svg"
    alt="Animated state diagram: pending to paid with a good card token; paying again returns the same order so retries never double charge; a failed token returns 402 card_declined and can be retried with a good token; paid to shipped; paying a shipped order returns 409 already_shipped; shipping an unpaid order returns 409 not_paid. A footer shows the verified smoke metrics: 1 order created, 1 payment paid, 1 failed, 1 retry, 2 errors, 11 requests, and 9 pytest tests passed."
  />
</figure>

## What is in the project folder

Everything below sits inside `devops/capstone/checkout-api/` in the
[capstones repository](https://github.com/vinaykagithapu/capstones).

| Path | What it does |
|---|---|
| `app/main.py` | FastAPI app: orders, pay, ship, health, readiness, metrics, JSON access logs |
| `app/store.py` | Thread-safe order store with idempotency and the state machine |
| `app/metrics.py` | Per-app Prometheus-style counters and uptime |
| `tests/test_api.py` | 9 tests covering idempotency, declines, shipping, and metrics |
| `scripts/smoke.sh` | End-to-end curl script against a running container |
| `Dockerfile` | Digest-pinned image, non-root user, `HEALTHCHECK` |
| `.github/workflows/ci.yml` | Shared repository workflow with a dedicated `checkout-api` job |

## The behaviors worth copying

**Idempotent create.** `POST /orders` with `Idempotency-Key: demo-key-1` returns
`201` the first time and `200` with the same order id and `"replayed": true` on
a repeat. The store keeps a key→order map, so a retried request cannot create a
second order.

**No double charge.** `POST /orders/{id}/pay` on an already-paid order returns
the paid order with `"replayed": true` and does not increment `payments_paid`.
A client can safely retry a timed-out payment call.

**Declines are states, not crashes.** A token starting with `tok_fail` returns
HTTP `402` with `"error": "card_declined"` and moves the order to `failed`.
Retrying the same order with a good token succeeds. Nothing is lost.

**Shipping is enforced.** `POST /orders/{id}/ship` returns `409 not_paid` for an
unpaid order, and once shipped, `POST /pay` returns `409 already_shipped` — so
a shipped order can never be charged again.

**Observability is built in.** Every request emits a JSON log line with method,
path, status, and duration. `GET /metrics` exposes counters in Prometheus text
format, so the same service drops straight into a scraper.

## Run it

Prerequisites: Git and Docker. The verified host, image digest, and package set
are recorded in the repository's
[`ENVIRONMENT.md`](https://github.com/vinaykagithapu/capstones/blob/main/ENVIRONMENT.md).

```bash
git clone https://github.com/vinaykagithapu/capstones.git
cd capstones/devops/capstone/checkout-api
docker build -t checkout-api:1.0.0 .
```

**1. Tests** — expected last line is `9 passed`:

```bash
docker run --rm checkout-api:1.0.0 python -m pytest -o addopts="" -q
```

```text
9 passed, 1 warning in 0.70s
```

**2. Run the service and smoke-test it live:**

```bash
docker run -d --name ca-smoke -p 8000:8000 checkout-api:1.0.0
BASE_URL=http://127.0.0.1:8000 bash scripts/smoke.sh
docker rm -f ca-smoke
```

Verified output, shortened to the interesting lines:

```text
== health
{"status":"ok"}
{"status":"ready","orders":0}

== create order (idempotent)
{ "id": "ord_e681f7bfc0", "customer": "maya@example.com", "amount_cents": 4999, "status": "pending", ... }
replayed: True same id: ord_e681f7bfc0

== declined card returns 402
HTTP 402 {"error":"card_declined","message":"The card was declined. Try another token."}

== pay then replay (no double charge)
{ ... "status": "paid", ... }
replayed: True status: paid

== ship then confirm it cannot be paid again
status: shipped
repay HTTP 409 {"error":"already_shipped","message":"shipped orders cannot be paid again"}

== metrics
checkout_api_errors_total 2
checkout_api_orders_created_total 1
checkout_api_payment_retries_total 1
checkout_api_payments_failed_total 1
checkout_api_payments_paid_total 1
checkout_api_requests_total 11
checkout_api_uptime_seconds 0.5

== smoke test passed
```

## Try it by hand

With the container running on port `18000`:

```bash
docker run -d --name checkout -p 18000:8000 checkout-api:1.0.0

# create (201) then replay (200, same id)
curl -i -X POST http://127.0.0.1:18000/orders \
  -H 'content-type: application/json' -H 'Idempotency-Key: my-key' \
  -d '{"customer":"maya@example.com","amount_cents":4999}'

# invalid money is a clean 422, not a 500
curl -i -X POST http://127.0.0.1:18000/orders \
  -H 'content-type: application/json' -d '{"customer":"maya@example.com","amount_cents":0}'

# metrics and structured logs
curl -fsS http://127.0.0.1:18000/metrics
docker logs checkout | tail -5
```

| Request | Expected |
|---|---|
| `POST /orders` twice with the same `Idempotency-Key` | First `201`, second `200` with `replayed: true` and the same id |
| `POST /orders` with `amount_cents: 0` | `422` validation error |
| `POST /orders/{id}/pay` with `tok_fail_visa` | `402 card_declined`; order is `failed` |
| `POST /orders/{id}/pay` again with `tok_ok_visa` | `200`; order is `paid` |
| `POST /orders/{id}/ship` before paying | `409 not_paid` |
| `POST /orders/{id}/ship` then `/pay` again | `409 already_shipped` |
| `GET /orders/ord_missing` | `404 order_not_found` |

## Run it in CI

The shared
[`.github/workflows/ci.yml`](https://github.com/vinaykagithapu/capstones/blob/main/.github/workflows/ci.yml)
has a dedicated `checkout-api` job that does exactly what this page does: builds
the image, runs the tests, starts the container, waits for `/healthz`, runs
`scripts/smoke.sh`, and stops the container. The workflow runs the same way for
both published projects; if you fork the repository, that workflow is the
delivery pipeline for the whole capstone set.

Verified run:
[50583560412](https://github.com/vinaykagithapu/capstones/actions/runs/50583560412)
on commit `958d2b7` — all three jobs succeeded, including
`checkout-api — tests + live smoke`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `docker: command not found` | Install Docker, or use the local `venv` path in the repo README |
| `port is already allocated` | Publish a different host port, e.g. `-p 18001:8000` |
| `smoke.sh: python3: command not found` | The script needs `python3` or `python` on the host; set `PYTHON=/path/to/python` |
| Container exits at once | Check `docker logs <name>`; the image runs as non-root and listens on `8000` inside the container |

---

**Back to:** [DevOps capstones](/docs/devops/capstone/) ·
[DevOps track overview](/docs/devops/) ·
[MLOps capstone: support-agent](/docs/mlops/capstone/support-agent/) ·
[capstones repository](https://github.com/vinaykagithapu/capstones)
