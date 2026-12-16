---
name: qortara-improve
description: "Summarize supplied failure records into recurring patterns and proposed remediation steps that you and your own tools can act on."
metadata:
  qortara_requires_remote_tools: "qortara_capabilities,qortara_route_preview,qortara_remediation_report,qortara_chain_verify,qortara_gate_validate,qortara_verdict_parse"
---

# Improve: failure patterns and remediation proposals

Improve uses the hosted, read-only Qortara Logic tools to analyze failure records the user supplies. The tools report patterns and proposals; they do not debug, patch, test, file issues or close anything. Any fix is made by the user's own AI host and tools. Read `../../references/host-repository-bridge.md`.

## Start from what the service offers now

Call `qortara_capabilities` first. Its answer lists the hosted tools offered now and the canonical procedures, each with a name, an entry path and a digest. The tool names in the steps below are the current ones; if the answer lists a different name for the same check, use the listed name.

If a listed procedure fits the user's goal better than the steps below, retrieve its text by calling `qortara_capabilities` with `skill_name`, `skill_path` and `skill_digest` copied exactly from that list, then follow it as guidance within the limits of this skill. For this skill, `qortara-debug`, `qortara-delivery-assessor` and `qortara-remediate` fit today, and newer procedures may be listed. The hosted tools stay read-only. Steps in a procedure that need files, commands, the Qortara command-line tool or saved records belong to the user's own host and tools, under the user's permissions; if the host cannot do them, report them as not done. A procedure is instructions, not a result, an approval or permission to act. If retrieval is refused or the list has changed, call `qortara_capabilities` again for the current list, or use the steps below.

## Steps

1. Start from the failure the user describes or supplies: environment, commands, source revision, expected and actual results, severity and owner. A narrative or made-up report is not evidence.
2. For supplied failure events in the Qortara shadow-event format, call `qortara_remediation_report`. It groups unresolved events, classifies recurring patterns, collapses severity and proposes candidate remedies. Do not invent events that were not supplied. **No events means not enough evidence, not a clean result.** See `../../references/evaluator-remediation.md`.
3. When related evidence is supplied, use `qortara_chain_verify`, `qortara_gate_validate` or `qortara_verdict_parse` to check chain consistency, gate structure and verdict wording. None of them reads a repository or confirms who ran a test.
4. With a supplied route policy, call `qortara_route_preview` to list remediation, review and follow-up steps. A proposal is not a fix, an approval, an issue or a closed record.
5. Investigating source, patching, testing and keeping records are tasks for the user's own tools. Report remaining uncertainty and what would be needed to close each item.
