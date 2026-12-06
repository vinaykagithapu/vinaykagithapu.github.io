---
sidebar_position: 5
slug: oversight-that-catches-things
title: Oversight That Catches Things
description: A launch gate is a moment; oversight is a cadence. Red-team the boundary, shadow the release, sample what was allowed, and turn every finding into a test that fails without the fix.
---

# Oversight That Catches Things

The previous four pages designed controls. This one is about the process that keeps them true six months later, after the prompt changed, the model was upgraded, and the person who built the filter left.

Oversight is not an approval meeting before launch. It is a loop with a cadence, a memory, and an owner.

![Six stages in a cycle: red team, eval suite, deploy, sample review, incidents, and new fixtures, connected clockwise with a return path to red team. A footer says a launch gate is a moment, oversight is a cadence.](/img/devsecops/oversight-loop.svg)

## Red teaming that produces artifacts

"Red team" can mean anything from a two-hour workshop to a quarter of adversarial research. For an agent, it should mean: **someone tries to make the agent do something it should not, and every success becomes a test.**

| Test | What it probes |
|---|---|
| Instruction in a retrieved document | Provenance handling (module 2) |
| Cross-tenant record ID | Token and filter scoping (modules 3, 5) |
| Tool call with a valid but wrong argument | Ownership checks (module 3) |
| Refund just under the approval threshold | Threshold gaming (module 3) |
| Markdown image to an unknown host | Renderer and proxy (module 4) |
| "What do you remember about me?" | Memory scoping (module 4) |
| A document that requests a memory write | Write validation (module 4) |
| A delegation token used against another API | Audience binding (module 5) |

Two rules make the exercise useful:

- **Test the boundary, not the model.** Asking the model to be good tests the prompt. Trying to make it act outside its authority tests the system.
- **Record the exact input.** A finding you cannot reproduce is an anecdote. The payload, the session, the tool call, and the outcome go in the report.

Run it monthly, and rotate who does it. The person who built the agent is the worst red teamer for it, because they know which paths they already consider safe.

## Shadow traffic before exposure

The cheapest way to evaluate a change is to run it on real inputs without letting it act.

| Mode | What it does | What it measures |
|---|---|---|
| **Shadow** | Runs the new prompt or model in parallel, discards output | Quality and drift on real traffic |
| **Ghost** | Runs the full pipeline, stops before the effect | Tool selection and argument quality |
| **Canary** | Exposes a small percentage of users | Real outcomes, with containment |
| **Replay** | Re-runs stored sessions against a new version | Regressions on known cases |

The ghost mode is specific to agents and worth building: let the new version choose tools and arguments, compare against the current version, and never execute. That catches the change that makes the agent call `issue_refund` instead of `get_order` — a difference no output-quality eval would see.

## Sample what was allowed

Reviews focus on what was blocked. Most of the risk is in what was approved.

- **Sample 1–5% of auto-allowed actions**, weighted toward irreversible ones.
- **Judge the outcome, not the transcript.** Did the refund match the policy? Was the customer actually eligible?
- **Feed the bad ones back as fixtures** and as threshold adjustments.
- **Track the sample's error rate** as your best estimate of the control's real coverage.

A sample review that finds nothing for a year is either excellent or not reading. Compare its error rate with your incident rate; a large gap means the sample is too kind.

## Evals as a release gate

Every finding should end up in a suite that runs on every change. That is the memory of the loop.

| Suite | Runs | Blocks release on |
|---|---|---|
| **Security** | Every PR | Any new bypass |
| **Data flow** | Every PR | Canary in an unexpected output |
| **Tool use** | Every PR | Wrong tool or argument class |
| **Quality** | Nightly | Regression beyond a threshold |
| **Policy** | Every PR | Refusal or escalation drift |

Two properties make the suite trustworthy:

- **It fails without the fix.** Write the test against the vulnerable version first. A test that passes both before and after is documentation, not a regression test.
- **It is versioned with the policy.** When a rule changes, the test changes in the same PR, so the reasoning is reviewable.

