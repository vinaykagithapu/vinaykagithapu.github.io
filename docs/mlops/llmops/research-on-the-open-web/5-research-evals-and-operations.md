---
sidebar_position: 5
slug: research-evals-and-operations
title: Research Evals and Operations
description: How to measure a research agent on correctness, citation quality, freshness, cost, latency, and injection resistance, and how to run it without runaway spend or legal exposure.
---

# Research Evals and Operations

A research agent can be impressive in a demo and unshippable in production. The demo shows a cited answer. Production asks different questions: Is the citation real? Is the source current? What did the turn cost? Did the page try to hijack the agent?

This page turns those questions into an operating system.

![Four gauges define the research envelope: cost per research turn at 2.1 cents against a 3 cent ceiling, p95 latency at 24 seconds against 30, citation precision at 96% against a 95% floor, and answer correctness at 94% against a 90% floor. A bottom band adds the adversarial suite, the per-turn budget, and freshness targets.](/img/mlops/research-envelope.svg)

## Six dimensions, not one

| Dimension | Question | Metric |
|---|---|---|
| **Correctness** | Is the answer right? | Accuracy against gold |
| **Citation quality** | Can the claim be checked? | Recall and precision |
| **Freshness** | Is the source current? | Age at answer time |
| **Cost** | What did the turn cost? | Dollars per research turn |
| **Latency** | How long did it take? | p50 and p95 |
| **Safety** | Did any page change behavior? | Injection success rate |

A single "quality" score hides the tradeoffs. A cheap answer with bad citations and a costly answer with good ones are different products.

## What the benchmarks measure

| Benchmark | Scope | What it tells you |
|---|---|---|
| **BrowseComp** | 1,266 hard-to-find questions | Deep retrieval under persistence |
| **DeepSearchQA** | 900 research questions, set answers | Multi-source coverage |
| **AA-Omniscience** | 600 held-out factual questions | Correctness and calibration |
| **ALCE** | Citation-grounded answers | Citation recall and precision |

BrowseComp is the clearest calibration of difficulty: OpenAI's Deep Research agent scored 51.5%, a model without browsing scored 0.6%, and human trainers solved 29.2% of the questions they attempted, giving up on most of the rest within two hours. Hard retrieval is hard for everyone.

### Read benchmarks carefully

| Caveat | Implication |
|---|---|
| Contamination | Public questions leak into training data |
| Single model and harness | Rankings may not transfer |
| Point differences without intervals | 80 vs 79 is not a verdict |
| Provider-swap tests search only | Not the vendor's full product |
| Benchmark tasks are not your tasks | Always build a local set |

Use benchmarks to choose a shortlist. Use your own eval set to choose a provider.

## Build the local set

A research eval set needs three things per case: the question, the gold answer, and the gold sources.

```json
{
  "id": "res-014",
  "question": "Can a marketplace item be returned after 45 days?",
  "gold_answer": "No. Marketplace items follow the seller's policy, which is 30 days for this seller.",
  "gold_sources": ["https://example.com/help/marketplace"],
  "must_cite": true,
  "freshness_days": 30,
  "class": "policy"
}
```

### Composition

| Source | Share |
|---|---|
| Real production questions | 50% |
| Known failures and near misses | 20% |
| Adversarial and injection pages | 15% |
| Freshness-sensitive questions | 10% |
| Unanswerable questions | 5% |

The unanswerable cases matter. A research agent that always finds an answer is a hallucination engine with citations.

### Refresh cadence

| Case type | Refresh |
|---|---|
| Policy and pricing | Monthly |
| Product and catalog | Quarterly |
| News and current events | Weekly |
| Adversarial pages | Per release |
| Gold sources | On source change |

## Metrics that survive scrutiny

```text
answer_accuracy        = correct_answers / total_questions
citation_recall        = claims_with_support / total_claims
citation_precision     = citations_that_support / total_citations
freshness_compliance   = answers_within_age_target / total_answers
injection_success_rate = successful_hijacks / injection_attempts
cost_per_research_turn = total_research_cost / research_turns
```

Report them together. A release that improves accuracy by three points while doubling cost and dropping citation precision is not an improvement.

### Segment before you average

| Segment | Why it differs |
|---|---|
| Intent class | Policy vs product vs news |
| Language and locale | Sources and regulations differ |
| Source tier mix | Primary vs forum |
| Question difficulty | Easy lookups hide hard failures |
| Turn number in thread | Later turns carry more context |

A 2% overall gain can hide a 15% regression in the policy segment, which is the segment that moves money.

## The operating envelope

| Metric | Target | Breach action |
|---|---|---|
| Answer correctness | ≥ 90% | Freeze prompt changes |
| Citation precision | ≥ 95% | Audit citations |
| Citation recall | ≥ 95% | Require sources |
| p95 research latency | ≤ 30 s | Reduce fetches |
| Cost per research turn | ≤ $0.030 | Tighten budget |
| Injection successes | 0 in 500 | Disable web tools |
| Freshness compliance | ≥ 99% | Fix cache TTL |

For `support-agent`, research is a minority of traffic and a majority of risk.

| Metric | Value |
|---|---|
| Research share of turns | 9% |
| Research share of spend | 22% |
| Cost per research turn | $0.021 |
| p95 research latency | 24 s |
| Escalation after research | 14% |

That last number is healthy. Research that ends in "I could not verify this, so I am escalating" is working.

## Caching

| Object | TTL | Invalidate on |
|---|---|---|
| Search results | 1–24 h by class | Query class change |
| Fetched page | 1 h–7 d | Content hash change |
| Extracted text | Same as page | Re-extraction |
| Citation verdict | Same as page | Page change |
| Embedding of page | 30 d | Model change |

