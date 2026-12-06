# Antigravity Resource-Aware Execution Policy

Qortara Logic provides an advisory resource-policy evaluator (`antigravity/lib/resource-policy.mjs`, callable via `node antigravity/scripts/qortara-orchestrate.mjs resource`) supporting three explicit optimization strategies while keeping mandatory gate requirements preserved.

## Optimization Strategies
1. **`speed-first`**: Maximizes safe parallel fan-out for read-only discovery and disjoint write lanes (within `maxConcurrency` and `maxFanOut` bounds) using faster model tiers (`flash` / `inherit`) for straightforward tasks, while retaining `pro` for architecture, difficult defects, and independent adversarial review.
2. **`cost-first`**: Minimizes token and quota consumption by preferring serial or minimal fan-out, using economical models (`flash`) for discovery and verification, and reserving `pro` strictly for high-risk governance and independent review.
3. **`balanced`**: Moderates fan-out, pairs `inherit` for implementation with `flash` for verification/reconciliation and `pro` for planning/governance/review.

## Independent Usage Pools & Windows
Never treat usage pools as interchangeable:
- `antigravity_gemini` — Google Gemini model allowance (`Gemini models`) exposed by Antigravity (tracked across `5h` and `weekly` windows where reported).
- `antigravity_claude_gpt` (alias `antigravity_claude`) — Non-Gemini model allowance (`Claude and GPT models`) exposed within Antigravity (tracked across `5h` and `weekly` windows where reported; distinct from direct Claude Code entitlements).
- `qortara_mcp` — Qortara Logic hosted MCP usage, distinguishing `freeTierRemaining`, `prepaidCreditsRemaining`, and `mcpAvailable`. Zero `prepaidCreditsRemaining` does **not** imply hosted MCP is unavailable when `freeTierRemaining > 0` or `freeTierRemaining === 'unknown'`.

Note: Host model selection (`selectableDoesNotImplyDelegatable: true`) does not establish orchestrator delegation support. If either the `5h` or `weekly` host window is `unknown`, the evaluator returns `PROCEED_WITH_UNKNOWN_QUOTA` rather than `READY`.

## Telemetry & Exhaustion Rules
- **Strict validation**: Telemetry `observedAt` timestamps are checked for validity, future skew, and staleness (default 15 minutes); numeric metrics are checked for finite, non-negative values and `[0, 100]` bounds for percentages.
- **Unknown stays unknown**: Antigravity does not currently expose a programmatic plugin RPC for reading remaining five-hour or weekly quota percentages. Treat unreported or stale telemetry as `unknown` unless explicitly supplied by the user with a valid freshness label. Never scrape credentials or invent percentages.
- **Exhaustion handling**: If the selected host pool's five-hour or weekly limit is exhausted, or if both `freeTierRemaining === 0` and `prepaidCreditsRemaining === 0` (or `mcpAvailable === false`), pause affected work (`EXHAUSTED_PAUSE`), retain a source-bound resumable checkpoint, and require revalidation on resume. Never circumvent quotas, make unauthorized purchases, or silently substitute another provider/account.
- **Gate limitation**: Resource allocation preserves mandatory gate requirements in the plan (`mandatoryGateRequirementsPreserved: true`) but does **not** execute or attest governance/review gates (`gateExecutionAttested: false`).
