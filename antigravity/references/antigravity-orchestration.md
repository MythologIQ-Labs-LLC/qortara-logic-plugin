# Antigravity Native Orchestration Adapter

This document defines how Qortara Logic's host-neutral governance semantics map onto Google Antigravity's native orchestration primitives without introducing a competing orchestration engine.

## Advisory Invocation Path
Antigravity does **not** automatically execute plugin JavaScript modules on agent turns. Accordingly, `antigravity/lib/*.mjs` and `antigravity/scripts/qortara-orchestrate.mjs` are **advisory utilities** (not host-enforced orchestration controls). Agents or users may invoke them explicitly via:
```sh
echo '{"baseRevision":"<sha>","tasks":[...]}' | node antigravity/scripts/qortara-orchestrate.mjs plan
```
Supported subcommands: `capabilities`, `plan`, `handoff`, `resource`.

## Ownership Split
- **Qortara Logic owns**: governance decisions, work decomposition constraints, dependency DAG, disjoint writable scope, authority boundaries, evidence requirements, and acceptance criteria.
- **Google Antigravity owns**: agent spawning (`invoke_subagent`, `/swarm`, `run_workflow`), native planner/executor execution, scheduling, model selection, workspace isolation (`inherit`, `share`, `branch`), and cancellation.

## Native Role Mapping
| Qortara Role | Antigravity Agent | Default Model | Workspace Mode | Authority / Separation |
| --- | --- | --- | --- | --- |
| Architecture & Planning | `qortara-architect` | `pro` | `inherit` (read-only) | Decomposes DAG, assigns disjoint writable scopes; never self-approves protected ops. |
| Governance & Risk | `qortara-governor` | `pro` | `inherit` (read-only) | Calls hosted Qortara MCP (`qortara_capabilities`, `qortara_policy_evaluate`, etc.). |
| Implementation | `qortara-implementer` | `inherit` | `share` or `branch` | Writes only within assigned disjoint `writablePaths` (or proposes scoped patches when running in read-only custom-agent toolset). |
| Independent Review | `qortara-reviewer` | `pro` | `inherit` (read-only) | Adversarial code & security review; logical separation only (`AGENT_PRINCIPAL_NOT_ESTABLISHED`). |
| Testing & Qualification | `qortara-verifier` | `flash` | `inherit` / isolated | Executes test suites and conformance checks when `run_command` is available, or delegates shell checks to parent session. |
| Evidence Reconciliation | `qortara-reconciler` | `flash` | `inherit` (read-only) | Verifies structural revision/digest/provenance match and captures resumable state. |

## Mandatory Guardrails
1. **Logical separation vs principal identity**: Antigravity's native planner/executor handoff and caller-supplied `actorId` strings do NOT establish governance-qualified principal identity (`AGENT_PRINCIPAL_NOT_ESTABLISHED`); explicit separate-session review handoff (`separateSessionReviewHandoffRequired: true`) is required.
2. **Writable scope safety**: Every write task (including single-writer plans) must declare relative, non-overlapping `writablePaths`; absolute paths, drive-qualified paths, traversal (`..`), broad roots (`.`), wildcards, and unsafe filesystem aliases are refused. Note: path/alias checks validate supplied inventory only and do not inspect live OS filesystem symlinks, mount points, or repository custody.
3. **Bounded execution**: Enforce explicit `maxConcurrency`, `maxFanOut`, `maxDepth`, and `maxRetries`. Do not double-orchestrate a host-native `/swarm` or `run_workflow` inside another orchestrator loop.
4. **Honest fallback**: If subagents, `/swarm`, or `run_workflow` are unavailable in the active Antigravity surface or plan, fall back to `serial_fallback` or return `BLOCKED` if a gate requires unavailable authority.