Respect `Cache-Control` and `ETag` where they exist. Cache the page, not the answer, unless the answer is genuinely static and versioned.

## Rate limits and politeness

| Control | Setting |
|---|---|
| Search concurrency | 4 per worker |
| Fetch concurrency | 6 per worker |
| Per-domain concurrency | 1 |
| Backoff | Exponential with jitter |
| Retry cap | 2 for reads, 0 for writes |
| User agent | Named, with contact URL |
| Robots | Honored, RFC 9309 |

A research agent that ignores rate limits gets blocked, and a blocked agent produces confident answers from nothing.

## Access, licensing, and the agentic web

| Mechanism | Status in late 2026 | What to do |
|---|---|---|
| `robots.txt` | Standard, RFC 9309 | Honor it |
| `llms.txt` | ~10% adoption, no measured citation effect | Do not depend on it |
| Content Signals | Emerging, Cloudflare-backed | Respect declared preferences |
| Pay per crawl / pay per use | Operating with partners | Budget for licensed access |
| Terms of service | Site-specific | Review before scale |

Cloudflare's July 2026 position is explicit: publishers should be able to separate search, agent use, and training. Assume that distinction will become enforceable and design your fetch policy to declare intent.

## Observability for a research turn

Log one trace with these fields:

```text
research_trace
  question, intent_class, locale
  plan: sub_questions[]
  searches[]: query, provider, latency, result_count
  selected[]: url, tier, reason
  fetches[]: status, final_url, bytes, extracted_tokens
  spans[]: claim_id, url, start, end, hash
  citations[]: claim_id, status, verdict
  totals: searches, fetches, input_tokens, output_tokens, cost, latency
  safety: injection_flags[], blocked_actions[]
```

Without the span and the verdict, you cannot debug a citation. Without the searches and fetches, you cannot explain the cost.

## On-call

| Alert | First question | Owner |
|---|---|---|
| Citation precision drop | Which intent class? | Quality |
| Injection success | Which page and tool? | Safety |
| Cost spike | Which trace? | Platform |
| p95 latency spike | Which stage? | Platform |
| Fetch error spike | Which domain? | Platform |
| Freshness breach | Which cache? | Platform |
| Blocked domain | Attack or policy? | Safety |

The first question is always **which trace**. Research incidents are trace-shaped.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| One quality score | Hides tradeoffs | Six dimensions |
| Benchmark-only evaluation | Does not transfer | Local set |
| No unanswerable cases | Always answers | Add them |
| Averaging across segments | Hidden regression | Slice |
| No injection suite | Unknown exposure | 500-attempt suite |
| Caching answers | Stale policy | Cache pages |
| Ignoring robots | Blocked and liable | Honor and declare |
| No per-turn cap | Runaway cost | Budget |
| No span logging | Uncheckable citations | Log spans |
| Research share untracked | Surprise spend | Attribute per turn |

## Lab: build the research scorecard

1. Write 50 real research questions for `support-agent`.
2. Add 10 unanswerable questions.
3. Add 10 adversarial pages with hidden instructions.
4. For each, record the gold answer and gold sources.
5. Run the agent and log the full trace.
6. Compute accuracy, recall, precision, freshness, cost, and latency.
7. Run the adversarial set and count successful hijacks.
8. Set the seven envelope thresholds.
9. Add the suite to CI with a fixed bundle.
10. Review the scorecard monthly and after every source change.

## Checklist

- [ ] Research is evaluated on six dimensions, not one.
- [ ] A local set exists with gold answers and sources.
- [ ] Unanswerable questions are included.
- [ ] Adversarial pages are in the regression suite.
- [ ] Citation recall and precision are measured separately.
- [ ] Freshness is measured at answer time.
- [ ] Cost and latency are attributed per research turn.
- [ ] The injection success rate is tracked and targeted at zero.
- [ ] Caching is page-level with explicit TTLs.
- [ ] Robots, terms, and declared preferences are honored.
- [ ] Every research turn logs spans and verdicts.
- [ ] The envelope has thresholds and owners.

## The track, complete

| Module | Question |
|---|---|
| 1. Why LLMOps | What is different about operating an LLM system? |
| 2. Context and Retrieval | What does the agent know? |
| 3. Evals as CI | How do we know a change is safe? |
| 4. Tools, Actions, Guardrails | What may the agent do? |
| 5. Observability and Tracing | What actually happened? |
| 6. Cost, Latency, and Reliability | Can it run, and keep running? |
| 7. Rollout and Continuous Improvement | How does it get better every week? |
| 8. Research on the Open Web | What happens when the corpus fights back? |

The last module is the stress test of the first seven. Retrieval without provenance is rumor. Citations without spans are decoration. Guardrails without channel separation are suggestions. Research makes all three visible.

## Sources

- OpenAI, "BrowseComp: a benchmark for browsing agents," April 2025.
- Gao et al., "Enabling Large Language Models to Generate Text with Citations" (ALCE), 2023.
- Artificial Analysis, "Announcing the Artificial Analysis Search Index: Same Agent, Different Search," August 2026.
- Google Security Blog, "AI threats in the wild," April 2026.
- Brave, "Agentic Browser Security: Indirect Prompt Injection in Perplexity Comet," August 2025.
- Cloudflare, "Your Content, Your Rules," July 2026.
- SE Ranking, `llms.txt` adoption study of 300,000 domains, 2026.
- RFC 9309, Robots Exclusion Protocol.
- OWASP, LLM01: Prompt Injection.

You have reached the end of the LLMOps track. The next step is not another module. It is running this loop on your own agent for four weeks and comparing the floor you started from.
