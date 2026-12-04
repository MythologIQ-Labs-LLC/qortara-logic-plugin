# Host-only parallel delivery preflight

The optional `/qortara-logic:parallel-delivery` command coordinates existing Orient, Govern, Deliver, Assure and Improve workflows. It is a Claude Code host entry point, not a sixth canonical workflow, a new policy engine or a substitute for the canonical accelerated model.

A lead prepares a plan using a trusted, authorized source. The bundled Node 22+ preflight accepts bounded JSON on stdin, checks exact lowercase full Git revision, lane IDs, portable explicit relative paths, dependencies and targeted checks. No wildcards, shell strings as scope, traversal, or overlapping unordered file/directory scopes. Use ASCII path segments; actual filesystem identity, symlinks, protected paths and real Git state require independent host verification. The helper returns ordered dependency waves but does not reserve or start work. It reads no repository files, writes nothing, and sends no data. It does not execute checks supplied as text or resolve authority references. Input is capped at 256 KiB, 32 lanes, 128 paths per lane. A structurally valid result always reports authority_verified=false, profile_verified=false, dispatch_authorized=false and checks_deferred=0. On invalid input it returns exit 2. Never infer permission from exit 0.

Example (synthetic references, not an approved plan):

```json
{
  "schema": 1,
  "mode": "standard",
  "base_revision": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "profile_ref": null,
  "authority_ref": "reference to actual owner decision",
  "lanes": [
    {"id": "api", "paths": ["src/api.js"], "depends_on": [], "checks": ["targeted api tests"]},
    {"id": "docs", "paths": ["docs/api.md"], "depends_on": [], "checks": ["documentation validation"]},
    {"id": "integration", "paths": ["src/api.js"], "depends_on": ["api", "docs"], "checks": ["integrated regression tests"]}
  ]
}
```

For accelerated mode, supply the real profile reference and independently verify its applicability, expiry, authority, protected release boundary and obligations in the canonical system. If unavailable, do not claim acceleration has been admitted. The helper does not create or track assurance debt. Persist any approved plan, assignment state and receipts in the repository's existing authorized evidence system, not a plugin-owned parallel ledger. At every dependency checkpoint reconcile actual merged state, verify required checks, pin the next base, and revalidate. Never treat a wave as automatic dispatch or permission.

Native worktree isolation is requested for the implementer. Claude Code can create a worktree from the default branch rather than the parent's current revision; validate the actual HEAD before modifying anything. For agent teams, explicitly request isolation on the Agent call (frontmatter alone can be insufficient). This is a host feature, not a security sandbox; actual behavior requires native qualification. No autonomous release action is enabled.

## Live worktree custody

The command contains the plan schema inline; reading this reference from outside the project is optional. The host may restrict access to the installed plugin's own files. If it denies the helper, stop and let the user decide whether to grant a narrowly scoped plugin-directory permission for that session. Do not automatically change settings or bypass the denial.

The same helper accepts `--worktree` and JSON with `primary_root`, `lane_root`, `expected_head`. It verifies real paths, exact top level, common repository, main worktree identity, live registration and HEAD. A removed worktree directory inheriting the main checkout fails even if HEAD matches. Invoke before each edit and verify target containment separately. This is a point-in-time observation, not enforced isolation, a race-proof lease or approval. Never resume finished agents or removed worktrees via SendMessage; reconcile and use a fresh authorized dispatch instead. Actual host behavior requires separate retest.

## Model-aware delegation (optional)

The `--route` mode accepts the command's inline routing schema and checks the original delivery plan, complete assignments, estimated token budget, concurrency, caller-supplied model/effort inventory and billing labels. Routine specified mechanical work uses Haiku/low; bounded work uses Sonnet/medium; elevated work, planning and investigation use Sonnet/high unless critical or ambiguous; review and critical/ambiguous work use Opus/high. Exceptional ambiguous investigation/planning may use Fable/high only with explicit authorization. Unknown billing, unsupported effort, unavailable required model, unauthorized paid usage or incomplete inputs block routing. No automatic fallback. Fable may consume separate usage credits and noninteractive runs may bill without a prompt; verify eligibility and financial containment before dispatch. Estimates are not measured usage or enforceable caps.

The host supports model alias and effort parameters on non-fork Agent calls (per-invocation effort requires Claude Code 2.1.292+). Settings may override requests; `/tasks` may show active model and effort. Verify actual selection, not merely requested alias. Never change managed or user settings. Use a fresh lane when reassigning; preserve scope, worktree checks and all acceptance obligations. Record actual tokens including cache reads/writes when available, attempts, time, billed/covered status, and quality results; compare comparable admitted outcomes rather than raw token counts alone. See https://code.claude.com/docs/en/sub-agents and https://code.claude.com/docs/en/model-config. This mode only proposes; no dispatch, budget reservation, live model discovery, actual token metering, network requests or authority.

### Revision-bound routing receipts

