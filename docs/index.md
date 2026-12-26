---
sidebar_position: 0
slug: /
sidebar_label: Start Here
title: Tutorials
description: "A production-grade syllabus across MLOps, DevOps, Security, and AI Tools — 196 pages, four tracks, and runnable capstone projects from one repository."
image: /img/social/tutorials.png
hide_title: true
---

import {TrackProgress} from '@site/src/components/Progress';

<div className="site-hero site-hero--docs">

<p className="site-eyebrow">Tutorials · 4 sections · 196 pages</p>

<h1 className="site-hero-title">Learn by building <span className="site-gradient-text">the real system</span></h1>

<p className="site-hero-lead">Four connected sections — <strong>MLOps</strong>, <strong>DevOps</strong>, <strong>Security</strong>, and <strong>AI Tools</strong> — written from production practice. Every track builds on real systems, starts from the failure it prevents, draws the model, and ends with something you can run — then the capstones give you the code.</p>

<div className="site-hero-chips" aria-label="Sections and page counts">
  <span className="site-hero-chip">MLOps · 68 pages</span>
  <span className="site-hero-chip">DevOps · 47 pages</span>
  <span className="site-hero-chip">Security · 41 pages</span>
  <span className="site-hero-chip">AI Tools · 39 pages</span>
  <span className="site-hero-chip">Capstones · 4 tracks · 4 projects</span>
</div>

<div className="site-hero-actions">
  <a className="button button--primary button--lg" href="#start-by-role">Start by role</a>
  <a className="button button--secondary button--lg" href="#the-curriculum-map">See the curriculum map</a>
  <a className="button button--secondary button--lg" href="/docs/mlops/capstone/support-agent/">Run the capstone</a>
</div>

</div>

<TrackProgress prefix="/docs" label="Overall progress" showReset />

## The curriculum map

<figure className="doc-map">
  <img
    src="/img/devsecops/docs-curriculum-map.svg"
    alt="Animated curriculum map: MLOps runs on support-agent and feeds Securing AI Agents; DevOps runs on checkout-api and feeds Securing the Pipeline. AI Tools is the toolchain used across every track."
  />
</figure>

Four sections, each grounded in real systems. **MLOps** follows `support-agent` from fundamentals and data preparation through the eight-module LLMOps track. **DevOps** follows `checkout-api` from the first commit to a platform team. **Security** picks both up: it hardens `support-agent` across seven modules, protects the pipeline that ships `checkout-api`, and ships `toolgate` as its capstone. **AI Tools** is the toolchain underneath all of them, with `modelmux` as its capstone.

Read a section on its own or follow the arrows. The patterns transfer to any stack — the examples just keep the explanations concrete.

## Start by role

Pick the card that sounds like your job. Each one links to the first page of the path, with the track map a click away.

<div className="track-grid track-grid--animated">

<div className="track-card">
  <span className="track-icon" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 5a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3.5 3.5 0 0 0-2 3.2A3.5 3.5 0 0 0 6 14.5a3 3 0 0 0 3 3h1.5" />
      <path d="M12 5a3 3 0 0 1 3-3 3 3 0 0 1 3 3 3.5 3.5 0 0 1 2 3.2 3.5 3.5 0 0 1-2 6.3 3 3 0 0 1-3 3h-1.5" />
      <path d="M12 5v14" />
    </svg>
  </span>
  <span className="track-kicker">Platform &amp; ML engineer</span>
  <span className="track-title">MLOps</span>
  <span className="track-text">You own the model lifecycle and the LLM application in production. Cover the fundamentals and the data pipeline, then the eight-module LLMOps track — evals as CI, context, tools, observability, cost, rollout, and research on the open web.</span>
  <TrackProgress track="mlops" compact />
  <span className="track-actions">
    <a href="/docs/mlops/mlops-fundamentals/getting-started/">Start MLOps Fundamentals →</a>
    <a href="/docs/mlops/">Track overview</a>
  </span>
</div>

<div className="track-card">
  <span className="track-icon" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
    </svg>
  </span>
  <span className="track-kicker">DevOps &amp; SRE</span>
  <span className="track-title">DevOps</span>
  <span className="track-text">You own the path from commit to production. Nine modules walk <code>checkout-api</code> through the delivery loop and DORA metrics, containers, CI/CD, infrastructure as code, Kubernetes, GitOps, observability, reliability, and platform engineering.</span>
  <TrackProgress track="devops" compact />
  <span className="track-actions">
    <a href="/docs/devops/foundations/what-is-devops/">Start DevOps Foundations →</a>
    <a href="/docs/devops/">Track overview</a>
  </span>
</div>

<div className="track-card">
  <span className="track-icon" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 1 1 8 0v3" />
      <path d="M12 14.5v2.5" />
    </svg>
  </span>
  <span className="track-kicker">Security engineer</span>
  <span className="track-title">Security</span>
  <span className="track-text">You secure systems that act. The agent track starts from what an agent can do, then removes authority across injection, tools, data, and identity before adding guardrails. The pipeline page covers the system that hands agents their credentials.</span>
  <TrackProgress track="security" compact />
  <span className="track-actions">
    <a href="/docs/security/securing-ai-agents/the-agent-threat-model/what-changes-when-software-has-agency/">Start the threat model →</a>
    <a href="/docs/security/pipeline-security/">Securing the Pipeline</a>
  </span>
