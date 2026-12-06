# Qortara Logic for Google Antigravity

Native Google Antigravity plugin distribution for **Qortara Logic** by MythologIQ Labs, LLC.

> **Status**: Pre-release alpha (`0.1.0-alpha.1`), developed under `#532` on the `antigravity/` lane of `MythologIQ-Labs-LLC/qortara-logic-plugin`. Licensed under `LicenseRef-Qortara-Logic-Plugin` (see root `LICENSE`).

## What Is Included
- **Manifest (`plugin.json`)**: Native Antigravity plugin metadata and starter prompts.
- **Remote MCP (`mcp_config.json`)**: Streamable HTTP connection to `https://api.qortara.com/mcp`.
- **Canonical Workflow Skills (`skills/`)**:
  - `qortara-orient` — Inspect, initialize, or maintain repository governance first.
  - `qortara-govern` — Evaluate supplied policies, manifests, and gate artifacts.
  - `qortara-deliver` — Check delivery plans and readiness before host changes.
  - `qortara-assure` — Verify supplied verdicts, evidence chains, and compliance mappings.
  - `qortara-improve` — Analyze supplied failure records into remediation proposals.
- **Native Custom Agents (`agents/`)**: `qortara-architect`, `qortara-governor`, `qortara-implementer`, `qortara-reviewer`, `qortara-verifier`, `qortara-reconciler`.
- **Rules (`rules/AGENTS.md`)**: Always-on plugin governance, orchestration, and resource-pool guardrails.
- **Advisory Lifecycle Hook (`hooks.json`)**: Ships with `"enabled": false` (opt-in) under the accepted root `SECURITY.md` policy.
- **Advisory Orchestration & Resource Utilities (`lib/`, `scripts/qortara-orchestrate.mjs`)**: Explicit CLI/module utilities for capability classification, DAG/writable-scope validation, handoff validation, and resource-pool evaluation (`speed-first`, `cost-first`, `balanced`). Antigravity does not auto-enforce these utilities on agent turns.

## Installation (Local / GitHub Checkout)
Marketplace publication is a separate delivery milestone. To load from a local clone of this repository:

1. Add a workspace `.agents/plugins.json` pointing to the repository root and filtering to `antigravity` (or copy `antigravity/` to `~/.gemini/config/plugins/qortara-logic/`):
   ```json
   {
     "entries": [
       {
         "path": ".",
         "include_only": ["antigravity"]
       }
     ]
   }
   ```
   *(Verified with Antigravity Language Server `GetAllPlugins` RPC: loads `qortara-logic` with 5 skills, 6 agents, `rules/AGENTS.md`, `hooks.json`, and `antigravity_qortara-logic` MCP server.)*
2. Open Antigravity's **Customizations** view to confirm `Qortara Logic` is listed and enabled.

## Advisory CLI Usage
Invoke the advisory orchestration/resource utilities explicitly via stdin JSON:
```sh
echo '{"baseRevision":"abc1234","tasks":[{"id":"t1","role":"implementer","mode":"write","writablePaths":["antigravity/a.mjs"],"dependsOn":[]}]}' | node antigravity/scripts/qortara-orchestrate.mjs plan
```
Supported subcommands: `capabilities`, `plan`, `handoff`, `resource`.

## Authentication (OAuth + Hosted MCP)
- Endpoint: `https://api.qortara.com/mcp` (Streamable HTTP).
- Observed unauthenticated probe: `401` with `WWW-Authenticate: Bearer resource_metadata="https://api.qortara.com/.well-known/oauth-protected-resource/mcp", scope="qortara.mcp.read"`.
- Observed authorization server metadata (`https://auth.qortara.com/.well-known/oauth-authorization-server`):
  - `issuer`: `https://auth.qortara.com`
  - `grant_types_supported`: `["authorization_code", "refresh_token"]`
  - `code_challenge_methods_supported`: `["S256"]`
  - `registration_endpoint`: `https://auth.qortara.com/oauth/register` (RFC 7591 Dynamic Client Registration)
- Antigravity's documented OAuth callback URL is `https://antigravity.google/oauth-callback`.
- Complete OAuth sign-in via Antigravity's interactive MCP authentication prompt, then run `qortara_capabilities` to discover live hosted tools and workflows. (Interactive OAuth sign-in and live authenticated `qortara_capabilities`, `qortara_policy_evaluate`, `qortara_verdict_parse`, `qortara_repository_prepare`, and `qortara_delivery_assess` calls have been verified on `https://api.qortara.com/mcp`.)

## Upgrade, Disablement, and Uninstall
- **Upgrade**: Pull the latest `antigravity/` directory (or update `~/.gemini/config/plugins/qortara-logic/`). Per Antigravity's plugin documentation, user enable/disable preferences are stored in `config.json` rather than inside the plugin directory.
- **Disable**: Toggle **Qortara Logic** off in Antigravity's Customizations UI.
- **Uninstall**: Remove the plugin from Customizations (or remove the `.agents/plugins.json` entry / delete `~/.gemini/config/plugins/qortara-logic/`).

## Known Limitations
- Qortara Logic's hosted MCP is **read-only**; your Antigravity host tools perform all file edits, git operations, and test runs under your permissions.
- `antigravity/lib/*.mjs` and `antigravity/scripts/qortara-orchestrate.mjs` are **advisory utilities**, not host-enforced orchestration controls.
- Caller-supplied `actorId` strings check logical role separation only (`AGENT_PRINCIPAL_NOT_ESTABLISHED`); native subagent review within the same session is not an externally authenticated GitHub/Qortara owner approval.
- Antigravity does not expose programmatic 5-hour or weekly quota percentages to plugins; unreported or stale quota telemetry is treated as `unknown`.
- `hooks.json` ships disabled (`"enabled": false`) by default to honor the repository's root `SECURITY.md` boundary; merged `SECURITY.md` amendment PR #17 permits shipping disabled-by-default hooks, and enabling hooks by default requires separate owner authorization.
- Installed plugin custom agents (`agents/*.md`) run in Antigravity's read-only toolset without `run_command`; `qortara-governor` can inspect files and invoke live Qortara MCP tools directly, while shell verification commands (`node --test`) must run in a shell-enabled parent session.
- `agy` CLI (`agy plugin validate --strict`) and interactive UI toggle were not available in this headless qualification environment; plugin loading, multi-file upgrade, uninstall, and clean reinstall were verified via the Language Server `GetAllPlugins` RPC, and live OAuth + authenticated `qortara_capabilities` were verified in an interactive session.

## Troubleshooting
- **Tools not appearing**: Confirm the plugin is enabled in Customizations, check **Additional Options (...) > MCP Servers** for `qortara-logic`, and complete OAuth sign-in if prompted.
- **OAuth redirect error**: Verify whether `https://antigravity.google/oauth-callback` is permitted by `https://auth.qortara.com`; do not attempt to bypass OAuth or hardcode tokens in `mcp_config.json`.
- **Tests**: On an up-to-date feature checkout, run `node --test tests/antigravity/*.test.mjs` from the repository root. The non-interference test compares against `origin/main`; for a post-merge checkout or an explicitly selected integration base, set `ANTIGRAVITY_BASE_SHA` to the reviewed pre-integration commit SHA (40 lowercase hexadecimal characters). Missing, divergent or identical baseline revisions fail closed. CI supplies the exact pull-request base or push-before SHA. This is a lane-scoped check, not a whole-repository history audit.
