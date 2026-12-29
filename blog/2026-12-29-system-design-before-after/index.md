---
slug: system-design-before-after
title: "System Design, Before and After: Six Upgrades, One Diagram Each"
description: What system design is, where it lives in a real product, and six before-and-after upgrades — app tier, cache, database, queue, assets, and telemetry — each with the symptom that forced it, the data that proved it, and the mechanism that fixed it.
authors: [vinay]
tags: [system-design, devops, cloud]
---

Most system design advice arrives as a finished picture: load balancer, cache, queue, replicas, a box labelled "monitoring". It looks inevitable. It isn't. Every box in that picture was added by someone who was paged at a specific hour, opened a specific graph, and moved exactly one boundary.

This post rebuilds the picture in that order. It starts from the system almost everybody ships first — one server, one database, nobody watching either — and makes six upgrades, one at a time.

<!-- truncate -->

For each upgrade: **the issue**, **the data that proves it**, **the change**, and **how the fix works**. Every chapter has one diagram with a before lane and an after lane, so you can see the change instead of imagining it.

**On the numbers.** Figures inside the diagrams — request rates, page weights, timeouts — are illustrative shapes of what a dashboard would show. They are not benchmarks of your system, and you should not copy them. The shapes are what matter: which line moves, and how it moves relative to the others.

## What system design actually is

System design is the set of decisions about three things:

1. **Where work happens.** Which process answers a request, and what it is allowed to do before it answers.
2. **Where truth lives.** Which copy of the data is authoritative, and what happens to the others.
3. **How the system behaves when a piece is missing.** Not *if* — which piece, and what the user sees while it is gone.

Everything else is a consequence. A cache is a decision about where truth lives. A queue is a decision about where work happens. A replica is a decision about the second question and the third at the same time.

It is **not** microservices, Kubernetes, or picking a database vendor. A single process with a clear boundary is better design than six services that share a database and blame each other. And it is not the whiteboard exercise from an interview — the interview version is a compressed simulation of the real thing, which is a series of small, reversible, evidence-driven moves.

## Where system design lives

Five places, and they are the five columns of the diagram at the end of this post:

| Where | What it holds | Fails by |
|---|---|---|
| **Edge** | DNS, TLS, CDN, load balancer | Serving stale bytes, or sending traffic to a dead node |
| **App tier** | The request handlers | Running out of CPU, or holding state that pins a user to one process |
| **State** | Database, cache, object storage | Locks, connections, disk, and disagreement between copies |
| **Async** | Queue, workers, scheduled jobs | Losing work silently, or doing it twice |
| **Telemetry** | Metrics, logs, traces | Being absent exactly when you need it |

The point of naming the five is that a failure belongs to one of them. When you cannot say which, you do not have a design yet — you have a deployment.

## How it works: one loop, six times

The loop is always the same, and it is boring on purpose:

**Measure → name the constraint → move one boundary → measure again.**

The last step is the one people skip. If you add a cache and the cache hit ratio never becomes a number you watch, you did not fix anything; you added a place for stale data to hide. The measurement that justified a change has to move when the change lands, or the change was a guess.

Here is the whole post in one table — read it as a lookup, then read the chapters for the mechanism:

| What you see | What it usually means | First move |
|---|---|---|
| p50 flat, p95 climbing as traffic grows | Requests queueing behind one saturated process | Two stateless instances behind a balancer |
| Database read rate tracks page views 1:1 | The same rows read again and again | Cache-aside with a bounded TTL |
| Writes block reads; connections pinned at the cap | One node doing two jobs | Connection pooler, then read replicas |
| Timeouts at a fixed 30s; the same side effect twice | Slow work inside the request | Queue, job id, idempotent retry |
| Page weight in megabytes; `no-store` on assets | Every visit re-downloads the origin | Hashed names, sized files, an edge |
| Outages arrive as support tickets | No telemetry | One request id, three stores |

## The day-one system

![Before and after: a single server running the app, its jobs, Postgres and the uploads folder; below it, the same app split into four roles that can fail separately — a stateless app tier, a managed database, object storage and a telemetry sink, with panels for the signal you see first and how the first fix works](./01-baseline.svg)