</div>

<div className="track-card">
  <span className="track-icon" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="m12 3 1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3Z" />
      <path d="M18 15l.9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9L18 15Z" />
    </svg>
  </span>
  <span className="track-kicker">Developer &amp; AI power user</span>
  <span className="track-title">AI Tools</span>
  <span className="track-text">You want agents working in your terminal today. Start with OpenCode, run several agents in parallel with Herdr, take a runtime apart with DeepSeek Harness, and dictate anywhere with Hex — plus Cursor and Claude Code for comparison.</span>
  <TrackProgress track="ai-tools" compact />
  <span className="track-actions">
    <a href="/docs/ai-tools/opencode/what-is-opencode/">Start with OpenCode →</a>
    <a href="/docs/ai-tools/">Compare the tools</a>
  </span>
</div>

<div className="track-card">
  <span className="track-icon" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7.5 12 3l8 4.5v9L12 21l-8-4.5v-9Z" />
      <path d="m4 7.5 8 4.5 8-4.5" />
      <path d="M12 12v9" />
    </svg>
  </span>
  <span className="track-kicker">Hands-on builder</span>
  <span className="track-title">Capstones</span>
  <span className="track-text">Four runnable projects from one repository, each opening with its complete system design: LLMOps <code>support-agent</code> in seven stages, DevOps <code>checkout-api</code> with retry-safe payments and live smoke tests, Security <code>toolgate</code> with default-deny tool calls, a $200 auto-refund cap in code, human approval, and a hash-chained audit log, and AI Tools <code>modelmux</code> with alias routing, provider fallback and circuit breaking, integer-cent daily budgets, a response cache, SSE streaming, and prompt-hash traces.</span>
  <span className="track-actions">
    <a href="/docs/mlops/capstone/support-agent/">Start support-agent →</a>
    <a href="/docs/ai-tools/capstone/modelmux/">AI Tools modelmux</a>
    <a href="/docs/security/capstone/toolgate/">Security toolgate</a>
    <a href="/docs/mlops/capstone/">All capstones</a>
  </span>
</div>

</div>

## What's new

- **[Capstones](/docs/mlops/capstone/)** — All capstone projects now live in one repository, `vinaykagithapu/capstones`, organized as `<track>/capstone/<project>/`. Each project's first page opens with its complete system design and animated diagram: [support-agent](/docs/mlops/capstone/support-agent/) (LLMOps, seven stages, 46 tests, 29/29 evals, 162.6 req/s at three replicas), [checkout-api](/docs/devops/capstone/checkout-api/) (DevOps, idempotent payments, 9 tests, live smoke), [toolgate](/docs/security/capstone/toolgate/) (Security, default-deny tool calls, $200 auto-refund cap in code, human approval, 63 tests, 120-request load test), and [modelmux](/docs/ai-tools/capstone/modelmux/) (AI Tools, alias routing, provider fallback and circuit breaker, integer-cent daily budgets, response cache, SSE streaming, prompt-hash traces, 129 tests, 15/15 evals, 120-request load test).
- **[Securing AI Agents](/docs/security/securing-ai-agents/track-map/)** — Seven modules, 36 pages: the agent threat model, prompt injection, tool and action security, data protection, agent identity, guardrails, and the security program.
- **[Securing the Pipeline](/docs/security/pipeline-security/)** — One page on the CI/CD system that holds the credentials: OIDC identity, provenance gates, log hygiene, and a tested break-glass plan.
- **[LLMOps](/docs/mlops/llmops/track-map/)** — Eight modules on taking an LLM application from demo to production, all on `support-agent`.
- **[DevOps](/docs/devops/)** — Nine modules and the `checkout-api` capstone, from the delivery loop to platform engineering.

## How each track is built

- **Grounded in real systems.** `support-agent` for MLOps/LLMOps and the Security agent track, `checkout-api` for DevOps and pipeline security, with every track ending in a runnable capstone: `support-agent` (MLOps), `checkout-api` (DevOps), `toolgate` (Security), and `modelmux` (AI Tools). No disconnected toy snippets.
- **The same rhythm in every module.** The failure it prevents, the model that explains it, a hand-drawn figure, the controls or commands, the mistakes people make, a lab, and a checklist.
- **Paced to be read straight through.** Each page ends with the next one, and every track map lists the full order on a single screen.
- **Visuals that explain, not decorate.** Diagrams are hand-authored SVGs on a dark ground; motion is used only where it shows flow, and it stops under `prefers-reduced-motion`.

:::tip Pick a path, not a pile
Start with the card closest to the work you own. Each card links to the first page; when you finish a page, the next link carries you forward.
:::
