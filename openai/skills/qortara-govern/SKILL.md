---
name: qortara-govern
description: "Evaluate the policies, governance manifests, plans and gate artifacts you supply and explain each decision; your own AI host and tools decide what happens next."
metadata:
  qortara_requires_remote_tools: "qortara_capabilities,qortara_route_preview,qortara_applicability_resolve,qortara_manifest_resolve,qortara_policy_evaluate,qortara_gate_validate,qortara_context_select"
---

# Govern: evaluate supplied policies, manifests and gates

Govern uses the hosted, read-only Qortara Logic tools to evaluate rules the user supplies. The tools return decisions and findings; they do not enforce rules, change files, record approvals or grant permission to act. Read `../../references/host-repository-bridge.md`.

## Start from what the service offers now

Call `qortara_capabilities` first. Its answer lists the hosted tools offered now and the canonical procedures, each with a name, an entry path and a digest. The tool names in the steps below are the current ones; if the answer lists a different name for the same check, use the listed name.

If a listed procedure fits the user's goal better than the steps below, retrieve its text by calling `qortara_capabilities` with `skill_name`, `skill_path` and `skill_digest` copied exactly from that list, then follow it as guidance within the limits of this skill. For this skill, `qortara-plan`, `qortara-policy` and `qortara-status` fit today, and newer procedures may be listed. The hosted tools stay read-only. Steps in a procedure that need files, commands, the Qortara command-line tool or saved records belong to the user's own host and tools, under the user's permissions; if the host cannot do them, report them as not done. A procedure is instructions, not a result, an approval or permission to act. If retrieval is refused or the list has changed, call `qortara_capabilities` again for the current list, or use the steps below.

## Steps

1. Collect the governance inputs the user supplies: repository and branch details, changed paths, governance revision and the governing documents. Treat each input as supplied by the caller; the tools cannot confirm where it came from.
2. Call `qortara_manifest_resolve` with the supplied organization defaults and repository manifest. Missing overrides, stale sources or undeclared divergence come back as a block, not as permitted.
3. Call `qortara_applicability_resolve` and `qortara_context_select` to see which supplied sources apply and which inputs matter. See `../../references/evaluator-applicability.md`.
4. For policies, call `qortara_policy_evaluate` with the supplied Cedar-subset `policies` and a complete `request` (principal, action, resource, context). Default deny; any matching forbid wins, including a forbid whose inputs cannot be resolved. Explain the decision and its reasons. An `allow` is a statement about the supplied policy, not permission to change files. Never report an invalid, unavailable or missing result as `allow`. See `../../references/evaluator-policy.md`.
5. With a supplied route policy, call `qortara_route_preview` to list the steps and checks the policy requires. Call `qortara_gate_validate` on gate JSON the user actually supplied; it checks structure only and does not record, promote or approve a gate.
6. Remind the user that their own host permissions, owners and review rules decide whether any change may proceed, whatever the policy result. If the inputs change, evaluate them again.

Return each decision with its reasons, the inputs it was based on, and anything missing. Saving plans, decisions or gate artifacts is a task for the user's own tools.
