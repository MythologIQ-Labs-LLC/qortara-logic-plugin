---
name: qortara-deliver
description: "Check plans and gate artifacts before your own tools implement a change."
metadata:
  qortara_requires_remote_tools: "qortara_capabilities,qortara_route_preview,qortara_context_select,qortara_gate_validate,qortara_policy_evaluate"
---

# Deliver: check plans and gates before a change

Deliver uses the hosted, read-only Qortara Logic tools to check the plan, policies and gate artifacts for a change before the user's own AI host and tools make it. Qortara Logic does not edit code, create files, run tests, refactor, scaffold or release anything. Read `../../references/host-repository-bridge.md`.

## Start from what the service offers now

Call `qortara_capabilities` first. Its answer lists the hosted tools offered now and the canonical procedures, each with a name, an entry path and a digest. The tool names in the steps below are the current ones; if the answer lists a different name for the same check, use the listed name.

If a listed procedure fits the user's goal better than the steps below, retrieve its text by calling `qortara_capabilities` with `skill_name`, `skill_path` and `skill_digest` copied exactly from that list, then follow it as guidance within the limits of this skill. For this skill, `qortara-implement`, `qortara-refactor`, `qortara-document` and `qortara-scope-drift` fit today, and newer procedures may be listed. The hosted tools stay read-only. Steps in a procedure that need files, commands, the Qortara command-line tool or saved records belong to the user's own host and tools, under the user's permissions; if the host cannot do them, report them as not done. A procedure is instructions, not a result, an approval or permission to act. Qortara Logic itself still makes no change; the user's own host and tools make it. If retrieval is refused or the list has changed, call `qortara_capabilities` again for the current list, or use the steps below.

## Steps

1. Establish the objective, the owner and the repository details the user supplies, including the relevant architecture or governance manifest. The tool results are never permission to write.
2. Call `qortara_route_preview`, `qortara_context_select`, `qortara_policy_evaluate` and `qortara_gate_validate` on the governance packets, policies and gate artifacts the user supplies. Report the decisions and findings. Never create an approval or gate artifact to make a check pass.
3. If the checks pass and the user wants to proceed, the user's own host and tools make the change under the user's permissions. Suggest that they work from the expected revision, keep protected files and other people's edits intact, and run tests on their own systems.
4. Suggest that the user keep their plan, change, test results and review records in their own repository, and use Assure to check those records before merging or deploying.

Return what was checked, each decision with its reasons, what is missing, and the next step for the user's own tools. Never say a change, test or release was done by Qortara Logic.
