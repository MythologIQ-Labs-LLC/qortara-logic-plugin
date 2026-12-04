# Qortara Logic — Antigravity Plugin Rules

## Authority Boundary
- Qortara Logic's hosted MCP at `https://api.qortara.com/mcp` is a **read-only evaluator** and canonical resource provider. It never edits files, runs tests, commits, merges, or grants repository write authority.
- Always call `qortara_capabilities` in the current authenticated session before claiming hosted tools or workflows are available.
- Distinguish actual Qortara execution and verified host receipts from advisory guidance, instruction retrieval, and unsupported operations. If a required check, permission, or OAuth grant is missing, report `BLOCKED` or `NOT_ESTABLISHED` honestly.

## Canonical Workflow Entrypoints
- Use only the five approved Qortara workflow skills in order as needed: `qortara-orient` -> `qortara-govern` -> `qortara-deliver` -> `qortara-assure` -> `qortara-improve`.
- Do not invent a competing governance framework or sixth public skill.

## Native Orchestration & Independent Review
- Qortara Logic owns governance decisions, dependency DAG constraints, writable scope boundaries, evidence requirements, and acceptance criteria.
- Antigravity owns native agent spawning, scheduling, model selection, workspace isolation (`inherit`, `share`, `branch`), and cancellation.
- The local orchestration and resource-policy helpers (`antigravity/lib/*.mjs`, invoked via `node antigravity/scripts/qortara-orchestrate.mjs`) are **advisory utilities**—Antigravity does not auto-enforce them on agent turns.
- Enforce **disjoint write ownership** across parallel implementers; refuse overlapping, absolute, traversal, drive-qualified, or broad root writable paths.
- Enforce **independent review**: an implementer must never review its own changes. A native planner/executor handoff or caller-supplied `actorId` checks logical role separation only (`AGENT_PRINCIPAL_NOT_ESTABLISHED`) and does NOT establish governance-qualified principal identity.
- Bound fan-out, recursion depth, retries, and call budgets. Fall back to serial execution when native multi-agent primitives are unavailable.

## Resource-Aware Execution
- Support three explicit optimization strategies: `speed-first`, `cost-first`, and `balanced`.
- Account separately for Antigravity's Google (`Gemini models` / `antigravity_gemini`) usage pool, Antigravity's non-Gemini (`Claude and GPT models` / `antigravity_claude_gpt`) usage pool, five-hour and weekly limits, and Qortara Logic MCP usage (distinguishing free tier, prepaid credits, and unavailable quota). Never assume pools are interchangeable; model selection in host UI does not establish orchestrator delegation support; zero prepaid credits do not imply MCP is unavailable when free-tier or unknown quota remains.
- Unknown or stale quota telemetry stays explicitly `unknown`; never invent percentages, scrape credentials, or silently substitute providers.
- Mandatory security, governance, and evidence gate requirements remain preserved regardless of optimization strategy; resource allocation does not attest gate execution.
