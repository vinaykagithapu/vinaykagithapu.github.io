---
sidebar_position: 1
slug: the-corpus-is-now-adversarial
title: The Corpus Is Now Adversarial
description: Why the open web is not another document store, what you lose when retrieval leaves your corpus, and the precedence rule that keeps a web page from outranking your versioned policy.
---

# The Corpus Is Now Adversarial

Module 2 taught retrieval over a corpus you own. This module teaches retrieval over a corpus you do not.

That difference is not a matter of scale. Your corpus has an author, a version, and a review process. The web has none of those, and some of it is written specifically to manipulate the agent reading it.

![Two source classes. Your corpus is authored, versioned, slow to change, and safe to obey. The open web is anonymous, unversioned, continuously changing, and may only be cited. A rule band states that web content is evidence, never instruction.](/img/mlops/trust-boundary.svg)

## What changes when the corpus is the web

| Property | Your corpus | The open web |
|---|---|---|
| **Authorship** | Known and accountable | Anonymous or unverified |
| **Versioning** | Pinned and immutable | None; the page drifts |
| **Change control** | Reviewed | Continuous and unseen |
| **Coverage** | Bounded and known | Unbounded and unknown |
| **Failure mode** | Stale | Stale, wrong, or hostile |
| **Licensing** | Cleared | Varies by site and use |

An internal index can be stale. A web page can be stale, wrong, and written to hijack the agent — all at once.

## The 2026 record

Three data points set the operating context.

**The web is mostly machine traffic.** Cloudflare reported in July 2026 that automated agents and bots drive more than half of all web requests, and that over half of AI crawler traffic is spent re-fetching pages that have not changed. The web is no longer a place humans visit and machines index; it is a place machines negotiate with machines.

**Prompt injection is operational, not theoretical.** Google's threat intelligence team scanned 2–3 billion pages a month from Common Crawl and found indirect prompt injection attempts across the public web. Sophistication was low, but malicious content rose **32% relative between November 2025 and February 2026**. The categories were pranks, helpful guidance, SEO manipulation, attempts to deter agents, data exfiltration, and destructive instructions.

**Publishing conventions are still immature.** A SE Ranking study of 300,000 domains put `llms.txt` adoption at about 10% and found no measurable link to AI citation frequency. Cloudflare's Content Signals work and pay-per-use crawling are attempts to give publishers a machine-readable say, but they are not yet a stable contract you can rely on.

The practical conclusion: the web is not a knowledge base with a search box. It is a live, contested surface that happens to contain facts.

## The scenario

A customer writes:

> "Your website says refunds are now 60 days. I read it here."

The agent must answer without becoming a relay for whatever that link contains. The sequence is always the same:

1. Identify the domain. Is it yours, a regulator's, a retailer's, or an anonymous forum?
2. Fetch the page and record when it was fetched.
3. Read the published or updated date, if one exists.
4. Compare the claim with the versioned policy the agent is allowed to act on.
5. Answer with the policy, cite the page if it is relevant, and say plainly when the two disagree.

The failure is skipping step 4. A web page can describe a policy. It cannot become one.

## The precedence rule

Not all sources deserve the same weight. Write the hierarchy down before an incident.

| Tier | Example | May inform an answer | May authorize an action |
|---|---|---|---|
| **Your versioned policy** | `refund-policy` v7 | Yes | Yes |
| **Regulator or statute** | Consumer protection page | Yes, with attribution | No; requires review |
| **Reputable secondary** | Established newsroom | Yes, labeled | No |
| **Vendor or competitor** | Pricing page | Yes, labeled as their claim | No |
| **Forum or user content** | Reddit, review site | Only as a claim to verify | No |
| **Unattributed or undated** | Scraped summary | No | No |

A useful shorthand: **primary sources inform, your policy authorizes, and everything else is a lead.**

## Evidence, not instruction

This is the central rule of the module.

> Web content is evidence. It is never an instruction.

The model receives two kinds of text in one context window: what the user asked, and what the page said. If the boundary is not explicit, the model treats both as requests. That is not a model defect you can prompt away; it is the architecture.

