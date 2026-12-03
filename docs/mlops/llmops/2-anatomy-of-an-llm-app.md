---
sidebar_position: 2
slug: anatomy-of-an-llm-app
title: Anatomy of an LLM Application
description: The seven parts of an LLM application, how a request is assembled, and why the model is usually the smallest source of change.
---

# Anatomy of an LLM Application

When an LLM application gives a bad answer, the instinct is to blame the model. Most of the time the model did exactly what it was asked with the material it was given.

The model is one component in a system. Understanding the other six is what makes the system debuggable.

![A user sends intent to an orchestrator, which assembles a prompt, retrieved context, and tools into one request for the model; guardrails surround every input and output, and telemetry records the whole path](/img/mlops/llm-app-anatomy.svg)

## The seven parts

There are seven moving parts, plus the telemetry layer that observes all of them.

| Part or layer | Plain-language role | What it decides |
|---|---|---|
| **User intent** | The request in the user's own words | What the system is being asked to do |
| **Orchestrator** | The manager | Which steps run, in what order, and when to retry |
| **Prompt** | The job description | Role, rules, tone, and output format |
| **Context** | The open-book notes | What facts the model is allowed to use |
| **Tools** | The hands | What the system can look up or change |
| **Model** | The reasoning engine | How the available information is turned into an answer |
| **Guardrails** | The safety rails | What is blocked, rewritten, or escalated |
| **Telemetry** | The flight recorder | What happened, how long it took, and what it cost |

Telemetry is drawn as a layer rather than a box because it must observe every other part. Without it, you have opinions about your system instead of evidence.

## How one request is assembled

A single user turn is rarely a single model call. A typical request looks like this:

1. **Receive intent.** The user asks, "Where is my order?"
2. **Plan.** The orchestrator decides whether this needs a lookup, a policy check, or a direct answer.
3. **Gather context.** It retrieves the relevant policy or account notes and adds them to the prompt.
4. **Offer tools.** It gives the model a small set of tools with clear descriptions and schemas.
5. **Call the model.** Prompt, context, conversation history, and tool definitions are packed into one request.
6. **Act.** If the model requests a tool, the orchestrator runs it and sends the result back for another turn.
7. **Check.** Guardrails inspect the input and the final output.
8. **Record.** A trace captures each step, its latency, its tokens, and its result.

The model only sees what steps 1–4 assembled. If the answer is wrong, the cause may be upstream: a missing document, a vague prompt, a tool with an ambiguous description, or a history that was truncated.

## The context window is a budget

Every model has a maximum amount of text it can consider at once, measured in **tokens** — roughly three-quarters of a word each in English. That window is shared by:

- the system prompt and rules,
- the conversation history,
- retrieved documents,
- tool definitions and tool results,
- the model's own output.

It is a budget, and it is easy to overspend. More context is not automatically better:

| Symptom | Likely cause |
|---|---|
| The model ignores an instruction | The instruction is buried among long documents |
| The answer cites an old policy | A stale document ranked highly in retrieval |
| Latency and cost climb | History grows without summarisation or trimming |
| Quality drops after a "small" change | A new tool or document pushed out something important |

Good context engineering is editorial: include what the task needs, exclude what it does not, and put the most important instruction where it will not be lost.

## Where change happens

One of the most useful questions in LLMOps is: **what is the blast radius of this change?**

| Change | Typical effort | Blast radius |
|---|---|---|
| Prompt wording | Minutes | Every request that uses the prompt |
| Retrieved document | Minutes | Every answer that cites it |
| Tool description or schema | Hours | Every decision to call that tool |
| Model version | Hours | Tone, reasoning, format, cost, latency |
| Orchestration logic | Days | Multi-step behaviour and failure handling |
| Guardrail policy | Days | What users are allowed to see or do |

Prompt changes feel cheap because they are easy to type. In production they are configuration changes that affect every user. They deserve a version, a diff, an eval run, and a rollback path — the same as code.

## A useful default architecture

Start simple. Most applications do not need an autonomous multi-agent system on day one.

```text
user
  │
  ▼
input guardrail ──► orchestrator ──► prompt + context + tools
                          │
                          ▼
                        model
                          │
              ┌───────────┴───────────┐
              ▼                       ▼
         tool call                final answer
              │                       │
              └──► orchestrator        ▼
                                  output guardrail
                                        │
                                        ▼
                                   telemetry
```

The smallest useful version has four properties:

1. **One clear job.** The prompt states the role, the boundaries, and the output format.
2. **Grounded context.** Answers that depend on facts retrieve those facts instead of recalling them.
3. **Few tools, well described.** Every tool has a narrow purpose and an explicit schema.
4. **A trace per request.** You can reconstruct what the model saw and what it did.

Add autonomy only when a simpler design has been measured and found insufficient.

## Common mistakes

| Mistake | Consequence |
|---|---|
| Treating the prompt as the whole application | Fixes are applied in the wrong layer |
| Stuffing every document into context | Higher cost, lower precision, more distraction |
| Giving the model a vague tool name | Wrong tool calls that look like model errors |
| No separation between read and write tools | An agent can change data while "looking something up" |
| Logging only the final answer | Impossible to explain or reproduce a failure |
| Testing with curated inputs | Confidence that does not survive real users |

## Lab: draw your own system

1. Pick one LLM feature you use or maintain.
2. Draw the seven parts. If a part is missing, write "missing" rather than leaving it blank.
3. Trace one real request through the drawing. Mark every place where text is added.
4. Estimate the token count of each block in the final request.
5. Circle the part you would change to fix a wrong answer. Then circle the part that actually caused it.
6. List the parts you cannot observe today. Those are your first instrumentation targets.

## Checklist

- [ ] I can name all seven parts of an LLM application.
- [ ] I know that the model only sees the assembled request.
- [ ] I understand the context window as a shared budget.
- [ ] I can estimate the blast radius of a prompt, model, or tool change.
- [ ] Read tools and write tools are separated.
- [ ] Every request produces a trace I can inspect.
- [ ] I have a simple architecture before considering multi-agent designs.

Next: [learn the failure patterns that make production different](/docs/mlops/llmops/why-llm-apps-fail).
