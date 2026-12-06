# Security policy

The public Qortara Logic plugin repository distributes host-specific plugin packages alongside an authenticated, read-only remote MCP configuration. The Qortara Logic engine runs in a separately governed private service; this repository does not include that engine.

## Report a vulnerability

Please send security reports privately to **security@qortara.com**. Include the affected version, reproducible steps, expected versus observed behavior, and the potential impact. Do not include real customer data, passwords, API keys, tokens or private repository contents in reports.

**Do not disclose a vulnerability in a public GitHub issue before coordinated review.**

## Response

MythologIQ Labs, LLC will evaluate reported vulnerabilities and coordinate fixes based on severity. No guaranteed response or remediation SLA is offered during the public alpha.

## Supported versions

The distribution is currently in pre-release qualification. Version support information will be published with the first approved plugin release.

## Security boundaries

### Claude Code root distribution
The public Claude Code root distribution contains no local execution hooks, launch scripts or privileged agents. Its remote MCP configuration points to `https://api.qortara.com/mcp` and uses normal OAuth authentication. The hosted evaluator reads only the arguments supplied by the AI host; it does not grant permission to edit repositories, access local files, deploy or release software.

### Antigravity distribution (`antigravity/`)
The Antigravity distribution under `antigravity/` points to `https://api.qortara.com/mcp` using host-managed OAuth authentication and read-only hosted evaluation. It may include bounded, zero-network local advisory utilities (`antigravity/lib/*.mjs`, `antigravity/scripts/qortara-orchestrate.mjs`) and disabled-by-default (`"enabled": false`) advisory lifecycle hooks (`antigravity/hooks.json`, `antigravity/scripts/qortara-advisory-hook.mjs`) that do not forward raw tool inputs, commands, transcripts, credentials, or sensitive paths. Enabling lifecycle hooks by default, adding network egress to local scripts, or introducing active host enforcement requires separate owner authorization.
