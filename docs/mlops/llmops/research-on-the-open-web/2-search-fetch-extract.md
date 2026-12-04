---
sidebar_position: 2
slug: search-fetch-extract
title: Search, Fetch, Extract
description: How a research turn becomes queries, candidate pages, and clean evidence, where each stage fails, and why the search provider changes the economics of the whole loop.
---

# Search, Fetch, Extract

A search box returns links. A research agent returns evidence.

The difference is everything that happens between the question and the citation: planning the query, choosing which results to trust, fetching the page, removing the parts that are not content, and deciding when it has read enough.

![Seven stages, each with a latency budget and a characteristic failure: plan, search, select, fetch, extract, verify, cite. A benchmark note shows the same model with different search APIs scoring 33 to 75 on the Search Index, at 60 to 193 dollars per 1,000 tasks.](/img/mlops/research-pipeline.svg)

## The loop is the unit

A single search is cheap. The loop is what costs money and time.

```text
question
  → plan sub-questions
  → search
  → select candidates
  → fetch
  → extract
  → is the evidence sufficient?
      no  → refine the query, repeat
      yes → verify claims, cite, answer
```

Every iteration adds a search, one or more fetches, and the tokens of every page you put in context. That is why the provider matters more than its per-query price.

## What the 2026 benchmark shows

Artificial Analysis's launch run (August 2026) covered 11 search provider configurations across 7 providers, inside the same agent harness and the same model, changing only the search provider. The harness allowed 25 agent turns, up to 10 results per search, and two tools: `web_search` and `web_fetch`.

| Result | Range |
|---|---|
| Search Index (quality composite) | 33 without search → 75 best |
| Completed-task cost | $60 → $193 per 1,000 tasks |
| Completed-task latency | 15.1 s → 55.0 s |

Three lessons follow.

1. **Search is a capability multiplier.** The same model scored 33 with no search and up to 75 with it. The provider is not a commodity detail.
2. **Per-query price is not task cost.** A provider that returns dense, useful evidence ends the loop sooner. A cheaper provider that returns thin snippets causes more searches, more fetches, and more tokens.
3. **The tail is real.** A minute-long research turn is fine for an asynchronous report and unacceptable in a live chat.

Do not copy the ranking. Copy the method: hold the model and harness fixed, swap the provider, and measure completed-task quality, cost, and latency on your own questions.

## Stage 1 — Plan

A vague question produces a vague query. Decompose before searching.

| Question type | Plan |
|---|---|
| Fact lookup | One query with the entity and the attribute |
| Comparison | One query per option, plus one for the criterion |
| Policy question | Query the primary source by title and version |
| Recent change | Query with a date bound and the change verb |
| Multi-hop | Ordered sub-questions; later queries use earlier answers |

```json
{
  "question": "Can I still return a marketplace item after 45 days?",
  "sub_questions": [
    "marketplace return window 2026",
    "marketplace returns policy site:example.com",
    "statutory return period marketplace"
  ],
  "constraints": { "recency_days": 90, "preferred_domains": ["example.com"] }
}
```

Two rules: anchor queries to entities (product, policy, jurisdiction), and prefer the primary source by name. "Return policy" is a category; "marketplace returns policy site:example.com" is a target.

## Stage 2 — Search

Search results are candidates, not evidence.

| Signal | Use |
|---|---|
| Title and URL | Domain and page type |
| Snippet | Whether the page plausibly contains the claim |
| Date | Recency, if the provider exposes it |
| Domain | Tier from the precedence rule |
| Duplicate cluster | Many copies of one source are one source |

A snippet is generated text about a page. It is not the page. Never cite a snippet.

### Query tactics

| Tactic | Example |
|---|---|
| Site restriction | `site:example.com refund policy` |
| Exact phrase | `"60-day return window"` |
| Date bound | `refund policy update 2026` |
| Exclusions | `-template -sample` |
| Primary-source naming | `regulation (eu) 2023/988 returns` |
| Language and locale | Query in the source's language |

## Stage 3 — Select

You cannot fetch everything. Selection is where source quality enters the loop.

| Rule | Reason |
|---|---|
| Prefer primary sources | They state the fact, not a summary of it |
| Cap results per domain | Ten copies are not ten sources |
| Require domain diversity | Two independent sources beat two mirrors |
| Prefer dated pages | Undated content cannot be freshness-checked |
| Skip aggregators | They paraphrase and lose spans |
| Allow one contrarian source | Surfaces disagreement early |

A useful default for a support question: two primary sources, or one primary plus one independent secondary. If they disagree, the agent should say so rather than average them.

## Stage 4 — Fetch

