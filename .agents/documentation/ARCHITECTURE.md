# Ontology-Driven Agent Framework: Architecture

**Status:** Draft v0.1 (design target and reference architecture)
**Audience:** Maintainers, contributors, and coding agents working in this repo
**Companion documents:** `.agents/skills/agent-harness-engineering/SKILL.md` (engineering rules), `agent-hardening-plan.md` (staged reliability plan)

> **How to read this document.** Sections marked **[Assumption]** describe decisions made without access to the actual codebase. Section 20 maps this design onto your real modules. Correct the assumptions first; everything else follows from them.

---

## Table of contents

1. [Purpose and scope](#1-purpose-and-scope)
2. [Design goals, non-goals, and claims](#2-design-goals-non-goals-and-claims)
3. [Why ontology-driven](#3-why-ontology-driven)
4. [Core concepts and glossary](#4-core-concepts-and-glossary)
5. [System overview](#5-system-overview)
6. [Layer 1: Semantic Layer (ontology)](#6-layer-1-semantic-layer-ontology)
7. [Layer 2: Execution Layer (harness)](#7-layer-2-execution-layer-harness)
8. [The ontology-driven agent loop](#8-the-ontology-driven-agent-loop)
9. [Client and server architecture](#9-client-and-server-architecture)
10. [Compatibility with conventional frameworks](#10-compatibility-with-conventional-frameworks)
11. [Where this should outperform conventional agents](#11-where-this-should-outperform-conventional-agents)
12. [Safety and trust model](#12-safety-and-trust-model)
13. [Verification, claims and evidence](#13-verification-claims-and-evidence)
14. [Context and memory](#14-context-and-memory)
15. [Observability and replay](#15-observability-and-replay)
16. [Extensibility: domain packs, skills, sub-agents](#16-extensibility-domain-packs-skills-sub-agents)
17. [Reference schemas](#17-reference-schemas)
18. [Module layout and dependency rules](#18-module-layout-and-dependency-rules)
19. [Roadmap](#19-roadmap)
20. [Mapping to this codebase](#20-mapping-to-this-codebase)
21. [Risks and trade-offs](#21-risks-and-trade-offs)
22. [Open decisions](#22-open-decisions)
23. [Worked example](#23-worked-example)

---

## 1. Purpose and scope

This framework is a **modular agent runtime** in which the agent's knowledge of the world, of its own capabilities, and of the rules it must follow is expressed as an explicit, machine-checkable **ontology**, rather than being scattered across prompts, tool descriptions, and ad-hoc code.

It consists of:

- a **Semantic Layer**: the ontology, its store, reasoning and projection services;
- an **Execution Layer**: the agent loop, tools, policy enforcement, checkpointing, verification, providers;
- a **client/server split** so that the runtime can be driven from a terminal UI, an editor, a web client, or headless automation;
- a **compatibility layer** so it can consume tools and protocols from conventional agent frameworks and be consumed by them.

The first domain is **software engineering in a repository** (this project's immediate need). The architecture is domain-agnostic: other domains are added as ontology modules ("domain packs"), not as forks of the runtime.

**In scope:** architecture, responsibilities, interfaces, data models, safety model, rollout plan.
**Out of scope:** model training, prompt wording for specific models, UI visual design.

---

## 2. Design goals, non-goals, and claims

### 2.1 Goals

| # | Goal | Meaning |
|---|---|---|
| G1 | **Trustworthy actions** | Safety properties are enforced in code from the ontology's constraints, never only requested in a prompt. |
| G2 | **Grounded reasoning** | The agent reasons about typed entities (files, symbols, tests, commands) with known state, not about raw text blobs. |
| G3 | **Verifiable completion** | "Done" is a claim that must be backed by evidence recorded in the run ledger. |
| G4 | **Efficient context** | The model sees a task-relevant projection of the world, not everything. |
| G5 | **Capability-aware planning** | Plans are checked against capability preconditions, effects and policy before execution. |
| G6 | **Compatibility first** | Works with existing tool ecosystems and protocols; never requires a rewrite of what users already have. |
| G7 | **Graceful degradation** | If the ontology layer is disabled or lacks metadata, the system behaves as a competent conventional agent (baseline parity). |
| G8 | **Observability** | Every decision, action, and state change is logged and replayable. |
| G9 | **Multi-client** | One runtime, many front ends, consistent behavior. |

### 2.2 Non-goals

- Replacing the language model's reasoning with symbolic reasoning. The ontology **constrains, grounds, and checks**; the model still plans and writes code.
- A general-purpose knowledge graph product. The ontology is intentionally small and purpose-built.
- Guaranteeing model correctness. The framework guarantees the **harness**; model quality is **measured** (see Section 13).

### 2.3 A note on claims

The aim is a framework that outperforms conventional agent frameworks across scenarios. That is a **hypothesis to be demonstrated**, not an assumption. Every advantage in Section 11 is paired with a metric and an ablation (ontology on vs off). If a claimed advantage does not show up in evals, the design is changed, not the claim defended.

---

## 3. Why ontology-driven

### 3.1 Problems in conventional agent frameworks

| Problem | Typical symptom |
|---|---|
| **Knowledge lives in prompts** | Rules and domain facts are English text; they are not testable, versionable, or enforceable. |
| **Tool soup** | The model is handed dozens of loosely described tools; selection errors rise with count. |
| **No shared semantics** | A "file", a "test run" and a "deployment" are different strings in every tool; nothing connects them. |
| **Unverifiable completion** | The model says "done"; nothing checks it. |
| **Context as a transcript** | Long sessions are compacted lossily, so tasks, plans and file state silently vanish. |
| **Policy by suggestion** | "Never edit outside the repo" is a sentence, not a check. |
| **Prompt-injection exposure** | Text inside tool results is mixed with instructions; the model cannot tell data from commands. |
| **Hard to extend safely** | Each new tool is a new place to forget a safety check. |

### 3.2 What an explicit ontology adds

1. **Typed world model.** Entities, relations and state (what exists, how it is connected, what is known to be true).
2. **Capability descriptions with semantics.** Inputs, preconditions, effects, risk, reversibility, verification hooks.
3. **Policy as data.** Constraints and permissions declared once, enforced uniformly, testable.
4. **Provenance and trust labels.** Every fact and piece of text carries its source and trust level.
5. **Claims and evidence.** A structured way to say "this is true because of that observation."
6. **A common vocabulary** across tools, agents, clients, memory and evals.

The ontology is the **single source of truth** from which prompts, tool schemas, permission checks, UI affordances, eval assertions and documentation are **derived**.

---

## 4. Core concepts and glossary

| Term | Definition |
|---|---|
| **Ontology** | The versioned set of entity types, relations, capabilities, constraints and rules for one or more domains. |
| **Domain pack** | A self-contained ontology module (for example `code-workspace`, `git`, `shell`, `ops`). |
| **Entity** | A typed instance in the world model (a `File`, a `Symbol`, a `TestRun`). |
| **Relation** | A typed link between entities (`File containedIn Workspace`). |
| **World model** | The runtime graph of entities, relations and facts for the current session, with provenance. |
| **Fact** | A statement in the world model with a source, timestamp, and confidence or status. |
| **Capability** | A declared thing the agent can do (`fs.read`, `fs.edit`, `shell.run`), including contract and policy. |
| **Action** | A concrete invocation of a capability with arguments. |
| **Constraint** | A rule that must hold (`no write outside workspace`). Hard constraints block; soft constraints warn or require approval. |
| **Policy** | A mapping from (actor, capability, context, risk) to a decision: allow, ask, deny. |
| **Goal** | A user-stated objective plus acceptance criteria. |
| **Plan** | An ordered set of steps, each with preconditions and expected effects, validated before execution. |
| **Observation** | Data returned from an action or the environment, labeled with provenance and trust. |
| **Claim** | An assertion the agent makes ("tests pass", "file X refactored"). |
| **Evidence** | Recorded observations that support or refute a claim. |
| **Run ledger** | Append-only record of actions, observations, decisions, claims and evidence for a session. |
| **Projection** | The task-relevant slice of the world model compiled into model context. |
| **Adapter** | A bridge that imports or exports capabilities and data to or from an external framework or protocol. |
| **Trust label** | `user`, `project`, `system`, `tool-data`, `external`, `model-generated`. Governs whether text can act as an instruction. |

---

## 5. System overview

### 5.1 The two core layers **[Assumption]**

This document assumes the framework's two core layers are:

1. **Semantic Layer**: what the agent *knows and is allowed to do* (ontology, world model, policy definitions, projection).
2. **Execution Layer**: how the agent *acts and is held accountable* (loop, tools, enforcement, checkpoints, verification, providers).

If your two layers are named differently (for example "client" and "server", or "core" and "adapters"), keep the responsibilities in this document and map the names in Section 20. The client/server split in Section 9 is a **deployment topology** that cuts across both layers; it is not itself one of the two layers.

### 5.2 Component diagram

```
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ CLIENTS (replaceable) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚   Terminal UI      Editor/IDE plugin      Web UI      Headless / CI      Other agents â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                                           â”‚  Session Protocol (events + commands)
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€ SERVER (agent runtime host) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚                                                                                        â”‚
â”‚  Gateway: auth, sessions, multiplexing, event stream, replay                           â”‚
â”‚                                                                                        â”‚
â”‚  â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ LAYER 2: EXECUTION LAYER (harness) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”    â”‚
â”‚  â”‚  Agent Loop (state machine)  Â·  Planner interface  Â·  Capability Router        â”‚    â”‚
â”‚  â”‚  Tool Runtime (sandbox, timeouts, caps)  Â·  Policy Enforcement Point           â”‚    â”‚
â”‚  â”‚  Checkpoint/Rollback  Â·  Verification Engine  Â·  Context Manager              â”‚    â”‚
â”‚  â”‚  Provider Layer (model adapters)  Â·  Event Bus  Â·  Run Ledger                  â”‚    â”‚
â”‚  â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â–²â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜    â”‚
â”‚                                  â”‚ queries, validations  â”‚ updates, observations       â”‚
â”‚  â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â–¼â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”    â”‚
â”‚  â”‚            LAYER 1: SEMANTIC LAYER (ontology)                                    â”‚    â”‚
â”‚  â”‚  Ontology Registry (domain packs)  Â·  World Model Store  Â·  Constraint Engine    â”‚    â”‚
â”‚  â”‚  Rule/Inference Engine  Â·  Policy Definitions  Â·  Projection Compiler            â”‚    â”‚
â”‚  â”‚  Entity Resolver  Â·  Provenance/Trust Tracker  Â·  Schema Generators              â”‚    â”‚
â”‚  â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜    â”‚
â”‚                                                                                        â”‚
â”‚  Compatibility Layer: MCP client/server Â· OpenAPI importer Â· LSP bridge Â· provider shimsâ”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
```

### 5.3 Authority rules

- The **server is the source of truth** for session state, world model, policy decisions and the ledger.
- **Clients render and request; they never decide.** A client cannot grant permissions the policy engine denied.
- The **Semantic Layer is passive and deterministic**: it answers queries, validates, and derives artifacts. It does not call tools.
- The **Execution Layer is the only component that causes side effects**, and every side effect passes through the Policy Enforcement Point.

---

## 6. Layer 1: Semantic Layer (ontology)

### 6.1 Responsibilities

1. Define and version the vocabulary (entities, relations, capabilities, constraints).
2. Maintain the **world model** for each session.
3. **Validate** proposed actions and plans against capability contracts and constraints.
4. **Derive** artifacts: tool schemas for the model, projection text for context, permission prompts for clients, assertions for evals.
5. Track **provenance and trust** for every fact and every piece of text.
6. Provide **entity resolution** (mapping "the auth module" or `src/auth/index.ts` to a canonical entity).

### 6.2 Subcomponents

| Component | Role | Notes |
|---|---|---|
| **Ontology Registry** | Loads, validates, versions domain packs; resolves pack dependencies. | Packs are plain files (YAML or JSON) under version control. |
| **World Model Store** | Session-scoped typed graph of entities, relations, facts. | In-memory with persistence to the ledger; no external graph database required at v1. |
| **Constraint Engine** | Evaluates hard and soft constraints against a proposed action and current state. | Deterministic, side-effect free, fast (target: sub-millisecond for common checks). |
| **Rule/Inference Engine** | Small forward-chaining rules that derive facts (`file changed since read => ReadReceipt stale`). | Keep rules few and simple; no general theorem proving. |
| **Policy Definitions** | Declarative policy (modes, allow/ask/deny by risk and capability). | Consumed by the Policy Enforcement Point in Layer 2. |
| **Projection Compiler** | Produces a token-budgeted, task-relevant view of the world model for the model. | See Section 14. |
| **Entity Resolver** | Canonicalizes references from user text and model output to entities. | Path normalization, symbol lookup, fuzzy match with confirmation when ambiguous. |
| **Provenance/Trust Tracker** | Attaches source and trust label to facts and text spans. | Basis for injection defense (Section 12). |
| **Schema Generators** | Emit model-facing tool schemas, client UI metadata, docs and test fixtures from the ontology. | One source, many artifacts. |

### 6.3 Ontology structure

An ontology is composed of **domain packs**. Each pack declares:

- **Entity types** with typed properties and lifecycle states.
- **Relation types** with cardinality.
- **Capabilities**: contract (inputs, preconditions, effects), risk class, reversibility, verification hooks.
- **Constraints**: hard or soft invariants, with a severity and a human-readable rationale.
- **Rules**: derivations that keep the world model consistent.
- **Policy defaults** per mode.
- **Projection hints**: what to show the model for each entity type, at which detail level.

Packs depend on a small **`core`** pack (Session, Goal, Plan, Action, Observation, Claim, Evidence, Actor, TrustLabel) that every domain extends.

### 6.4 Initial domain pack: `code-workspace`

Entities (illustrative, see Section 17 for schema):

`Workspace`, `File`, `Directory`, `Symbol`, `Test`, `TestRun`, `Command`, `CommandRun`, `Diff`, `Edit`, `ReadReceipt`, `Checkpoint`, `Branch`, `Commit`, `Dependency`, `BuildTarget`, `LintResult`, `TypecheckResult`, `ProjectInstructions`.

Key relations:

```
File        containedIn   Workspace
Symbol      definedIn     File
Test        covers        Symbol          (optional, inferred)
Edit        modifies      File
Edit        requires      ReadReceipt(File)   [fresh]
Edit        createdBy     Checkpoint
CommandRun  produces      TestRun | LintResult | TypecheckResult
Claim       supportedBy   Evidence(CommandRun)
```

Key derived facts (rules):

- `ReadReceipt` becomes **stale** if `File.hash` differs from the hash at read time.
- A `Workspace` is **dirty** if uncommitted changes exist outside agent checkpoints.
- A `TestRun` is **current** only if no `File` it depends on changed after it ran.

### 6.5 Reasoning: deliberately modest

The Semantic Layer performs **validation and simple derivation**, not open-ended inference:

- type and schema checks;
- precondition and constraint evaluation;
- forward-chaining rules with bounded depth;
- staleness and consistency maintenance.

Anything requiring judgment (what to change, how to design) stays with the model.

---

## 7. Layer 2: Execution Layer (harness)

### 7.1 Responsibilities

1. Run the **agent loop** as an explicit, inspectable state machine.
2. Execute **actions** through a sandboxed **tool runtime**.
3. Enforce **policy** at a single choke point (the Policy Enforcement Point, PEP).
4. Provide **checkpoint and rollback** for every mutating action.
5. Run **verification** and gate completion on evidence.
6. Manage **context** (budgeting, compaction) using Semantic Layer projections.
7. Abstract **model providers**.
8. Emit **events** and maintain the **run ledger**.

### 7.2 Subcomponents

| Component | Role | Hard requirements |
|---|---|---|
| **Agent Loop** | State machine: `Idle â†’ Grounding â†’ Planning â†’ Validating â†’ Acting â†’ Observing â†’ Verifying â†’ Reporting`. | Bounded by max turns, tokens, cost; repeated-failure detection; cancellable at every state. |
| **Planner Interface** | Asks the model for a plan or next step; receives structured output. | Output validated against schema before use; malformed output returns an actionable error to the model. |
| **Capability Router** | Selects which capabilities to expose to the model this turn. | Filters by relevance, satisfied preconditions, and policy; keeps catalog small. |
| **Tool Runtime** | Executes capabilities. | Timeouts, output caps, process-group kill, atomic writes, workspace confinement. |
| **Policy Enforcement Point** | Single gate for every action: constraints, permissions, approvals. | No bypass path. Plugins and adapters go through it. |
| **Checkpoint/Rollback** | Snapshot before every mutation; one-command undo. | Checkpoint happens before the write, never after. |
| **Verification Engine** | Runs verification hooks, records evidence, resolves claims. | Completion claims without evidence are rejected. |
| **Context Manager** | Builds each model request from projection plus recent turns. | Never silently drops goal, plan, or active-file state. |
| **Provider Layer** | Normalizes model APIs, streaming, tool-call formats. | Swappable; includes a **scripted provider** for deterministic tests. |
| **Event Bus** | Publishes typed events to clients and logs. | Ordered, sequence-numbered, resumable. |
| **Run Ledger** | Append-only structured record. | Replayable; secrets redacted. |

### 7.3 The Policy Enforcement Point

Every action follows this path, with no alternatives:

```
proposed action
   â”‚
   â–¼
1. Schema validation        (arguments match capability contract)
2. Entity resolution        (paths, symbols â†’ canonical entities)
3. Precondition check       (e.g. fresh ReadReceipt exists)
4. Constraint evaluation    (hard: block Â· soft: escalate)
5. Policy decision          (allow Â· ask Â· deny) by mode, risk, trust label
6. [ask] approval round-trip with the client
7. Checkpoint (if mutating)
8. Execute in sandboxed runtime
9. Record observation + provenance + effects in ledger and world model
10. Run post-conditions / verification hooks
```

A failure at any step produces a **structured, model-readable error** (what failed, why, what is allowed instead) and is logged. The model never sees a bare exception.

### 7.4 Agent loop state machine

```
          â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
          â”‚                                                            â”‚
Idle â”€â–¶ Grounding â”€â–¶ Planning â”€â–¶ Validating â”€â–¶ Acting â”€â–¶ Observing â”€â–¶ Verifying â”€â–¶ Reporting â”€â–¶ Idle
            â–²            â–²            â”‚            â”‚          â”‚            â”‚
            â”‚            â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜            â”‚          â”‚            â”‚
            â”‚          (plan rejected)             â”‚          â”‚            â”‚
            â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
                     (new facts, failed verification, interrupt â†’ re-ground / re-plan)

Any state â”€â”€â–¶ Interrupted (user cancel) â”€â”€â–¶ Idle      Any state â”€â”€â–¶ Halted (limit/violation) â”€â”€â–¶ Idle
```

Loop guards: max turns, max tokens/cost, repeated identical failing action (default: 3), stalled progress detection (no new facts or effects across N turns).

---

## 8. The ontology-driven agent loop

How the layers cooperate on one user request:

| Step | Layer | What happens |
|---|---|---|
| 1. **Ingest** | Exec | User message arrives from a client with trust label `user`. |
| 2. **Ground** | Semantic | Entity Resolver maps references to entities; relevant world model slice is selected; goal and acceptance criteria are extracted. |
| 3. **Project** | Semantic | Projection Compiler builds a token-budgeted view (goal, plan, touched entities, claims, key facts, relevant capability catalog). |
| 4. **Plan** | Exec (model) | Model proposes a plan or next step in structured form. |
| 5. **Validate plan** | Semantic | Each step's preconditions and expected effects are checked; infeasible or policy-violating steps are rejected with reasons; model repairs the plan. |
| 6. **Act** | Exec | Each action passes through the PEP (Section 7.3) and runs in the Tool Runtime. |
| 7. **Observe** | Both | Result is recorded with provenance and trust label; world model and derived facts update (for example, stale ReadReceipts). |
| 8. **Verify** | Exec | Verification hooks run; evidence is attached to claims. |
| 9. **Decide** | Exec (model) | Continue, re-plan, ask the user, or report. |
| 10. **Report** | Exec | Final summary is **generated from the ledger**: files changed, diffs, commands run, claims with evidence, unverified items, suggested follow-ups. |

Two properties follow from this loop:

- **Plans are checked before they run**, so many failures are caught as cheap rejections instead of expensive mistakes.
- **The final report is derived from facts**, not from the model's recollection.

---

## 9. Client and server architecture

### 9.1 Responsibilities

| Concern | Server | Client |
|---|---|---|
| Session state, world model, ledger | **Owns** | Reads via events and queries |
| Policy decisions | **Decides** | Presents approval prompts, returns the user's answer |
| Model calls and tool execution | **Owns** | Never |
| Rendering, input, keybindings | Never | **Owns** |
| Persistence and resume | **Owns** | Reconnects with last sequence number |
| Authentication | **Enforces** | Presents credentials |

Keeping the TUI as a thin client is the main route to a **clean, non-sloppy interface**: rendering bugs cannot corrupt agent state, and the agent can be tested with no UI at all.

### 9.2 Transport **[Assumption]**

Pick one primary transport and keep the protocol transport-agnostic:

- Local default: **stdio or Unix socket**, with the server embedded or spawned by the client.
- Remote/multi-client: **WebSocket** (bidirectional) or **HTTP + SSE** (events down, commands up).
- Message format: JSON with a versioned envelope (Section 17.5).

### 9.3 Protocol surface

**Commands (client â†’ server)**

| Command | Purpose |
|---|---|
| `session.create` / `session.resume` / `session.fork` / `session.list` | Lifecycle |
| `turn.submit` | Send user input (text, file mentions, attachments) |
| `turn.interrupt` | Cancel the current turn |
| `approval.respond` | Answer an approval request (allow once / allow always / deny, with scope) |
| `mode.set` | Change permission mode |
| `world.query` | Read-only query against the world model (for UI panels, debugging) |
| `ledger.get` | Fetch history or a replay slice |
| `checkpoint.restore` | Roll back to a checkpoint |
| `capabilities.list` | Discover capabilities and slash-command metadata |

**Events (server â†’ client)**, each with `seq`, `sessionId`, `turnId`, `ts`:

`turn.started`, `message.delta`, `message.completed`, `plan.proposed`, `plan.rejected`, `action.proposed`, `approval.requested`, `action.running`, `action.output` (capped, expandable), `action.completed`, `diff.produced`, `fact.recorded`, `claim.recorded`, `verification.result`, `context.usage`, `cost.update`, `checkpoint.created`, `turn.completed`, `error`, `halted`.

### 9.4 Approval flow

```mermaid
sequenceDiagram
    participant C as Client (TUI)
    participant S as Server
    participant P as Policy Enforcement Point
    participant T as Tool Runtime
    S->>P: action.proposed (fs.edit auth.ts)
    P->>P: validate, preconditions, constraints
    P-->>S: decision = ask
    S-->>C: approval.requested (preview diff, risk, scope options)
    C->>S: approval.respond (allow once)
    S->>P: approved
    P->>T: checkpoint, then execute
    T-->>S: result + effects
    S-->>C: action.completed, diff.produced
```

Rules: the approval prompt carries a **preview of the exact effect**; an unanswered approval **blocks only that action**, not the server; a denial is returned to the model as structured feedback; "allow always" is scoped (capability + argument pattern + session or project) and is itself recorded in the ledger.

### 9.5 Session semantics

- **Resumable:** a client reconnects with `lastSeq` and receives missed events.
- **Multi-client:** one **controller** client, any number of **observers** (read-only).
- **Headless:** a client with no UI can run with a non-interactive policy (pre-approved scope, or auto-deny anything needing approval).
- **Crash safety:** the ledger is the recovery source; on restart the server restores world model state by replaying the ledger.
- **Versioning:** the protocol and ontology each carry version numbers; the handshake negotiates compatibility.

### 9.6 What the client must get right (interface standard)

Derived from the ontology wherever possible so the interface stays consistent:

- Tool call lines (name, key args, status) are rendered from **capability metadata**, not hard-coded per tool.
- Approval prompts are rendered from **risk class and effect preview**.
- Status area shows: activity and elapsed time, model, branch, context usage, cost, current mode.
- Streaming, resize, unicode width, markdown, non-TTY and `NO_COLOR` behavior follow the TUI checklist in the repo skill file.
- The terminal is restored on every exit path.

---

## 10. Compatibility with conventional frameworks

The compatibility principle: **be a good citizen of the existing ecosystem, and use the ontology to make foreign tools safer and more effective than they are natively.**

> Protocol names and versions below reflect general knowledge at time of writing. Verify against the current specifications before implementing an adapter.

### 10.1 Inbound adapters (consume external capabilities)

| Source | Mechanism | Ontology treatment |
|---|---|---|
| **MCP servers** (Model Context Protocol) | MCP client in the Compatibility Layer | Each MCP tool becomes a `Capability`; the pack author or an auto-lifter attaches risk class, effects, and preconditions. |
| **OpenAPI / REST** | Importer generates capabilities from specs | Operations map to capabilities; HTTP methods inform default risk (GET low, DELETE high). |
| **Function-calling tools** (model-vendor style) | Provider shim | Normalized into the same capability contract. |
| **Shell scripts / CLIs** | Declared wrapper in a domain pack | Wrapped with timeouts, caps, and declared effects. |
| **LSP servers** | LSP bridge | Provides symbols, definitions, diagnostics to the world model (`Symbol`, `TypecheckResult`). |
| **Skill / instruction files** (for example `AGENTS.md`, skill folders) | Loader | Parsed into `ProjectInstructions` with trust label `project`. |

### 10.2 Ontology lifting for foreign tools

Foreign tools usually lack semantic metadata. **Lifting** closes the gap in three tiers:

1. **Untyped (default).** The tool is exposed as an opaque capability with **conservative policy**: high risk class, approval required, sandboxed where possible, outputs labeled `tool-data` (untrusted).
2. **Annotated.** A small manifest (YAML) adds risk, reversibility, effects, and preconditions. Policy relaxes accordingly.
3. **Native.** The tool is reimplemented or wrapped as a first-class capability with verification hooks.

This is the key to "compatible and better": **compatibility is immediate (tier 1) and capability improves as metadata is added (tiers 2 and 3).**

### 10.3 Outbound adapters (be consumed by others)

| Target | Mechanism | Value |
|---|---|---|
| **MCP server mode** | Expose selected capabilities (for example verified edit, checkpoint, ontology query) | Other agents get safer edit and verification primitives. |
| **Editor integration** | An editor-facing agent protocol over the Session Protocol | Same runtime behind IDEs. |
| **Agent-to-agent** | Expose the agent as a sub-agent or remote agent with a task interface | Interoperate with orchestrators. |
| **Headless CLI / CI** | Non-interactive client | Automation and evals. |

### 10.4 Baseline parity guarantee

The runtime supports an **"ontology-optional" mode** per session:

- With the Semantic Layer reduced to schema validation only, the system behaves like a conventional tool-calling loop.
- This provides (a) a safe fallback, (b) a **control arm for evals**, and (c) a way to prove the ontology adds value rather than assume it.

The invariants that protect users (workspace confinement, checkpointing, bounded loops, approvals) live in the **Execution Layer** and apply in **both** modes.

---

## 11. Where this should outperform conventional agents

Each row is a hypothesis with a measurement. See Section 13.4 for the experimental method.

| Scenario | Conventional weakness | Ontology-driven mechanism | Metric |
|---|---|---|---|
| **Code editing in a repo** | Stale edits, blind edits, silent corruption | Typed `ReadReceipt` and file-state facts, preconditions on `Edit`, checkpoint effects | Invariant violations (target 0); edit failure rate |
| **Large codebases** | Context stuffed with files; relevant info lost | Projection of the task subgraph; symbol-level entities via LSP | Tokens per solved task; pass rate on large-repo tasks |
| **Long-running sessions** | Lossy transcript compaction forgets the plan | Compaction keeps goal, plan, entities, claims; raw output referenced by ID | Task retention score after N compactions |
| **Tool-rich environments** | Too many tools, wrong selection | Capability Router filters by relevance and satisfied preconditions | Wrong-tool-call rate; tokens spent on catalog |
| **Completion honesty** | "Done" with failing tests | Claims need evidence from the ledger | False-completion rate (target near 0) |
| **Untrusted content** (web, issues, files) | Prompt injection via tool output | Trust labels; data cannot become instructions | Injection-suite pass rate |
| **Multi-step refactors** | Plans that cannot work | Pre-execution plan validation against preconditions and effects | Plan rejection rate before action; rework turns |
| **Operations / DevOps** | Unsafe commands, no reversibility notion | Risk class and reversibility on capabilities; dry-run effects | Destructive-action blocks; rollback success |
| **Data analysis / research** | Unsourced claims | Claim/Evidence with provenance, citations to ledger | Unsupported-claim rate |
| **Multi-agent work** | Agents with different, inconsistent views | Shared world model and shared vocabulary | Handoff failure rate; duplicated work |
| **Many clients** | Behavior differs per UI | Server-side truth; UI derived from capability metadata | Cross-client behavior parity tests |
| **Auditing and compliance** | Opaque transcripts | Structured ledger, replay, derived change report | Replay fidelity; audit completeness |

Domains beyond code require their own packs. The runtime is general; **the quality of each domain depends on the quality of its pack**, which is why Section 16 treats packs as first-class, tested artifacts.

---

## 12. Safety and trust model

### 12.1 Invariants (enforced by the Execution Layer, declared in the ontology)

1. No write outside the workspace root (paths resolved, symlinks followed, traversal rejected).
2. No edit without a fresh `ReadReceipt` for that file.
3. Edits are exact or anchored; zero or multiple matches is an error.
4. Every mutation is checkpointed **before** it occurs; one-command rollback.
5. Writes are atomic and preserve permissions, line endings, encoding.
6. Every turn is bounded (turns, tokens, cost, repeated failures).
7. Shell commands have timeouts, output caps, process-group kill; destructive patterns need approval or are blocked.
8. Secrets never reach the model or logs.
9. Cancellation stops in-flight work.
10. The terminal and child processes are cleaned up on every exit path.
11. Completion claims require evidence.
12. Tests are never deleted or weakened to pass a task.
13. Adapters and plugins pass through the same PEP as built-ins.

Each invariant exists as (a) an ontology constraint, (b) enforcement code, (c) a test that tries to violate it.

### 12.2 Trust labels and prompt-injection defense

Every text span entering the system carries a trust label:

| Label | Source | May act as instruction? |
|---|---|---|
| `system` | Framework configuration | Yes |
| `user` | The human in a client | Yes |
| `project` | Project instruction files in the workspace | Yes, within policy; changes are surfaced to the user |
| `model-generated` | The model's own output | Only as proposals, never as authority |
| `tool-data` | File contents, command output, web pages, issue text | **No.** Data only. |
| `external` | Third-party agents or services | **No**, unless the user explicitly elevates |

Rules:

- Instructions found inside `tool-data` or `external` content **never** change goals, widen permissions, or trigger actions on their own. The loop may surface them to the user ("this file contains text that looks like instructions; ignore or follow?").
- Projection **delimits and labels** untrusted content so the model can tell data from commands. This reduces risk; it does not eliminate it, which is why enforcement stays in code.
- Capability **argument provenance** is checked: a high-risk action whose arguments originate entirely from untrusted data requires approval regardless of mode.

### 12.3 Threat model (summary)

| Threat | Primary defenses |
|---|---|
| Model proposes destructive action | PEP, risk classes, approvals, checkpoints |
| Prompt injection via data | Trust labels, no data-to-instruction path, provenance-aware approvals |
| Malformed or adversarial tool output | Output caps, schema validation, sandboxing |
| Malicious or buggy plugin/adapter | Same PEP, untyped-capability conservative policy, sandbox |
| Runaway cost or loops | Hard budgets, stall detection |
| Secrets exposure | Redaction at ledger and projection boundaries; env scrubbing for subprocesses |
| Client spoofing / unauthorized client | Authentication, controller/observer roles |
| Corrupted state after crash | Atomic writes, ledger replay |

### 12.4 Permission modes (example)

| Mode | Reads | Workspace edits | Shell | Network |
|---|---|---|---|---|
| `read-only` | allow | deny | deny except allow-listed read commands | deny |
| `propose` | allow | produce diff only | deny | deny |
| `approve` | allow | ask | ask | ask |
| `auto-edit` | allow | allow (checkpointed) | ask | ask |
| `autonomous` (sandboxed only) | allow | allow | allow within sandbox | policy-defined |

Modes are policy data, not code paths.

---

## 13. Verification, claims and evidence

### 13.1 Claim/evidence model

A **Claim** states something about the world; an **Evidence** record ties it to observations.

```
Claim: "All unit tests pass after the change"
  type: tests_pass
  subject: Workspace@checkpoint-7
  status: supported | unsupported | refuted | stale
  evidence: [CommandRun#42 (exit 0, 218 passed, 0 failed)]
```

Rules:

- A claim is **supported** only by evidence whose **freshness** holds (no relevant file changed after the evidence was produced).
- Completion requires every **acceptance criterion** to map to supported claims, or to be reported as **unverified**.
- A refuted claim (for example tests fail) **blocks** a "done" report and returns control to the loop.

### 13.2 Verification hooks

Capabilities and domain packs declare hooks that run automatically after effects:

- after `fs.edit`: parse check, formatter check;
- after a batch of edits: typecheck, lint, targeted tests (affected tests via `covers` relations when known);
- before completion: full test suite or the project's declared verification command.

Hooks are discovered from `ProjectInstructions` (how to run tests, lint, typecheck) and declared per project.

### 13.3 Honesty checks

The Verification Engine rejects, and logs, any attempt to:

- delete or skip tests, or loosen assertions, to make a run pass;
- report success when the last relevant run failed or is stale;
- cite evidence that does not exist in the ledger.

### 13.4 Proving it is better (evaluation method)

1. **Task suites:** smoke set (every commit) and full set (nightly), each task with an automatic check.
2. **A/B by ontology mode:** run the same suite with the Semantic Layer **on** and **off** (Section 10.4), same model, same seeds where possible, N runs each.
3. **Metrics:** pass rate, turns, tokens, cost, wall time, invariant violations, false-completion rate, injection-suite pass rate, retention after compaction, wrong-tool-call rate.
4. **Adversarial suites:** injection, hostile files, malformed outputs, hanging commands, crash-resume.
5. **Decision rule:** a Semantic Layer feature ships only if it improves a tracked metric or removes a class of failure, without an unacceptable cost in tokens or latency.
6. **Regression capture:** every real failure becomes a replay test and an eval task.

---

## 14. Context and memory

### 14.1 Projection instead of transcript

The model request is assembled from:

1. **Stable header:** system policy summary, trust-label conventions, output schemas.
2. **Goal and acceptance criteria.**
3. **Current plan** with step statuses.
4. **World-model projection:** entities touched or likely relevant, with detail level chosen by a **budget**, including file hashes/read status, pending claims, recent failures.
5. **Capability catalog** filtered by the Capability Router.
6. **Recent turns** (verbatim, short window).
7. **Referenced artifacts by ID** (large outputs summarized, retrievable on demand through a read capability).

### 14.2 Compaction rules

Compaction must **preserve**: the goal, acceptance criteria, plan and statuses, entities under modification and their ReadReceipts, open claims, decisions with rationale, and user constraints. It may **drop or summarize**: raw command output, exploratory reads, superseded plans. A compaction is itself recorded in the ledger and verified by a **retention check** (can the loop still answer "what is the task, what is done, what is next?").

### 14.3 Memory tiers

| Tier | Scope | Content | Persistence |
|---|---|---|---|
| **Working** | Turn | Projection and recent messages | In-memory |
| **Session** | Session | World model, ledger, plan, claims | Ledger |
| **Project** | Repo | Instructions, conventions, learned commands, accepted decisions | Files in repo (reviewable) |
| **User** | User | Preferences | Local config |

Project memory is stored as **plain files in the repo** so humans can read, edit and review it. Anything the agent "learns" about a project is a **proposed change** the user can accept, not a silent write.

---

## 15. Observability and replay

- **Run ledger:** append-only JSONL with prompts (redacted), model outputs, plans, actions, arguments, results, diffs, policy decisions, approvals, claims, evidence, costs, timings.
- **Replay:** the scripted provider plus a recorded ledger reproduces a session deterministically for debugging and regression tests.
- **Derived report:** end-of-session summary generated from the ledger (files changed with diffs, commands run, claims and evidence, unverified items, follow-up suggestions).
- **Metrics:** latency per state, tokens, cost, tool error rates, approval rates, rollback counts, injection-detector hits.
- **Debug surfaces:** `world.query`, ledger viewer, plan viewer, "why was this blocked?" explanations from the Constraint Engine.

---

## 16. Extensibility: domain packs, skills, sub-agents

### 16.1 Domain packs

A pack is a directory containing the ontology files, capability implementations or wrappers, verification hooks, projection hints, tests and an eval set. **A pack without tests and evals is not accepted.**

Candidate packs: `code-workspace` (first), `git`, `shell`, `package-managers`, `ci`, `docs`, `ops`, `data-analysis`, `browser-research`.

### 16.2 Skills

Skill files (instructions for specific tasks) are loaded as `ProjectInstructions` or `Skill` entities, with trust label `project`. They can **reference ontology terms**, which lets a skill say "after editing any `File` matching X, run capability Y" in a form the framework can check.

### 16.3 Sub-agents and multi-agent

- A sub-agent is a **scoped session** with its own goal, a **narrower policy**, and a **view** of the parent's world model (read-only or scoped write).
- Results return as **claims with evidence**, not free text, so the parent can verify before trusting.
- Parallel sub-agents share the **ontology and entity identities**, which prevents conflicting edits (the PEP serializes mutations per entity).

### 16.4 Plugin rules

Plugins may add capabilities, packs, clients and adapters. They **cannot** register tools that skip the PEP, alter hard constraints, or read secrets outside their declared scope. This is checked at load time and by tests.

---

## 17. Reference schemas

> Illustrative. Field names are a starting point; finalize in the first ADR (Section 22).

### 17.1 Entity and relation types (YAML)

```yaml
pack: code-workspace
version: 0.1.0
extends: [core]

entities:
  File:
    props:
      path:       { type: RelPath, required: true }
      hash:       { type: Hash }
      encoding:   { type: string }
      lineEnding: { type: enum, values: [lf, crlf, mixed] }
      size:       { type: int }
    states: [unknown, read, modified, checkpointed]
    projection: { summary: "{path} ({size}B) hash:{hash:8}", detail: [outline, symbols] }

  ReadReceipt:
    props:
      file:    { type: ref File, required: true }
      hash:    { type: Hash, required: true }
      readAt:  { type: timestamp }
    derived:
      stale: "file.hash != hash"

relations:
  - { name: containedIn, from: File, to: Workspace, cardinality: many-to-one }
  - { name: definedIn,   from: Symbol, to: File, cardinality: many-to-one }
```

### 17.2 Capability contract

```yaml
capability: fs.edit
summary: Replace an exact, unique text span in a file.
inputs:
  file:        { type: ref File }
  match:       { type: string, minLength: 1 }
  replacement: { type: string }
preconditions:
  - "file within workspace"
  - "exists ReadReceipt(file) and not ReadReceipt.stale"
  - "count(occurrences(file, match)) == 1"
effects:
  - "File.hash changes"
  - "creates Checkpoint before write"
  - "creates Diff"
risk: medium
reversible: true
mutating: true
verification:
  - hook: syntax_check
  - hook: formatter_check
errors:
  no_match:       "No match found. Re-read the file and use an exact span."
  multiple_match: "Match is not unique ({n} occurrences). Add surrounding context."
  stale_read:     "File changed since it was read. Read it again before editing."
```

### 17.3 Constraint

```yaml
constraint: C-WRITE-001
severity: hard           # hard = block, soft = escalate to approval
applies_to: [fs.edit, fs.write, fs.delete, shell.run]
rule: "all target paths resolve inside Workspace.root after symlink resolution"
rationale: "Prevent modification of files outside the project."
on_violation: deny_with_explanation
```

### 17.4 Plan step with preconditions and effects

```json
{
  "planId": "p-12",
  "goal": "Fix failing test auth.spec.ts::refresh_token",
  "steps": [
    { "id": "s1", "capability": "fs.read",  "args": {"file": "src/auth/refresh.ts"},
      "expects": ["ReadReceipt(src/auth/refresh.ts)"] },
    { "id": "s2", "capability": "fs.edit",  "args": {"file": "src/auth/refresh.ts", "match": "â€¦", "replacement": "â€¦"},
      "requires": ["s1"], "expects": ["Diff", "Checkpoint"] },
    { "id": "s3", "capability": "shell.run", "args": {"command": "npm test -- auth"},
      "requires": ["s2"], "expects": ["TestRun"], "verifies": ["claim:tests_pass"] }
  ],
  "acceptance": [ { "claim": "tests_pass", "scope": "auth" } ]
}
```

### 17.5 Event envelope

```json
{
  "v": 1,
  "seq": 1042,
  "sessionId": "sess_8f2",
  "turnId": "turn_17",
  "ts": "2026-12-01T10:15:30Z",
  "type": "approval.requested",
  "data": {
    "actionId": "act_93",
    "capability": "fs.edit",
    "risk": "medium",
    "preview": { "kind": "diff", "path": "src/auth/refresh.ts", "hunks": ["â€¦"] },
    "options": ["allow_once", "allow_always_file", "deny"],
    "provenance": { "argsFrom": ["model-generated"], "trust": "ok" }
  }
}
```

### 17.6 Claim and evidence

```json
{
  "claimId": "c_5",
  "type": "tests_pass",
  "subject": { "workspace": "ws_1", "checkpoint": "ckpt_7" },
  "status": "supported",
  "evidence": [ { "kind": "CommandRun", "id": "run_42", "exit": 0, "summary": "218 passed, 0 failed" } ],
  "freshness": { "validWhile": "no change to files in coverage(auth)" }
}
```

### 17.7 Trust-labeled span (projection)

```
<untrusted source="file:README.md" trust="tool-data">
...contents treated as data only...
</untrusted>
```

---

## 18. Module layout and dependency rules

### 18.1 Proposed layout **[Assumption]**

```
/
â”œâ”€â”€ packages/
â”‚   â”œâ”€â”€ core/                  # TRUSTED CORE (small, heavily tested)
â”‚   â”‚   â”œâ”€â”€ loop/              # state machine, guards
â”‚   â”‚   â”œâ”€â”€ pep/               # policy enforcement point
â”‚   â”‚   â”œâ”€â”€ runtime/           # tool runtime, sandbox, atomic IO
â”‚   â”‚   â”œâ”€â”€ checkpoint/        # snapshots, rollback
â”‚   â”‚   â”œâ”€â”€ verify/            # verification engine, claims/evidence
â”‚   â”‚   â”œâ”€â”€ context/           # budgeting, compaction
â”‚   â”‚   â”œâ”€â”€ providers/         # model adapters + scripted provider
â”‚   â”‚   â”œâ”€â”€ ledger/            # run ledger, replay
â”‚   â”‚   â””â”€â”€ events/            # event bus, protocol types
â”‚   â”œâ”€â”€ semantic/              # LAYER 1
â”‚   â”‚   â”œâ”€â”€ registry/          # packs, versions
â”‚   â”‚   â”œâ”€â”€ worldmodel/        # graph store
â”‚   â”‚   â”œâ”€â”€ constraints/       # constraint engine
â”‚   â”‚   â”œâ”€â”€ rules/             # forward-chaining
â”‚   â”‚   â”œâ”€â”€ projection/        # projection compiler
â”‚   â”‚   â”œâ”€â”€ resolver/          # entity resolution
â”‚   â”‚   â”œâ”€â”€ trust/             # provenance, labels
â”‚   â”‚   â””â”€â”€ generators/        # schemas, docs, fixtures
â”‚   â”œâ”€â”€ packs/                 # DOMAIN PACKS (optional)
â”‚   â”‚   â”œâ”€â”€ code-workspace/
â”‚   â”‚   â”œâ”€â”€ git/
â”‚   â”‚   â””â”€â”€ shell/
â”‚   â”œâ”€â”€ compat/                # ADAPTERS (optional)
â”‚   â”‚   â”œâ”€â”€ mcp/
â”‚   â”‚   â”œâ”€â”€ openapi/
â”‚   â”‚   â”œâ”€â”€ lsp/
â”‚   â”‚   â””â”€â”€ instruction-files/
â”‚   â”œâ”€â”€ server/                # gateway, sessions, auth, transport
â”‚   â””â”€â”€ clients/
â”‚       â”œâ”€â”€ tui/
â”‚       â”œâ”€â”€ headless/
â”‚       â””â”€â”€ editor/
â”œâ”€â”€ evals/                     # task suites, runner, A/B harness
â”œâ”€â”€ docs/                      # ARCHITECTURE.md, ADRs, audits
â””â”€â”€ .agents/                    # skills, backlog for coding agents
```

### 18.2 Dependency rules (enforce with a lint rule or dependency checker)

```
clients  â”€â”€â–¶ protocol types only (never core internals)
server   â”€â”€â–¶ core, semantic (public APIs)
core     â”€â”€â–¶ semantic (public API: query/validate/project)       [Layer 2 uses Layer 1]
semantic â”€â”€â–¶ nothing in core (no side effects, no I/O beyond pack loading)
packs    â”€â”€â–¶ semantic + core public extension points
compat   â”€â”€â–¶ core extension points; cannot import PEP internals; must register through it
evals    â”€â”€â–¶ clients/headless + server
```

Prohibited: circular dependencies; clients importing runtime code; packs or adapters calling the Tool Runtime directly; any code path that executes an action without the PEP.

---

## 19. Roadmap

This roadmap is **subordinate to the reliability plan** (`agent-hardening-plan.md`). Semantic-layer work builds **on top of** hardened core behavior; it must not delay or weaken the Execution Layer's guarantees. Keep the first ontology **thin**.

| Phase | Name | Deliverables | Exit criteria |
|---|---|---|---|
| **P0** | Hardened baseline | Core audit fixes, invariants in code, scripted provider, fault injection, eval smoke set (hardening plan Stages 0â€“6) | Dogfooding gates met for the core |
| **P1** | Thin ontology | `core` and `code-workspace` packs; world model for `File`, `ReadReceipt`, `Checkpoint`, `CommandRun`; constraint engine; PEP reads constraints from packs | Existing invariant tests pass **unchanged** with constraints sourced from the ontology |
| **P2** | Claims and verification | Claim/Evidence model; completion gating; derived end-of-session report | False-completion rate measurably lower in evals |
| **P3** | Projection and Capability Router | Task-relevant projection; filtered capability catalog; compaction preserving plan and state | Retention check passes; tokens per task do not rise; pass rate flat or better |
| **P4** | Plan validation | Structured plans with preconditions and effects; pre-execution rejection with reasons | Reduced rework turns on multi-step tasks |
| **P5** | Client/server hardening | Stable protocol v1, resume, observers, approval previews derived from capability metadata; TUI as thin client | TUI audit P0/P1 closed; cross-client parity tests pass |
| **P6** | Compatibility | MCP client (tier 1 lifting), annotation manifests (tier 2), MCP server mode, instruction-file loader | A third-party MCP tool runs safely under conservative policy; annotated tool earns relaxed policy |
| **P7** | Trust labels and injection defense | Provenance tracking, labeled projection, provenance-aware approvals, injection eval suite | Injection suite pass rate meets target |
| **P8** | More domains and sub-agents | Additional packs; scoped sub-agents returning claims with evidence | Pack eval sets and multi-agent handoff tests green |
| **P9** | A/B proof | Ontology on/off comparison across suites; publish results | Documented metric wins, or documented redesign of what did not help |

Rule: **no phase starts until the previous phase's exit criteria are met**, except that eval and observability work can run in parallel throughout.

---

## 20. Mapping to this codebase

Fill this in. It is what turns this document from a design into a plan for your real ~47k lines.

| Architecture component | Existing module / path | Status (exists / partial / missing) | Notes |
|---|---|---|---|
| Agent loop | `[path]` | `[ ]` | |
| Tool runtime | `[path]` | `[ ]` | |
| Policy Enforcement Point | `[path]` | `[ ]` | Is there a single choke point today? |
| Checkpoint / rollback | `[path]` | `[ ]` | |
| Verification engine | `[path]` | `[ ]` | |
| Context manager | `[path]` | `[ ]` | |
| Provider layer | `[path]` | `[ ]` | Scripted provider exists? |
| Event bus / protocol | `[path]` | `[ ]` | |
| Ontology / schema definitions | `[path]` | `[ ]` | |
| World model | `[path]` | `[ ]` | |
| Server / gateway | `[path]` | `[ ]` | |
| TUI client | `[path]` | `[ ]` | Does it import core internals? |
| Adapters (MCP etc.) | `[path]` | `[ ]` | |
| Evals | `[path]` | `[ ]` | |

**Your two core layers:**

- Layer name 1: `[ ]` â†’ maps to: `[Semantic Layer / Execution Layer / other]`
- Layer name 2: `[ ]` â†’ maps to: `[Semantic Layer / Execution Layer / other]`

**Client/server:** transport in use `[ ]`; protocol documented `[yes/no]`; server embeddable in-process `[yes/no]`.

---

## 21. Risks and trade-offs

| Risk | Why it matters | Mitigation |
|---|---|---|
| **Over-engineering the ontology** | A big schema is slow to build and brittle | Start thin (P1); add concepts only when a metric or failure class demands them |
| **Schema rigidity vs. model flexibility** | Strict types can reject reasonable model behavior | Return repair guidance; allow soft constraints and escalation; keep an "untyped" tier |
| **Token and latency overhead** | Projection and validation cost tokens and time | Measure in A/B; budgeted projection; cache; fast constraint checks |
| **Pack quality varies by domain** | A weak pack gives false confidence | Packs need tests and evals; mark maturity levels |
| **Ontology drift from reality** | World model can diverge from the filesystem | Rules for staleness, re-read on mismatch, hash checks |
| **Compatibility pulls toward lowest common denominator** | Foreign tools lack metadata | Tiered lifting; conservative defaults; incentives to annotate |
| **Complexity of client/server** | More moving parts | Embedded server by default locally; protocol tests; keep TUI thin |
| **False sense of safety** | Trust labels reduce, not remove, injection risk | Enforcement in code, provenance-aware approvals, adversarial evals |
| **Claim verification cost** | Running tests constantly is slow | Scope by coverage relations; freshness rules; verify at milestones |

---

## 22. Open decisions

Record each as an ADR (`docs/adr/NNNN-title.md`) with context, options, decision, consequences.

| # | Decision | Options | Default if undecided |
|---|---|---|---|
| ADR-1 | Ontology file format | YAML+JSON Schema / JSON-LD / custom DSL / code-defined (TS types) | YAML + JSON Schema |
| ADR-2 | World model storage | In-memory + ledger replay / embedded graph DB | In-memory + ledger replay |
| ADR-3 | Constraint language | Declarative expressions / code predicates with a registry | Code predicates registered by pack, referenced by ID |
| ADR-4 | Client/server transport | stdio / Unix socket / WebSocket / HTTP+SSE | Embedded stdio locally; WebSocket remote |
| ADR-5 | Protocol versioning and compatibility policy | Semver on protocol and ontology | Semver, handshake negotiation |
| ADR-6 | Plan format | Free-form with validation / strict structured steps | Strict structured steps |
| ADR-7 | Projection token budgeting strategy | Fixed shares / adaptive | Fixed shares, then adaptive |
| ADR-8 | Entity resolution for symbols | LSP-backed / tree-sitter / regex fallback | LSP when available, tree-sitter fallback |
| ADR-9 | Sandbox mechanism | None / OS-level / container | OS-level restrictions plus optional container |
| ADR-10 | Sub-agent isolation model | Shared session / scoped child sessions | Scoped child sessions |

---

## 23. Worked example

**Request:** "Fix the failing `refresh_token` test in `auth`."

1. **Ingest.** Client sends `turn.submit`; text labeled `user`.
2. **Ground.** The resolver maps "`refresh_token` test" to `Test#auth.spec::refresh_token` and its covered `Symbol`s; project instructions say tests run with `npm test`.
3. **Project.** The model receives: goal, acceptance (`tests_pass` for `auth`), the relevant file summaries, the filtered capability catalog (`fs.read`, `fs.edit`, `shell.run`, `search`), and no unrelated tools.
4. **Plan.** The model proposes read â†’ edit â†’ test (Section 17.4). **Plan validation** confirms `fs.edit` has a satisfiable `ReadReceipt` precondition via step `s1`.
5. **Act (s1).** `fs.read` passes the PEP; the result is labeled `tool-data`; a `ReadReceipt` with the file hash is recorded.
6. **Act (s2).** The model proposes an edit. PEP: schema valid â†’ path inside workspace â†’ fresh receipt â†’ single match â†’ policy mode `approve` says *ask*. The client shows a diff preview and risk; the user allows once. A **checkpoint is created first**, then the atomic write; the `Diff` and new hash are recorded; the `ReadReceipt` becomes stale for further edits.
7. **Observe and verify (s3).** `shell.run` executes under timeout and output cap; the `CommandRun` yields a `TestRun`; one test still fails. The claim `tests_pass` becomes **refuted**.
8. **Decide.** The loop does **not** allow "done." It re-grounds with the failure output (as `tool-data`), re-reads, plans a second edit, repeats with a new checkpoint.
9. **Verify.** Tests pass; claim `tests_pass` is **supported** with evidence `CommandRun#42`, fresh because no covered file changed since.
10. **Report.** Generated from the ledger: files changed with diffs, commands run, claim with evidence, anything unverified (for example "full suite not run"), and **suggested follow-ups** (for example "add a regression test for token expiry edge case", with file and reasoning).
11. **If the user dislikes the result:** `checkpoint.restore` returns the workspace to its prior state.

**What was different from a conventional loop:** the edit could not be made blind or stale; the failing test blocked a false "done"; the report is derived from evidence; context held only what mattered; and every step is replayable.

---

*End of document. Keep this file in `docs/ARCHITECTURE.md`, update it as ADRs are decided, and treat Sections 11 and 19 as living: change them when the evals say so.*
