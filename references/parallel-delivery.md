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
