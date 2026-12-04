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
- Enforce **disjoint write ownership** across parallel implementers; refuse overlapping writable paths.
- Enforce **independent review**: an implementer must never review its own changes. A native planner/executor handoff alone does NOT constitute independent review.
- Bound fan-out, recursion depth, retries, and call budgets. Fall back to serial execution when native multi-agent primitives are unavailable.

## Resource-Aware Execution
- Support three explicit optimization strategies: `speed-first`, `cost-first`, and `balanced`.
- Account separately for Antigravity's Google (Gemini) usage pool, Antigravity's Claude usage pool, five-hour and weekly limits, and Qortara Logic MCP usage/credits. Never assume pools are interchangeable.
- Unknown or stale quota telemetry stays explicitly `unknown`; never invent percentages, scrape credentials, or silently substitute providers.
- Mandatory security, governance, and evidence gates remain unchanged regardless of optimization strategy.
