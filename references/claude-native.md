# Claude Code native integration

This edition adds three native roles: delivery-planner, delivery-implementer and evidence-reviewer. Invoke them through Claude's agent selection or ask the lead to delegate a bounded task. The planner and reviewer have read-oriented host tools plus Qortara MCP discovery; implementation inherits normal host permissions. No role changes the user's approval settings. Same-session review is advisory, not independent release approval.

The SessionStart command runs the bundled Node script (Node.js 22+ on PATH) at startup, resume, clear, compaction and fork. It prints fixed advisory context, ignores stdin, reads no customer files and makes no network calls. It neither authenticates nor consumes a hosted unit. Missing Node or a disabled hook means no reminder; the five skills and MCP remain usable. There is no automatic enforcement in this increment. Use /hooks and /agents in Claude Code to inspect discovery; use /mcp to authenticate and discover capabilities. Actual user-authorized MCP calls use the existing service and applicable quotas.

For parallel delivery, the lead assigns non-overlapping file scope and exact base, keeps shared dependencies sequential, and requests revision-bound test evidence. A lead must resolve conflicts and verify the integrated result before any separately authorized merge or release. This is not a promise of autonomous or independent approval.

Install/update using the existing README instructions. Uninstall using Claude's plugin manager; this hook creates no files or persistent state. No additional server or local engine is installed. Native host support and actual permission behavior require real Claude Code qualification.