This is not a strawman. It is the correct design at this size, and it will carry a surprising amount of traffic. One VM runs the web app, a cron job or two, and nginx. Postgres and the uploaded files live on the same disk. There is no dashboard, because there is nothing to compare against yet.

Three things are already true, and they will each become an outage:

- **One process.** A deploy, a crash, or an out-of-memory kill is downtime. There is no second copy to serve from.
- **One disk.** Uploads and the database share a filesystem. A user uploading a large file can fill the disk that holds the write-ahead log.
- **No telemetry.** The first alert is a message from a user, and it arrives with no request id, so the investigation starts by guessing.

The honest framing: at ten users, none of this matters. The design work begins when one of those three becomes measurable — and the job is to fix *that one*, not all three at once.

## Upgrade 1 · The app tier stops being one process

![Before and after: a single app process holding sessions in memory with CPU pinned, then a load balancer with health checks in front of two identical stateless instances sharing a session store, with panels for the signal in the data and how the fix works](./02-app-tier.svg)

**The issue.** Every request is handled by the same process, on the same core, and that process also remembers who you are. Adding CPU helps once. After that, throughput stops rising while latency keeps climbing, because requests are now waiting for a turn rather than for a resource.

**The data.** Two lines on the same graph tell the whole story. Requests per second goes flat — it does not fall, it *stops rising* — while CPU sits at its limit. And the latency percentiles separate: p50 stays comfortable, p95 and p99 climb steadily with concurrency. That divergence is the signature of a queue. A slow dependency moves every percentile together; a saturated process stretches only the tail, because most requests still get through quickly and a growing minority wait behind the slow ones.

The second piece of evidence is behavioural, not graphical. A restart logs everyone out, and every deploy is a scheduled outage — both are direct consequences of state living inside the process you are replacing.

**The upgrade.** Put a load balancer in front of two identical instances, give it a health endpoint, and move the session out of process memory into a shared store. Nothing else changes.

**How it works.** The balancer holds the list of healthy nodes and spreads connections across them; when a node fails its health check, it leaves the rotation and its share is redistributed. Because no instance holds anything that only exists on that instance, any node can serve any request, so a rolling restart becomes invisible: take A out, replace it, put it back, then do B. Scaling becomes a number to change rather than a rewrite.

**The trade-off.** One more hop of latency, and one more service to keep alive. The session store becomes a dependency that did not exist, and if it dies, everyone is logged out at once — which is why it usually gets the same care as the database.

The tell that you skipped a step: adding instances does not help, because they all still write to local disk or hold the session themselves.

## Upgrade 2 · Stop asking the database the same question

![Before and after: every page view running the same query against one database, then a cache-aside read path where a hit returns from memory and a miss reads the database once, fills the key, and invalidates it on write, with panels for the signal and the mechanism](./03-cache.svg)

**The issue.** Read traffic is rarely diverse. A small number of rows — the homepage feed, the product catalog, the current user's profile — is read thousands of times between changes. Every one of those reads costs a query, a connection, and a lock.

**The data.** Two measurements make it undeniable. First, database read rate moves in lockstep with page views: the two lines are the same line, scaled. Second, the slow query log is dominated by a handful of statement hashes — the top three statements account for most of the time, and they are the ones you would have guessed. When both are true, the workload is repetitive, which means it is cacheable.

The metric you gain by fixing it is the cache hit ratio, and it is worth deciding in advance what "good" means for your workload, because a cache with a 20% hit ratio is a second database with a correctness problem.

**The upgrade.** Cache-aside: the app asks the cache first. On a hit it returns immediately; on a miss it reads the database, stores the result under a key with a time to live, and returns.

**How it works.** The read path is *memory → database → fill*. The write path is *change the row, then delete the key* — in that order, never the reverse, because deleting first opens a window where another request repopulates the cache with the value you are about to overwrite. A short TTL bounds how wrong the cache can be if an invalidation is ever missed, which turns a correctness bug into a latency blip.

