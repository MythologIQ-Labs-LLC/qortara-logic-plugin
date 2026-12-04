# Antigravity Capability Matrix

This document records observed Antigravity plugin capabilities, advisory/unavailable primitives, and authentication boundaries for `qortara-logic` (`antigravity/`).

## Host Capabilities (Antigravity 2.0 / Plugin Runtime)
| Primitive | Classification | Verification Status & Notes |
| --- | --- | --- |
| `plugin.json` manifest & `mcp_config.json` | `supported` | Verified via `GetAllPlugins` RPC: loads `name`, `displayName`, `version`, `logo`, `suggestedPrompts`, and `antigravity_qortara-logic` MCP server (`https://api.qortara.com/mcp`). |
| Streamable HTTP remote MCP (`https://api.qortara.com/mcp`) | `supported` | Configured via `url` in `mcp_config.json`. Unauthenticated probe returns `401` with RFC 9728 `resource_metadata`. Interactive OAuth sign-in pending UI qualification. |
| Skills (`skills/<name>/SKILL.md`) | `supported` | Verified via `GetAllPlugins` RPC: all 5 skills (`qortara-orient`, `qortara-govern`, `qortara-deliver`, `qortara-assure`, `qortara-improve`) discovered. |
| Custom Agents (`agents/<name>.md`) | `supported` (read-only) | Verified via `GetAllPlugins` RPC and live `invoke_subagent` (`qortara-governor`, `qortara-verifier`): all 6 role agents discovered. Installed plugin custom agents receive Antigravity's read-only toolset (`read_file`, `call_mcp_tool`) without `run_command`; shell tests must run in a shell-enabled parent session. |
| Plugin Rules (`rules/AGENTS.md`) | `supported` | Verified via `GetAllPlugins` RPC: loaded as `CORTEX_MEMORY_TRIGGER_ALWAYS_ON`. |
| Lifecycle Hooks (`hooks.json`) | `advisory` | Verified via `GetAllPlugins` RPC (`hooksJson` loaded). Ships `"enabled": false` by default pending owner admission of separate `SECURITY.md` amendment PR #17. |
| Orchestration & Resource Libraries (`lib/*.mjs`, `scripts/qortara-orchestrate.mjs`) | `advisory` | Explicit CLI/module **advisory utilities**; Antigravity does not auto-invoke or enforce them on agent turns. |
| Subagent Delegation (`invoke_subagent`) | `supported` | Supports `inherit`, `share`, and `branch` workspace isolation. |
| `/swarm` & `run_workflow` | `advisory` | Surface/plan-dependent; plugin must not assume programmatic control over every native orchestrator. |
| Programmatic Quota Telemetry Readback | `unavailable` | Host does not expose a plugin API for 5h/weekly quota percentages; treat as `unknown` unless user-supplied. |

## Authentication & OAuth Notes
- Antigravity's documented OAuth callback URL is `https://antigravity.google/oauth-callback`.
- Qortara Logic's authorization server (`https://auth.qortara.com/.well-known/oauth-authorization-server`) advertises `authorization_code`, `refresh_token`, `S256` PKCE, and `/oauth/register`.
- Client registration and redirect allowlists are externally owned and must not be modified by this plugin.
