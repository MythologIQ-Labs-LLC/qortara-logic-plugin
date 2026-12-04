# Antigravity Resource-Aware Execution Policy

Qortara Logic supports three explicit optimization strategies in Antigravity while keeping all mandatory security, governance, and evidence gates invariant.

## Optimization Strategies
1. **`speed-first`**: Maximizes safe parallel fan-out for read-only discovery and disjoint write lanes (within `maxConcurrency` and `maxFanOut` bounds) using faster model tiers (`flash` / `inherit`) for straightforward tasks, while retaining `pro` for architecture, difficult defects, and independent adversarial review.
2. **`cost-first`**: Minimizes token and quota consumption by preferring serial or minimal fan-out, using economical models (`flash` / `flash_lite` where supported) for discovery and verification, and reserving `pro` strictly for high-risk governance and independent review.
3. **`balanced`**: Moderates fan-out, pairs `inherit` for implementation with `flash` for verification/reconciliation and `pro` for planning/governance/review.

## Independent Usage Pools & Windows
Never treat usage pools as interchangeable:
- `antigravity_gemini` — Google Gemini model allowance exposed by Antigravity (tracked across `5h` and `weekly` windows where reported).
- `antigravity_claude` — Claude model allowance exposed within Antigravity (tracked across `5h` and `weekly` windows where reported; distinct from direct Claude Code entitlements).
- `qortara_mcp` — Qortara Logic hosted MCP usage and prepaid/free credit limits.

## Telemetry & Exhaustion Rules
- **Unknown stays unknown**: Antigravity does not currently expose a programmatic plugin RPC for reading remaining five-hour or weekly quota percentages. Treat unreported telemetry as `unknown` unless explicitly supplied by the user with a freshness label. Never scrape credentials or invent percentages.
- **Exhaustion handling**: If a pool's five-hour, weekly, or credit limit is exhausted, pause affected work (`EXHAUSTED_PAUSE`), retain a source-bound resumable checkpoint (`createResumableCheckpoint`), and require revalidation on resume. Never circumvent quotas, make unauthorized purchases, or silently substitute another provider/account.
- **Mandatory gates unchanged**: Neither `speed-first` nor `cost-first` may skip independent review, evidence verification, or governance preflight.