Two details separate a demo from production. **Single-flight**: when a hot key expires, hundreds of concurrent requests miss at once, and without collapsing them into one in-flight query you have replaced a steady load with a spike — the stampede. **Versioned keys**: `resource:{id}:v{n}` makes invalidation a matter of bumping a number instead of hunting every place a key might have been written.

**The trade-off.** A TTL budget to choose and defend, one more service to run, and one new class of bug — stale reads — that only appears under load. The cache is never the source of truth: if it disappears, the site must get slower, not wrong.

## Upgrade 3 · Reads and writes stop competing

![Before and after: one primary serving reads and writes on the same locks with the connection pool at its ceiling, then a transaction pooler in front of a write primary and two read replicas, with notes on replication, failover loss, and sharding as a last resort](./04-database.svg)

**The issue.** The database is doing two jobs with opposite requirements. Writes need ordering and a single writer. Reads need parallelism and want many cheap copies. Running both on one node means a migration or a burst of writes can stall every page that touches that table.

**The data.** Three signals, in increasing order of seriousness:

- **Lock waits.** The same queries appear as waits rather than as work: time spent blocked on a row another transaction holds.
- **Connections pinned at the cap.** The pool sits at its maximum and new requests queue for a connection that is not doing anything useful — often because it is idle inside a transaction.
- **Write latency pulling read latency up with it.** When the two lines move together, they are not independent workloads; they are one queue.

The fourth signal is the quiet one: disk growth. It fails last and worst, because a full disk does not degrade — it stops.

**The upgrade.** Three moves, in order. Index the queries that dominate the log. Put a transaction-mode pooler in front of the database so that thousands of app connections multiplex onto a few dozen real ones. Then add read replicas and send read-only queries to them, keeping every write on the primary.

**How it works.** The pooler decouples connection count from concurrency: a client holds a logical connection, and the pooler hands it a physical one only for the duration of a transaction. The primary streams its write-ahead log to each replica, and the replicas replay it, so a read on a replica sees the database as it was a moment ago — the replication lag.

That lag is the whole cost of the design, and it is a *correctness decision*, not a performance one. A user who saves a change and immediately reloads may hit a replica that has not caught up and see their own edit missing. The standard fix is **read-your-writes routing**: after a write, pin that user's reads to the primary for a few seconds, or track the log position they must reach. Failover has the same shape — promoting a replica loses whatever had not replicated yet, so the honest statement is "we lose the last fraction of a second of writes", not "we lose nothing".

**The trade-off.** Lag you must route around, a second copy that is not a backup (it replicates your mistakes in near real time), and more moving parts to monitor. Sharding by tenant is the next step and a much bigger one: cross-shard joins become your problem, and moving a tenant becomes a migration. Do it when one primary cannot hold the write rate — not before.

## Upgrade 4 · Slow work leaves the request

![Before and after: an export running email, PDF and image work inline until the request times out, then a job row written in one transaction, a 202 response, workers claiming jobs under a row lock, retry with backoff, and a dead-letter box, with panels for the signal and the mechanism](./05-queue.svg)

**The issue.** Some work is slow and nobody is waiting for its result: sending the confirmation email, rendering the PDF, resizing the thumbnail, syncing to a third party. Doing it inside the request means the user waits for it, the connection holds a database lock while it runs, and any timeout discards the work with no record that it ever started.

**The data.** The signature is unusual and easy to miss:

- **p95 latency sits exactly at the client or proxy timeout.** Not near it — *at* it, because the slowest requests are being cut off at that boundary rather than completing.
- **The same user action appears more than once** in the logs, seconds apart, because the browser or the client retried after the timeout.
- **Side effects duplicate.** Two emails, two PDFs, two charges. This is the expensive one, and it is the reason the queue is a durability feature rather than a speed trick.

The distinguishing question: is the work slow, or is it *waiting*? If the export takes 28 seconds of real CPU, no queue makes it faster. What the queue changes is who waits, and whether a failure is recorded.

**The upgrade.** The request writes one job row and returns `202 Accepted` immediately. A worker claims the job, does the work, and marks it done. Failures are retried with backoff, and a job that keeps failing is parked in a dead-letter queue where a human can look at it.

