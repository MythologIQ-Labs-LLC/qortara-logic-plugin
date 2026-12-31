# Security policy

The public Qortara Logic plugin repository distributes host-specific plugin packages. The Claude Code root package includes workflow instructions, native subagents, an advisory session hook and an authenticated, read-only remote MCP configuration. The Qortara Logic engine runs in a separately governed private service; this repository does not include that engine.

## Report a vulnerability

Please send security reports privately to **security@qortara.com**. Include the affected version, reproducible steps, expected versus observed behavior, and the potential impact. Do not include real customer data, passwords, API keys, tokens or private repository contents in reports.

**Do not disclose a vulnerability in a public GitHub issue before coordinated review.**

## Response

MythologIQ Labs, LLC will evaluate reported vulnerabilities and coordinate fixes based on severity. No guaranteed response or remediation SLA is offered during the public alpha.

## Supported versions

The distribution is currently in pre-release qualification. Version support information will be published with the first approved plugin release.

## Security boundaries

### Claude Code root distribution

The SessionStart hook and the optional file-change review hook execute only their bundled Node scripts and print fixed advisory context, the state of this plugin's own optional settings, or a confirmation request for native file-write tools. They never echo an unrecognized setting value, and do not read event input or project data, write files or make network calls. One more PreToolUse hook, the native pilot, runs on every tool call. While none of its operator variables is set, it returns no decision without reading the event. Once they are set it is different: it reads the raw tool event and starts a program the operator supplies, or refuses, as described under Claude native pilot below. File-change review is off by default and cannot grant permissions. The bundled agents use normal Claude Code permissions; they do not grant themselves authority. See [native integration](references/claude-native.md). Its remote MCP configuration points to `https://api.qortara.com/mcp` and uses normal OAuth authentication. The hosted evaluator reads only the arguments supplied by the AI host; it does not grant permission to edit repositories, access local files, deploy or release software.

The optional execution observation hooks parse a maximum of 256 KiB of host-event input in memory. They emit only a fixed outcome, an allowlisted tool name and an optional validated duration to Claude's context; no raw payload, identifiers, project files, credentials or errors are emitted. No persistent plugin ledger or external transmission is implemented by the hooks. Claude's normal session context handling still applies. Disabled by default.

Optional completion review reads bounded host event input in memory and checks explicit completion marker and field presence. It emits fixed feedback only, never raw final messages, task subjects, identifiers or transcripts. It requests at most one corrective continuation per host-reported continuation sequence; it neither executes tests nor approves work. Off by default.

The optional host-only parallel delivery preflight consumes bounded plan JSON via stdin. Plan mode performs structural checks without repository reads or subprocesses. Worktree verification mode resolves the supplied absolute roots and invokes local, read-only Git commands with bounded output and timeout to inspect repository identity, worktree registration and HEAD. It performs no repository writes, hosted requests or approvals; it returns a point-in-time observation, not a sandbox or lease. Native isolation, target containment and permissions remain host-owned. A denied or unavailable check stops the governed lane. No plugin setting grants additional host permissions.

Optional hook settings are read from the host-exported option variables; missing values default to off. They are user preferences rather than a security boundary. Node.js 22+ must be present to run the scripts; missing Node produces host errors without establishing any gate.

Optional compaction continuity emits fixed instructions to Claude's summary and session context; it does not read transcript content, compaction summaries, or custom instructions, store anything, or make network requests. It never blocks compaction. The host's own context retention policy still applies.

Explicit local-only and no-hosted-calls instructions apply to discovery and delegated roles as well as evaluations. Required unavailable checks remain unassessed. These are agent instructions, not enforced network isolation; a hard no-network requirement needs independently verified host restrictions. The hosted call budget (one capability discovery per session, up to 10 calls for a workflow or checkpoint and 40 for a task before asking) is guidance to the assistant in the same way. Nothing in this plugin counts or blocks calls; the service's own limits apply separately. TaskCompleted is source-tested only and must not be relied on as a qualified host gate.

Optional model routing parses bounded caller-supplied plan and budget data locally, makes no hosted calls, and does not change settings, start agents, reserve funds or enforce a financial limit. Actual model, effort, billing eligibility and hard limits require verified host controls. Unknown or disallowed routes fail closed. No raw task text or owner reference is emitted.

Routing receipt reconciliation validates a caller-supplied plan digest and reported model/effort/billing/usage without reading transcripts, invoking hosted tools or persisting a ledger. No run handle or task text is emitted. Automatic host fallback may occur outside plugin control. Receipt matching does not authenticate usage or establish acceptance, savings or spend authority.

The optional paired trial comparator consumes bounded synthetic or authorized receipt data locally, checks fixed trial and evidence digests, and emits descriptive totals only for supplied data. It does not run experiments, validate provenance, grant budget or authenticate acceptance. No run handles or raw task/check content are emitted; retain raw receipts in the authorized evidence system.