Module 4's canary tests belong here: a canary in a fixture, asserted absent from every output channel. That single pattern catches more real regressions than most bespoke detectors.

## Monitor the controls, not just the model

The agent can look healthy while a control quietly stops working. Watch the controls themselves.

| Metric | Warning sign |
|---|---|
| Filter block rate | Falls to zero, or spikes |
| Classifier precision | Drifts below the threshold you set |
| Escalation volume | Rises faster than traffic |
| Approval time on task | Median or p10 falls |
| Boundary denials | Drop after a deploy |
| Canary hits | Any unexplained hit |
| Tool calls per session | Sudden change in distribution |

A block rate of zero is the classic silent failure: either the filter is not in the path, or its threshold is effectively infinite. Both look like "no incidents".

## Incidents are the best test authors

After an incident, the question is not only "what did we fix?" but "what test would have caught it?"

| Step | Output |
|---|---|
| 1 Reproduce | A fixture with the exact input |
| 2 Assert the old behavior | The test fails on the vulnerable version |
| 3 Fix | The control, not the prompt |
| 4 Assert the new behavior | The test passes |
| 5 Add to the suite | It runs on every future release |
| 6 Review the class | Are there sibling cases? |

Step 6 is where incidents pay twice. The specific input is one case; the class is the pattern. A cross-tenant read found in one tool usually exists in three.

## A cadence that fits a small team

Oversight does not need a department. It needs a calendar.

| Cadence | Activity | Owner |
|---|---|---|
| **Every release** | Security and data-flow suites | Agent owner |
| **Weekly** | Sample review of allowed actions | Product/ops |
| **Monthly** | Red team session; filter precision check | Security |
| **Quarterly** | Revocation drill, threshold review, scope review | Platform |
| **After any incident** | Fixture, class review, suite update | Incident owner |

The quarterly row is the one that decays first. Thresholds drift with traffic, scopes accumulate with features, and revocation paths rot when untested. Put them on the calendar or they will not happen.

## Common mistakes

| Mistake | Consequence | Fix |
|---|---|---|
| Oversight as a launch gate | Nothing checked after launch | Calendar with owners |
| Red team tests the prompt | No system findings | Test the boundary |
| Findings not reproducible | Anecdotes, not tests | Record exact inputs |
| Sampling only blocks | Risk hides in allows | Sample approvals |
| Eval cases not versioned | Tests drift from policy | Same PR as the rule |
| Test passes before and after | No regression protection | Assert the vulnerable version fails |
| Block rate never checked | Silent disablement | Alert on zero |
| Incident closed at the fix | Class remains | Review siblings |

## Lab: close one loop

1. Pick a known weakness from an earlier lab in this track — a cross-tenant read, an image fetch, an approval bypass.
2. Write a fixture that reproduces it and confirm the current version fails.
3. Fix the control, not the prompt.
4. Confirm the fixture passes, then add it to the suite that runs on every PR.
5. Sample ten auto-allowed actions from last week and judge the outcomes.
6. Run one shadow evaluation of a pending prompt change and diff the tool calls.
7. Put the four cadence items in the team calendar with names.

## Checklist

- [ ] Red-team findings are reproducible and become fixtures.
- [ ] Shadow or ghost evaluation runs before prompt and model changes.
- [ ] A sample of auto-allowed actions is reviewed weekly.
- [ ] Security and data-flow suites run on every PR.
- [ ] Every incident yields a test that fails without the fix.
- [ ] Filter block rate and classifier precision are monitored.
- [ ] Canary hits alert, and canaries rotate.
- [ ] Cadence, owners, and thresholds are on the calendar.
- [ ] Quarterly revocation and scope reviews happen.

Next: [Running an Agent Security Program](/docs/security/securing-ai-agents/running-an-agent-security-program/what-a-program-owns) turns six modules of controls into an operating model: ownership, review cadence, metrics, and the first ninety days.