**How it works.** The claim is the interesting part. Two workers must not pick up the same job, so the claim is a single atomic statement — in Postgres, `UPDATE ... WHERE state = 'queued' ... FOR UPDATE SKIP LOCKED RETURNING *`, which lets worker B skip the row worker A is already holding instead of blocking behind it. Delivery is therefore **at-least-once**: a worker can crash after doing the work but before marking it done, and the job will be retried.

That is why **idempotency** is not optional. Key the side effect by the job id — one row per unit of work, an upsert rather than an insert — so a retry rewrites the same record instead of sending the email again. Backoff with jitter (1s, 5s, 30s, plus randomness) keeps a failing dependency from being hammered by every worker at once. After a fixed number of attempts the job goes to the dead-letter queue, and the alert fires on *that*, not on each retry.

**The trade-off.** A worker to run, a schedule to keep, a retention policy for finished jobs, and one more place where a bug is invisible unless something watches it. The dead-letter queue is only useful if someone owns it — an unread dead-letter queue is a slower way of losing work.

## Upgrade 5 · Assets leave the origin

![Before and after: eight images re-downloaded from the app server with no cache headers, then a build step producing hashed AVIF and WebP at several widths into an object store served by a CDN edge, with panels for the signal and the mechanism](./06-assets.svg)

**The issue.** The largest bytes a user downloads are almost never the HTML your app renders. They are images, fonts, and JavaScript. Serving them from the application server means the origin's bandwidth is the ceiling for every visitor, and one original file is sent to every screen size.

**The data.** Two lines and one header:

- **Page weight in megabytes while the document is in kilobytes.** The ratio tells you where the win is before you touch any code.
- **`Cache-Control` says `no-store`, or nothing at all.** If the header is absent, browsers guess, and proxies guess differently.
- **Repeat-visit transfer equals origin egress.** If a returning visitor downloads the same bytes again, nothing anywhere is caching.

The waterfall view completes the argument: images queued behind the document, each one a full round trip to the origin before the first pixel appears. On a slow connection, that queue *is* the page load.

**The upgrade.** Move the files to object storage, put a CDN in front, produce several widths at build time, and name every file after a hash of its bytes.

**How it works.** The hash does the work. If the filename contains a digest of the content, the bytes behind a given URL can never change, so the response can be cached for a year with `immutable` and never purged by hand — a deploy simply produces new names. `srcset` with `sizes` lets the browser pick the width it needs, so a phone downloads the 400px file instead of the 1600px one. The CDN serves from an edge near the user; a hit never reaches the origin, and a miss reaches it once and is then cached.

**The trade-off.** A build step, a storage bucket, one more account to secure, and a deploy pipeline that must upload before it points at the new names. The rule to keep: **if the name never changes, the content must never change.** Break that once by overwriting a file in place and you will spend an evening explaining to users why the CSS is from last Tuesday.

## Upgrade 6 · The system answers questions about itself

![Before and after: six services writing separate plain-text logs with no request id, then app instances emitting spans through a collector into metrics, log and trace stores, with a panel on why one request id and why to alert on symptoms](./07-observability.svg)

**The issue.** You cannot fix what you cannot see, and you cannot compare this week to last week if nothing was recorded in the same shape twice. Plain-text logs from seven processes are not telemetry; they are seven piles of text that happen to share a clock.

**The data.** In the before system, there is no data — that *is* the finding. The evidence is what you cannot answer:

- Which service failed? The log has a stack trace and a timestamp, and nothing that ties it to the request a user made.
- How bad is it? Errors arrive one at a time as support messages. There is no rate to plot, so "bad" is an opinion.
- Is today different from yesterday? Without a baseline, no.

The moment you have two services, this becomes the most expensive gap in the system: every incident costs hours of guessing instead of minutes of reading.

**The upgrade.** Mint one request id at the edge, propagate it in a header, and keep it in every log line and span. Emit the three record types into a collector that forwards them to a metrics store, a log store, and a trace store.

