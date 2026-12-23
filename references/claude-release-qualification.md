# Claude Code release qualification

This is the Claude Code release lane. It does not build, alter, or publish the ChatGPT edition.

## Reproducible source receipt

Use Node.js 22+ and Git in an isolated checkout. Run:

```sh
node tools/release-audit.mjs "$(git rev-parse HEAD)" > /path/outside/repository/claude-source-receipt.json
```

The offline audit inventories the exact committed tree, checks reviewed paths and regular blob modes, file/total limits, declared publisher and plugin identity, hook registrations and command targets, off defaults, and the one authenticated MCP endpoint. It emits per-file Git object identities and SHA-256 digests and an ordered inventory digest. The output is not a signed attestation, secret scanner, archive proof, or actual host or portal result. The path allowlist must be reviewed when adding or removing files. It does not access the ChatGPT package, network, credentials, or working-copy data. Store receipts outside the submitted repository. Do not commit user logs, tokens, or local evidence folders.

CI checks out the exact PR head (or push commit), not the temporary merge ref. Each platform produces a source receipt; a separate job recomputes the inventory from the same Git commit and compares both complete receipts. Matching receipts are not independent approval or integration evidence. Requalify the final integrated commit/tree after admission; a PR-head receipt does not automatically cover a different merge commit. The auditor verifies Git blob identity as well as SHA-256. The CI receipt is not a signature.

## Install option check

Claude Code exits 0 with `"outcome":"ok"` when it rejects `--config`, and one bad option discards all of them. A rejected change also leaves any earlier saved value in place. Treat an install as configured only when its result line says `"configApplied":true` and the saved settings hold the requested values. In a disposable `CLAUDE_CONFIG_DIR`:

```sh
claude plugin install qortara-logic@qortara-logic-plugin --json --config write_review=confirm > /path/outside/repository/install.json
node tools/release-audit.mjs --install-options /path/outside/repository/install.json "$CLAUDE_CONFIG_DIR/settings.json" write_review=confirm
```

The check exits nonzero when an option was not applied, was not saved, or is not one this plugin declares. It reads only the two files, does not install anything, and does not show that a hook ran.

## Admission sequence

1. Record exact candidate commit/tree, complete CI job receipts, actual installed host version and platform, and independently reviewed changes.
2. Run Claude Code manifest and plugin validation on the exact checkout. Record CLI result, native discovery and upgrade/uninstall behavior. Verify first install without saved options, configured modes with the install option check, denied and approved actions, compaction, worktree isolation, TaskCompleted, and supported authentication. Preserve predecessor results separately.
3. Review each published component and its data/permission boundaries: local scripts and optional settings, explicit hosted tools, no automatic hosted hook evaluation, no independent approval guarantee. Qualify Claude Code-specific behavior; if a listing targets chat or Cowork, qualify the supported subset separately. Use applicable behavioral evaluations with synthetic data and approved usage budget.
4. In the authenticated Anthropic directory portal, validate the public repository at the candidate ref where supported, verify the resolved commit and selected plugin root, and record security-scan and review outcomes. If the portal resolves another revision, do not attest that it reviewed the intended candidate. Review company publisher identity, connector association, listing text, privacy/support, and license. Do not submit or publish until authorized.
5. Reconcile any packaging delta against the independently qualified host candidate. Confirm no unintended ChatGPT source/package changes and no backend deployment. For shared interface changes only, require separate connected-host compatibility receipts. Publish only the admitted artifact under its independently approved version.

Reference: https://claude.com/resources/articles/build-plugins-for-claude and https://platform.claude.com/docs/en/manage-claude/plugins-api (API marketplace validation is distinct from directory publication).

## Alpha.9 evidence and successor review

Independent host report: https://github.com/MythologIQ-Labs-LLC/qortara-logic-plugin/pull/11#issuecomment-7387131191. The exact alpha.9 runtime resolved D4 and D5 in the tested Windows host. Earlier interactive OAuth and approval evidence is documented at https://github.com/MythologIQ-Labs-LLC/qortara-logic-plugin/pull/11#issuecomment-7385055266. Do not promote predecessor observations to a new candidate without checking the delta. TaskCompleted has source coverage only and is not an accepted host feature. A limited release excluding that feature claim requires explicit owner disposition; full feature acceptance requires an actual host receipt. The successor tightens local-only instructions after an attempted discovery was denied by the host. Require a targeted independent local-only journey with no attempted hosted calls, including delegated planning, and retain an authorized hosted positive control. No script or worktree implementation change is intended. No release admission or publication authorization is implied.

## Alpha.13 pilot and successor gates

Independent report: https://github.com/MythologIQ-Labs-LLC/qortara-logic-plugin/pull/13#issuecomment-7394035754. Native routing and reported disjoint usage reconciliation passed, but mechanical adaptive delivery failed acceptance. Mixed adaptive delivery passed but had greater list-price equivalent and elapsed time than baseline. No efficacy or efficiency claim is admitted. R1/R2 permission and recovery defects and R3/R4 refusal and custody-order violations require exact successor host retest, including actual first-attempt plain command, deny/no alternate tool, custody before each mutation, stale/removed worktree, and identical recovery rules in both arms. Preserve original frozen trial and failed worktrees; preregister a new cohort. R5 estimates remain advisory; verified host controls are required for hard limits. Record raw token categories, model/tier/cache-specific price equivalents, actual billing and subscription utilization separately. The earlier release branch shares the permission/custody instruction defect and must not be admitted on predecessor evidence alone.

## Alpha.14 evidence and A1 successor

Native regression: https://github.com/MythologIQ-Labs-LLC/qortara-logic-plugin/pull/13#issuecomment-7395272661. Corrected paired trial: https://github.com/MythologIQ-Labs-LLC/qortara-logic-plugin/pull/13#issuecomment-7395535477. Screening: https://github.com/MythologIQ-Labs-LLC/qortara-logic-plugin/pull/13#issuecomment-7395938778. R1–R4 native remediation observed; A1 false-positive custody halt in mixed baseline remains a successor retest requirement. Do not discard either frozen trial. Test standalone completed-before-issued checks; confirmed missing/failed/late checks block; redundant same-batch observation with earlier valid receipt requires evidence-based disposition; missing history blocks; permission denial remains blocked. Test lead routing preflight under unchanged permissions. A2: report raw-token volume and externally reconciled list-price equivalents separately, no financial claim. Screening is descriptive with ceiling effect, not policy admission. Debug cells remain blocked pending approved isolated execution. Require newly frozen comparative cohorts and independent review before changing default routing or claiming efficiency.

## Delivery objective successor

Verify cost vs speed selection, Pareto choice without hidden weighting, equal scope/acceptance/environment, unadmitted and unknown estimates excluded, bounds without silent relaxation, billing restrictions, stable ties and no authority. Use synthetic plan estimates first; empirical full-plan cost/time, held-out admission and native qualification are separate. Preserve alpha.15 calibration cohort and existing route defaults.