Fetching is the least reliable stage in practice.

| Failure | What you get | Detection |
|---|---|---|
| Login wall | A shell page | No target text, sign-in markers |
| JavaScript app | Empty body | Very low text-to-markup ratio |
| Paywall | Teaser plus subscribe box | Truncated content, paywall markers |
| Rate limit | 429 or challenge | Status code, retry-after |
| Blocked bot | 403 or interstitial | Status code, challenge text |
| Redirect loop | Wrong page | Final URL differs |
| Huge page | Context blowup | Token count above cap |

Validate the fetch before you trust it: status code, final URL, content type, extracted text length, and presence of at least one expected term.

### Fetch policy

```text
timeout            5 s connect, 15 s total
max_bytes          2 MB compressed
max_redirects      3
allowed_schemes    https only
respect_robots     true
user_agent         named, with contact URL
cache_ttl          per content class
```

Robots exclusion is standardized in RFC 9309. It is a floor, not a substitute for terms of service. Some publishers now express preferences through Content Signals and paid access; check before crawling at scale.

## Stage 5 — Extract

A page is mostly navigation. Extraction is how you find the paragraph that matters.

| Step | Output |
|---|---|
| Parse HTML | DOM or readability tree |
| Remove boilerplate | Nav, footer, cookie banner, related links |
| Keep structure | Headings, lists, tables, code blocks |
| Preserve offsets | Character spans for citation |
| Normalize text | Whitespace, entities, encoding |
| Chunk | 300–800 tokens with overlap |
| Attach metadata | URL, title, date, hash, section |

Preserve the span. A citation that points to a 40 KB page is barely better than no citation. A citation that points to the sentence is checkable.

### Tables and PDFs

| Content | Risk | Handling |
|---|---|---|
| HTML tables | Flattened into noise | Parse as rows, keep headers |
| PDFs | Layout loss, scanned pages | Text layer first, OCR fallback |
| Images | No text | Caption or skip, never guess |
| Code blocks | Whitespace loss | Preserve monospace and line breaks |

## Stage 6 — Verify

Verification is its own stage, not a side effect of reading. Page 3 covers it in detail.

The short version: for each claim, find the span that supports it. If no span exists, the claim does not ship.

## Stage 7 — Cite

Attach the receipt: URL, title, fetched time, and the span. A link to a search page, a redirect, or a homepage is not a citation.

## Stopping rules

Without a stopping rule, research becomes an infinite loop with a bill.

| Rule | Example |
|---|---|
| Evidence sufficiency | Two independent sources agree |
| Diminishing returns | Two consecutive searches add no new claims |
| Search cap | 3 searches per turn |
| Fetch cap | 6 pages per turn |
| Token cap | 40,000 input tokens |
| Time cap | 20 s interactive, 5 min async |
| Confidence floor | If below threshold, answer "cannot verify" |

The best answer to a hard question is sometimes "I could not confirm this, and here is what I checked."

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| One query for a compound question | Misses half the answer | Decompose |
| Citing snippets | Unverifiable claims | Fetch and cite the page |
| Fetching ten mirrors | False consensus | Cap per domain |
| Trusting a 200 response | Empty answers | Validate extraction |
| No fetch validation | Login pages in context | Check length and terms |
| No span offsets | Uncheckable citations | Preserve character spans |
| No stopping rule | Runaway cost | Caps and sufficiency test |
| Measuring per-query price | Wrong provider choice | Measure completed tasks |

## Lab: instrument one research turn

1. Pick a `support-agent` question that needs two sources.
2. Write the query plan as JSON.
3. Run the searches and record the top ten results.
4. Select three candidates and justify each by tier.
5. Fetch and log status, final URL, bytes, and extracted length.
6. Extract and record the span for one key sentence.
7. Measure time and tokens per stage.
8. Apply a stopping rule and record why you stopped.
9. Compare your per-turn cost with the per-query price you pay.
10. Change one stage and re-measure.

## Checklist

- [ ] Compound questions are decomposed before searching.
- [ ] Queries are anchored to entities and primary sources.
- [ ] Snippets are never cited as evidence.
- [ ] Selection enforces domain diversity and a per-domain cap.
- [ ] Every fetch is validated for status, URL, and content.
- [ ] Extraction removes boilerplate and preserves spans.
- [ ] Tables and PDFs have an explicit handling path.
- [ ] Robots and terms are respected.
- [ ] A stopping rule exists with hard caps.
- [ ] Cost and latency are measured per completed task.

Next: [make every claim traceable to a span you can check](/docs/mlops/llmops/research-on-the-open-web/citations-you-can-verify).