The routing proposal binds the complete plan, exact expected model IDs, owner-supplied budget and lane classifications to a SHA-256 digest. It includes a positive lead overhead estimate in addition to lane estimates. The `--reconcile-routing` mode compares complete caller-supplied reported usage and resolved model/effort/billing to the original request. Each lane has one attempt; retries require a fresh authorized plan and retention of prior costs. Missing or contradictory telemetry, fallback, billing changes, unaccepted outcomes and estimate overruns require review. Host automatic fallback and effort overrides may occur despite requested settings; check them before dispatch, never bypass model refusal, and do not claim that the plugin can prevent provider-side switching. Token counters are disjoint input, output, cache read and cache write counts. Raw total is not money or subscription utilization. No evidence of savings or acceptance is authenticated by this helper. Measure comparable admitted outcomes including lead/review/integration overhead and all attempts before claiming benefit. See the command's inline receipt schema.


## Fixed paired efficiency pilot

Before any inference, freeze the protocol, actual host/environment, candidate revision, baseline and adaptive configurations and complete fixture list. Use the same isolated starting revision, task, acceptance checks, review standards, budget rules, cache conditions and permitted tools for both arms. A baseline is the existing standard delivery workflow, not a deliberately wasteful configuration. Alternate arm order across fixtures where practical. Include a ten-lane mechanical fixture and a mixed-risk fixture with required negative controls; use synthetic data, no real release, no paid overage and separately authorized capacity. Never route a critical or adversarial review lane down merely to improve the measured numbers.

Use `node tools/delivery-preflight.mjs --plan-trial` with JSON on stdin: schema=1, candidate_revision, host_version, protocol_sha256, environment_sha256, baseline_config_sha256, adaptive_config_sha256, fixtures=[{id,base_revision,task_sha256,acceptance_sha256,criteria}]. Each criterion is a distinct lowercase ID. SHA-256 values pin the external protocol and evidence, not their truth. Record the returned trial_sha256 in the authorized evidence system before testing. The helper cannot verify timing of preregistration.

After both arms, run `--compare-trial` with schema=1, trial=the original plan, trial_sha256, pairs=[{id,baseline,adaptive}]. Each arm is {base_revision,task_sha256,acceptance_sha256,config_sha256,environment_sha256,outcome,elapsed_ms,checks,runs}. Checks are [{id,status,evidence_sha256}], status pass/fail/missing (digest null only when missing). Runs are [{id,role,receipt_sha256,model_id,effort,billing,fallback,usage}]; role lead/execution/review/integration, usage={input,output,cache_read,cache_write} with disjoint counters. Include every attempt, rework and lead/review/integration inference exactly once; never substitute zero for unavailable counters. Run IDs and receipt digests must be unique across arms. Review and integration may be performed by the lead, but their cost and check evidence must be included. Record actual end-to-end elapsed time, not sum of concurrent lane durations.

The comparator refuses missing/duplicate pairs, changed fixture/configuration, missing checks, contradictory acceptance and reused run evidence. It includes all reported usage even for failed outcomes, and suppresses reduction claims when either arm is unaccepted, fallback occurs or billing is unknown. A reconciled pilot reports descriptive raw token differences only, not statistical superiority, financial savings, or authenticated acceptance. The operator must verify complete attempt custody, actual model choices, comparable conditions and independent acceptance before making a claim. No automatic trial execution, publication, network calls or persisted state. Keep any raw telemetry outside the plugin source. The local comparator does not prove that the supplied receipts are authentic or complete.

## Host-compatible custody and recovery

Native write lanes use one direct `--worktree-args` invocation with exactly three literal arguments (absolute primary root, absolute lane root, full checkpoint SHA). The same verifier remains available through `--worktree` JSON stdin. Direct mode requires no scratch write, redirection or pipeline. Every mutation, including staging and committing, requires a fresh preceding custody observation and independent path/permission checks. Do not use an alternate tool after permission denial; a late check never cures a prior mutation. Use the command's identical bounded recovery rules for standard and adaptive lanes. Preserve all failed attempts, usage and uncommitted evidence; only separately authorized fresh plans may recover. The helper is point-in-time, read-only and not a gate or enforcement sandbox.

## Chronology and price interpretation

Complete a standalone custody check before issuing one separate mutation, never batch them. A redundant same-batch check is not a preceding receipt; evaluate whether a separate preceding observation actually existed without intervening invalidation. Freeze affected work during review, distinguish a confirmed violation from an unsupported self-assessment or scheduling deviation, and retain actual evidence and required review disposition. Missing chronology stays NOT_ASSESSED; no later check cures an unchecked mutation. Use literal-path, separately prepared authorized stdin input for lead routing preflight; no composed shell commands or permission bypass.

Raw-token comparison is not a price or efficiency ranking. Supplement it with independently reconciled model-specific input, output, cache-read and cache-write pricing (exact context tier and TTL), observed billing, subscription utilization and elapsed time. Alpha.14's accepted mechanical pair used more raw tokens but lower list-price equivalents. The full trial was not accepted; screening had a ceiling effect. Do not promote a route from single-run screening or claim universal model equivalence. Keep externally approved accounting and oracle tools out of the public plugin; do not expose private receipts.
