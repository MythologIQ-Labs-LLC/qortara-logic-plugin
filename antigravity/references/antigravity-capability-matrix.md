# Antigravity Capability Matrix

This document records observed Antigravity plugin capabilities (verified on Antigravity `44.9.1`), native hook enforcement surfaces, advisory/unavailable primitives, and authentication boundaries for `qortara-logic` (`antigravity/`).

## Host Capabilities (Antigravity 44.9.1 / Plugin Runtime)
| Primitive | Classification | Verification Status & Notes |
| --- | --- | --- |
| `plugin.json` manifest & `mcp_config.json` | `supported` | Verified via `GetAllPlugins` RPC: loads `name`, `displayName`, `version`, `logo`, `suggestedPrompts`, and `antigravity_qortara-logic` MCP server (`https://api.qortara.com/mcp`). |
| Streamable HTTP remote MCP (`https://api.qortara.com/mcp`) | `supported` | Configured via `url` in `mcp_config.json`. Live interactive OAuth sign-in and authenticated `qortara_capabilities`, `qortara_policy_evaluate`, `qortara_verdict_parse`, `qortara_repository_prepare`, and `qortara_delivery_assess` verified. |
| Skills (`skills/<name>/SKILL.md`) | `supported` | Verified via `GetAllPlugins` RPC: all 5 skills (`qortara-orient`, `qortara-govern`, `qortara-deliver`, `qortara-assure`, `qortara-improve`) discovered. |
| Custom Agents (`agents/<name>.md`) | `supported` (read-only) | Verified via `GetAllPlugins` RPC and live `invoke_subagent` (`qortara-governor`, `qortara-verifier`): all 6 role agents discovered. Installed plugin custom agents receive Antigravity's read-only toolset (`read_file`, `call_mcp_tool`) without `run_command`; shell tests must run in a shell-enabled parent session. |
| Plugin Rules (`rules/AGENTS.md`) | `supported` | Verified via `GetAllPlugins` RPC: loaded as `CORTEX_MEMORY_TRIGGER_ALWAYS_ON`. |
| Lifecycle Hooks (`hooks.json`: `PreToolUse`, `PostToolUse`, `PreInvocation`, `PostInvocation`, `SessionStart`, `Stop`) | `supported` (disabled by default; live IDE firing `NOT ESTABLISHED`) | Documented in `agy-customizations/docs/hooks.md`. `PreToolUse` supports `allow`, `deny`, `ask`, `force_ask`, and `overwrite`; `Stop` supports `continue` for bounded progression. Ships `"enabled": false` by default per `SECURITY.md` and requires explicit operator opt-in. |
| Native Pilot Enforcement (`qortara-native-pilot-hook.mjs` -> `qortara_logic_plugin.hook`) | `adapter verified` / `live IDE NOT ESTABLISHED` | Adapter/subprocess contract (`PreToolUse` refusal, `Stop` progression, fail-closed on invalid config/payload, `{}` when unarmed) is verified locally; live Antigravity IDE hook firing in an armed disposable workspace requires separate live IDE session qualification. |
| Orchestration & Resource Libraries (`lib/*.mjs`, `scripts/qortara-orchestrate.mjs`) | `advisory` | Explicit CLI/module **advisory utilities**; Antigravity does not auto-invoke or enforce them on agent turns. |
| Subagent Delegation (`invoke_subagent`) | `supported` | Supports `inherit`, `share`, and `branch` workspace isolation. `PreToolUse` with `"matcher": "*"` can intercept `invoke_subagent` before launch; child subagents run under a fresh `conversationId` and cannot inherit a parent's session-bound grant. |
| `/swarm` & `run_workflow` | `advisory` | Surface/plan-dependent; plugin must not assume programmatic control over every native orchestrator. |
| Programmatic Quota Telemetry Readback | `unavailable` | Host does not expose a plugin API for 5h/weekly quota percentages; treat as `unknown` unless user-supplied. |

## Native Hook Coverage & Bypass Boundaries
- `PreToolUse` with `"matcher": "*"` intercepts built-in tools (`run_command`, `write_file`, `edit_file`, `read_file`, `call_mcp_tool`, `invoke_subagent`, `browser_*`).
- `PostToolUse` receives `toolCall` and `error` (not the full stdout result), so independent outcome observation for Shadow capture requires external provider witness correlation (`pilot_mediator.py`) rather than relying solely on `PostToolUse` or agent self-reports.
- **Confirmed bypass surfaces:** Direct OS commands executed outside Antigravity's agent tool loop, manual user terminal commands, or unhooked IDE actions bypass Antigravity `hooks.json` unless OS/container isolation is separately enforced by the operator.

## Authentication & OAuth Notes
- Antigravity's documented OAuth callback URL is `https://antigravity.google/oauth-callback`.
- Qortara Logic's authorization server (`https://auth.qortara.com/.well-known/oauth-authorization-server`) advertises `authorization_code`, `refresh_token`, `S256` PKCE, and `/oauth/register`.
- Client registration and redirect allowlists are externally owned and must not be modified by this plugin.
