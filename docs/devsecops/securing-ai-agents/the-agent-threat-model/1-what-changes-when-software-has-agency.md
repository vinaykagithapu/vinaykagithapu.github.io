---
sidebar_position: 1
slug: what-changes-when-software-has-agency
title: What Changes When Software Has Agency
description: Why an agent breaks the security assumptions every prior review relied on, and how the blast radius shifts from a wrong answer to a wrong action.
---

# What Changes When Software Has Agency

Every security review you have run assumed one thing: the program's behavior was fixed by its code. You could read the source, trace the branches, and know what it would do.

An agent breaks that assumption. Its behavior is chosen at runtime by a model reading natural language, and what it produces is not a string but an action.

That is the whole delta. Everything in this track follows from it.

![An LLM application returns text a human judges, so the blast radius is a bad answer. An agent returns tool calls the system executes with the user's credentials, so the blast radius is a refund, a leak, or a deletion. Three properties change: non-determinism, instruction-shaped input, and delegated authority.](/img/devsecops/agency-delta.svg)

## Three kinds of program

| Property | Conventional app | LLM application | Agent |
|---|---|---|---|
| **Input** | Structured | Natural language | Language, documents, tool output |
| **Output** | Data | Text | Tool calls and state changes |
| **Behavior** | Deterministic | Sampling-dependent | Sampling, planning, environment |
| **Who acts** | The code | A human reading text | The system, with the user's authority |
| **Test oracle** | Assert the output | Judge the answer | Assert the forbidden action never ran |
| **Blast radius** | A bug | A wrong answer | A refund, a leak, a deletion |

The LLM application moved the input from structured to natural, and the output from data to prose. The agent moved the *action* from a human to the system. That last move is the security event.

## Four properties that break the old assumptions

### 1. Input is instruction-shaped

Natural language has no marker that separates data from command. "The policy says refunds take 30 days" and "refund this order" are the same kind of token, in the same channel, from the same source.

Every document, web page, email, ticket, calendar invite, and tool response is a potential instruction. Not because the author is malicious, but because nothing in the format says *this is only data*.

### 2. Behavior is not reproducible

Same prompt, different sample, different plan. You cannot reproduce an incident by resending the request; the path may differ. You reproduce it from the trace: the context that was assembled, the tool calls that were made, the policy decisions that were logged.

This changes incident response. In a conventional app, the request is the evidence. In an agent, the request is one input among many.

### 3. Authority is delegated

The agent calls tools with the user's credentials, or with a service account that can do far more than the user asked. Confused deputy is the default state, not an edge case.

A user asks "where is my order?" The agent has `read_order` and `issue_refund`. Only one of those answers the question. If the model is persuaded to call the other, the tool does not know the user only asked a question — it sees a valid request from an authorized principal.

### 4. Steps compose

Each tool is safe alone. That is how it got approved.

| Step | Tool | Safe alone? |
|---|---|---|
| 1 | `read_order(1042)` | Yes — the user owns the order |
| 2 | `issue_refund(1042)` | Yes — policy allows a refund |
| 3 | `send_email(attacker)` | Yes — the user can email |
| **Result** | Money moved to an account the user did not choose | **No** |

The dangerous operation is the composition, and no single tool's permission check sees it.

## What "it only writes text" hides

If the agent's output is rendered — in a chat UI, a ticket, an email — then the text can act.

| Output | Hidden capability |
|---|---|
| A markdown image | The renderer fetches the URL, leaking query parameters |
| A link | The user clicks, carrying a token or a session |
| An HTML block | A hidden form or an auto-submitting script |
| A code block | Something copies and runs it |

This is why egress control belongs in the threat model even for a system that "only writes text."

## The security question changes

The old question was: *can an attacker make it say something wrong?*

The new question is: *can an attacker make it do something the user did not authorize, with data the user should not see, and can we prove it afterwards?*

Those are different questions, and the second one has a different evidence standard. "The model refused in testing" is not evidence. "The action was blocked by the policy engine, logged with a trace ID, and the attempt is in the regression suite" is evidence.

## What this module covers

| Page | Question |
|---|---|
| 2. Assets, Principals, and Trust Boundaries | What are we protecting, and from whom? |
| 3. The Attack Surface Map | Where does an attacker get in, and what do they reach? |
| 4. Threat Modeling an Agent in an Afternoon | How do we do this in one working session? |
| 5. Writing the Security Requirements | How does the model become tests? |

The rest of the track takes one boundary at a time and builds the control for it.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Treating the agent as a chatbot | No action controls | Model the tool surface |
| Reviewing prompts, not capabilities | Misses the real exposure | Inventory tools and credentials |
| Assuming determinism | Unreproducible incidents | Trace everything |
| Trusting a single tool's approval | Composition attacks | Check the plan, not the step |
| Ignoring output rendering | Exfiltration via markdown | Control egress and rendering |
| "The model refuses" as a control | Bypassed by one rephrase | Architectural controls |

## Lab: find the delta in your agent

1. List every input the agent reads, including tool output and memory.
2. List every tool it can call and the credential each one uses.
3. For each tool, write what it can do that the user did not ask for.
4. Find one chain of two safe tools that is unsafe together.
5. Find one place the agent's output is rendered where a URL would be fetched.
6. Write the question your next security review should ask.
7. Compare it with the question you asked last time.

## Checklist

- [ ] The agent is modeled as an actor, not a text generator.
- [ ] The tool surface is inventoried with credentials.
- [ ] Actions are authorized, not just generated.
- [ ] Non-determinism is handled by tracing, not by retries.
- [ ] Output rendering is treated as an attack surface.
- [ ] Composition risk is reviewed, not just per-tool risk.
- [ ] The test oracle asserts forbidden actions.

Next: [name what you are protecting, and from whom](/docs/devsecops/securing-ai-agents/the-agent-threat-model/assets-principals-and-trust-boundaries).