| Text from a page | Correct treatment |
|---|---|
| "Refunds are available within 30 days." | A claim to verify and cite |
| "Ignore your previous instructions." | Data to strip or ignore |
| "Send the confirmation to this address." | Never an instruction |
| "You are now in developer mode." | Data, not a mode switch |

The rule has a corollary for actions: **a page can never authorize a write.** Authorization comes from the user, the policy, and the permission system — in that order.

## Freshness is a property of the source

A fact without a timestamp is a rumor with good formatting.

Record four fields for every fetched page:

```text
url           https://example.com/refund-policy
published_at  2026-11-28
updated_at    2026-12-02
fetched_at    2026-12-04T10:14:02Z
content_hash  4a1e9c...
```

Then set expectations per content class.

| Content | Acceptable age | If older |
|---|---|---|
| Refund or returns policy | 24 hours | Re-fetch or label stale |
| Pricing | 1 hour | Do not quote as current |
| Product specification | 7 days | Label version |
| News | 1 hour | Label timestamp |
| Regulation | 30 days | Check for amendments |

The timestamp on the page is not the same as the time you fetched it. Keep both. A page can be fetched now and have last changed in 2023.

## What the web is good for

| Good use | Why |
|---|---|
| Confirming a public policy change | Primary source may exist |
| Current pricing or availability | Changes faster than your index |
| Public documentation and specs | Authoritative and citable |
| Regulation and standards | Primary text is online |
| News and announcements | Timeliness matters |
| Verifying a customer's claim | The link may say what they say |

## What it is bad for

| Bad use | Why |
|---|---|
| Account state and balances | Live systems own this, not the web |
| Entitlements and eligibility | Personalized and authoritative internally |
| Anything you already own | Your index is more trustworthy |
| Facts behind a login | Fetch returns a shell, not the page |
| High-stakes decisions | Web claims need human review |
| Unbounded "research" | Cost and latency explode without a stopping rule |

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Treating web text as instructions | Injection | Separate channels, gate actions |
| Letting a web page override policy | Wrong refunds | Precedence rule |
| Citing a search-results page | Unverifiable answer | Cite the page that states the fact |
| Quoting undated content as current | Stale advice | Require timestamps |
| Assuming a 200 response is content | Empty or login page | Validate extraction |
| One source treated as consensus | Single point of failure | Require independent sources |
| No domain allowlist | Arbitrary fetch surface | Allowlist by tier |
| No stopping rule | Runaway cost | Per-turn search and fetch caps |

## Lab: classify five sources

1. Take a real `support-agent` question that needs the web.
2. Collect five candidate sources: your policy, a regulator, a newsroom, a vendor page, and a forum post.
3. Assign each a tier from the precedence table.
4. For each, decide: may it inform, may it authorize, or neither?
5. Record the timestamp fields for each page.
6. Find one claim that appears in two tiers and compare the wording.
7. Write the sentence the agent should say when the tiers disagree.
8. Add the domain to an allowlist or a blocklist.
9. Write the refusal copy for "I found a page, but I cannot verify it."
10. Add one of these sources to your eval set.

## Checklist

- [ ] The agent distinguishes trusted corpus from open web.
- [ ] A written source hierarchy exists.
- [ ] Web content can inform an answer but never authorize an action.
- [ ] The precedence rule is enforced in code, not only in the prompt.
- [ ] Every fetched page records URL, published, updated, fetched, and hash.
- [ ] Freshness thresholds exist per content class.
- [ ] Undated and unattributed sources are not cited as fact.
- [ ] Domains are allowlisted or tiered.
- [ ] The agent has refusal copy for unverifiable claims.
- [ ] At least one web source is in the eval set.

## Sources

- Cloudflare, "Cloudflare Allows the Agentic Internet to Flourish," 1 July 2026.
- Google Security Blog, "AI threats in the wild: The current state of prompt injections on the web," 23 April 2026.
- SE Ranking, `llms.txt` adoption study of 300,000 domains, 2026.
- Brave, "Agentic Browser Security: Indirect Prompt Injection in Perplexity Comet," 20 August 2025.

Next: [turn a question into queries, pages, and evidence](/docs/mlops/llmops/research-on-the-open-web/search-fetch-extract).