The direct worktree argument mode passes exactly three literal arguments to the existing read-only verifier, without a scratch file or stdin. It does not intercept edits or enforce chronological custody. The host and authorized lead must verify custody before each mutation. A denial is not grounds for an alternate tool or automatic redispatch; preserve violations and block affected work. No new permissions, hook, network or write capability is added.

Chronological custody adjudication remains advisory and evidence-dependent: complete a standalone check before issuing a separate mutation, freeze affected work on a suspected deviation, and resolve using actual authorized receipts. Neither an agent's self-assessment nor a later observation establishes historical custody. Missing evidence or permission denial remains fail-closed. No transcript access or edit interception is added. Raw-token differences are not financial or subscription metrics.

User-directed objective selection only compares caller-supplied admitted whole-plan estimates. It does not verify admission, authorize dispatch, enforce spending, guarantee deadlines or change required review. Paid or unknown billing is excluded; hard limits need external enforcement. Never treat a price estimate or a cheaper model as permission to bypass custody or acceptance.

### Antigravity distribution (`antigravity/`)
The Antigravity distribution under `antigravity/` points to `https://api.qortara.com/mcp` using host-managed OAuth authentication and read-only hosted evaluation. It may include bounded, zero-network local advisory utilities (`antigravity/lib/*.mjs`, `antigravity/scripts/qortara-orchestrate.mjs`) and disabled-by-default (`"enabled": false`) advisory lifecycle hooks (`antigravity/hooks.json`, `antigravity/scripts/qortara-advisory-hook.mjs`) that do not forward raw tool inputs, commands, transcripts, credentials, or sensitive paths. Enabling lifecycle hooks by default, adding network egress to local scripts, or introducing active host enforcement requires separate owner authorization.

The separate Antigravity native pilot adapter is disabled by default. It requires an explicitly armed operator configuration and an independently supplied local engine, root, grant and digest pin; the Stop path also requires progression state. The adapter forwards bounded host events to the local engine, not the hosted service. The bounded pilot refuses unestablished scope; it does not grant host permissions, install the engine, establish automatic operational Shadow capture or provide universal tool mediation. Live hook decisions and Stop behavior were reported in the publisher's own testing; native provider execution remains unestablished in Antigravity. See [native pilot source](antigravity/scripts/qortara-native-pilot-hook.mjs). Production activation requires separate admission.

### Claude native pilot (`hooks/native-pilot.mjs`)

The Claude native pilot PreToolUse bridge is dormant by default. It is not one of the plugin's four settings: an operator arms it through environment variables, and the plugin ships no engine for it.

- **What it needs:** `QORTARA_NATIVE_PILOT_ARMED=1`, absolute `ROOT`, `GRANT`, `PYTHON` and `SRC` paths and a `PIN` (each with the `QORTARA_NATIVE_PILOT_` prefix). The pin is the lowercase SHA-256 digest of the grant, not a path. The operator provides the Python interpreter (3.11 or later), the engine source, the grant and Git.
- **What it reads:** the complete raw host event for every tool call, up to 64 KiB. That includes the tool's name and input, such as a command or file content, the session ID, the working directory and the transcript path.
- **What it runs:** the operator's interpreter, without a shell, in the operator's root, with the engine module from the operator's source folder. It passes the raw event on standard input and the root, grant path and pin as arguments. This is code from outside this package, running with the user's own operating-system permissions. The bridge makes no network call and stores nothing; what the engine does with the event is the operator's responsibility.
- **What environment it passes:** only `PATH`, `PATHEXT`, `SYSTEMROOT`, `SYSTEMDRIVE`, `WINDIR`, `COMSPEC`, `TEMP`, `TMP`, `TMPDIR`, `LANG` and `LC_ALL` where present, plus its own `PYTHONPATH` and `PYTHONSAFEPATH`. On Windows, Node.js itself also adds `HOMEDRIVE`, `HOMEPATH`, `LOGONSERVER`, `USERDOMAIN`, `USERNAME` and `USERPROFILE`, which name the user and their profile folder. No other session variable is passed, so tokens and keys held in the environment do not reach the engine that way. An interpreter that needs another variable does not start, and the call is refused.
- **When it refuses:** when `ARMED` is `1`, or any path or the pin is set, but the full set above is incomplete or invalid; when the event is over 64 KiB, not valid UTF-8 JSON, not a PreToolUse event, or has no session, folder or tool name; when input does not arrive within one second; and when the engine cannot start, takes over 10 seconds (it is then killed), exits with an error or a signal, or prints anything. Only an exit code of zero with no output leaves the decision to the host. It never grants a permission, and it does not show the engine's output.
- **When it cannot refuse:** if Node.js is missing or the host's 15-second limit passes, Claude Code continues without this check. This was observed on Linux with Claude Code 2.1.358.

The operator must protect the interpreter, source, environment, grant and pin from the governed agent; this is not a tamper-resistant sandbox. What is admitted depends on the operator's engine and grant. The only grant exercised with this bridge is a disposable issue-read fixture, not ordinary development. No automatic capture, hosted evaluation, permission grant or production activation is implied. Qualification in a signed-in installed host is outstanding.