**How it works.** The id is the join key. A **metric** is a number over time — a counter or a histogram — and histograms are how you get p95 rather than an average, because averages hide the requests that hurt. A **log** is a structured event, searchable by that id. A **trace** is the tree of spans for one request: which service called which, and how long each waited. Together they answer "what happened to request `abc123`" and "has p95 changed since Tuesday" without a deploy.

The second half of the upgrade is what you alert on. Alert on **symptoms** — error rate, latency against an objective — not on causes like CPU, because a CPU alert fires after users are already affected, and an alert on a cause routinely hides the outage the cause produced. The request id belongs in the error message the user sees, too: it turns a support thread into a single query.

**The trade-off.** A collector to run, a sampling policy (you cannot keep every span at volume), and a retention decision with a real bill attached. Cardinality is the classic trap: a metric labelled with a user id is not a metric, it is a memory leak.

A note on ordering: the request id costs one header on day one, which is why the first diagram stamps it at the edge. What waits is the three stores behind it — they only become worth running once there is more than one service to correlate.

## The assembled system

![The assembled system in five columns — edge, app tier, state, async jobs and telemetry — with six numbered chips restating the order of the upgrades, and panels listing what the design buys and what it costs](./08-assembled.svg)

Nothing in this picture is exotic. Every box is either a managed service or a process you can run on one machine. What changed is not the technology; it is that each failure now has an address.

- A crash lands in the app tier, and the balancer routes around it.
- A full disk lands in object storage or the database, separately, and neither takes the other down.
- A slow query lands in the replicas, where it can be read about later.
- A slow job lands in the queue, where it retries instead of timing out.
- A bad deploy lands in the metrics, before a user writes in.

And the cost is equally real: five more moving parts, each needing an owner, a configuration, and an alert. Every added hop is a new way to fail slowly. That is the actual trade: you are converting *unknown* failures into *known* ones, and paying for the privilege in operational surface area.

The discipline that keeps this honest is the order of the chips: **stateless app → cache reads → one writer → jobs leave → assets at the edge → one request id.** Adopt a move when its signal appears. Adopting it before is how a two-person project ends up maintaining a service mesh.

## The need for system design

Here is the argument for caring, without the interview framing.

**Growth converts into outages in a predictable order.** Every system has a first bottleneck, a second, and a third. If you do not know which one is next, you find out at the worst possible moment — during the launch, at the traffic spike, on the weekend. System design is how you learn the order in advance, because the order is a property of the design, not of your luck.

**Without a design, you cannot attribute a change to an effect.** Six upgrades in one deploy means six suspects and no evidence. One upgrade at a time, with the measurement that justified it, means every change is falsifiable — and the ones that did not help get reverted instead of becoming permanent.

**Cost follows the design, not the traffic.** Re-reading the same rows thousands of times, re-sending the same 1600px image to every phone, retrying the same failed job in a tight loop — these are design choices that show up on a bill. The cheapest architecture is usually the one that does not do work nobody asked for.

**And the failures get cheaper to discuss.** A design with named boundaries gives an incident a vocabulary: *this* is the app tier, *this* is the queue, *this* is lag. A design without them gives an incident a mood.

That is the real reason to learn this. Not to draw the finished picture, but to be the person who can look at a graph, say which boundary is saturated, and move exactly one of them.

## If you only do three things

1. **Make the app stateless and run two of them.** It is the smallest change that turns a deploy from an outage into a non-event.
2. **Stamp one request id at the edge and keep it in every log line.** It is one header now, and it is the difference between an hour and a day the first time something breaks.
3. **Write down the five boundaries — edge, app, state, async, telemetry — and which one each alert belongs to.** If an alert has no boundary, it belongs to no one.

## Where to go deeper

- [Why Observability](/docs/devops/observability/why-observability) — the three record types in more depth, and why sharing identity is the whole trick.
- [Designing for Failure](/docs/devops/reliability/designing-for-failure) — failure domains, timeouts, retry budgets, and idempotency as design decisions.
- [What is DevOps?](/docs/devops/foundations/what-is-devops) — the delivery loop these upgrades have to survive, and an audit checklist you can apply to any team.

Every diagram in this post is an SVG with `prefers-reduced-motion` respected, so it stays readable with animation off.
