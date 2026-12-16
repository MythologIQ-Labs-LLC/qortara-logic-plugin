# Multi-host public distribution

Status: owner-approved target architecture, 2026-12-04; root Claude and Antigravity source integrated; the OpenAI package for ChatGPT and Codex integrated as `openai/` (owner decision 2026-12-16: all plugin packaging lives in this repository); remaining host acceptance and publication not established. Source decision: owner conversation and [Antigravity scope #532](https://github.com/MythologIQ-Labs-LLC/qortara-logic/issues/532).

## Decision

Retain this repository and current public distribution identity. Target independent claude/, antigravity/, codex/, chatgpt/ (where applicable), shared/, tests/ and host-specific .github/workflows/ packages. Keep current root Claude manifests, MCP configuration, skills, references and installation paths intact until a separately qualified backward-compatible migration. No shared-root package movement under #532. Host package release tags and artifacts are independent. Shared content is public, explicitly approved, revision-pinned and changed only with cross-host qualification. Initial Antigravity work may copy approved public skills into its isolated package with provenance; do not restructure the common roots during that lane.

## Authority boundary

The private engine, hosted MCP, identity, billing and quotas remain separate. No host adapter changes them; missing compatibility is a blocker and separate owner decision. Qortara owns governance semantics; each host owns actual agent execution and model entitlements. No implied permission, principal identity, independent review or native gate equivalence. Respect existing license; new marketplace rights require owner review.

## Supersession and revalidation

This replaces the proposed separate Antigravity repository preference in #532, not any accepted engine contract. Old owner: #532 scope; new distribution owner: this document and root register, subject to review of this initialization candidate. Affected dependencies: existing root Claude install/marketplace paths, future Antigravity/Codex/ChatGPT packages, public skills and CI. Require exact host baseline comparison, package-boundary tests, independent host releases, real installed-host OAuth/MCP and governed multi-agent journeys, no cross-host modifications. Shared changes require separate approval and all affected-host regression tests. Preserve prior install paths until a migration is independently qualified.

No release, marketplace submission, shared contract change or merge is authorized by this document.
