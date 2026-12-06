# Independent host editions and release custody

Qortara Logic is the canonical proprietary service. Claude Code and ChatGPT are independent client products. They share the authenticated MCP interface and the semantics of the five portable workflows, not their native integration architecture, version numbers, packages or publication cycles.

- This repository owns the Claude Code edition, its native commands, agents, hooks, host tools, and Anthropic submission. It does not build or publish the ChatGPT edition.
- The ChatGPT distribution is built from its own source and publication path under the private engine repository's plugin/chatgpt directory. Its own acceptance gates, version and OpenAI listing remain independent. A Claude candidate is never imported wholesale into that package.
- Portable installation from this repository copies only the existing five skills and seven declared reference files. It does not install Claude-native commands, hooks, agents, manifests, MCP configuration, executables or credentials. Shared semantic corrections can be considered independently by each edition's release lane; never silently regenerate another edition from this branch.
- Native functionality in one edition does not require parity in the other. No synchronized version bumps or dual marketplace resubmission. A backend-only compatible enhancement is not an automatic package release.
- Changes to shared hosted tool names, schemas, outputs, authentication, entitlement, or lifecycle contracts require a separately owned engine change, compatibility review against both published editions, and actual connected-host regression evidence before deployment. Prefer additive evolution; do not alter a legacy consumer response to satisfy a host-specific hook. If an adapter is necessary, qualify its explicit new interface independently.
- Preserve prior artifact identities and publication evidence. Before admitting this Claude release, verify its diff is limited to this repository and compare the ChatGPT distribution against the recorded baseline. If an independently authorized ChatGPT lane changes that baseline, reconcile provenance rather than reverting legitimate work. No cross-host release dependency or permanent byte freeze is implied.

## Hosted governance checkpoint

The explicitly invoked Claude command /qortara-logic:governance-checkpoint uses existing authenticated tools and the current advertised contract. It is not automatic hook enforcement. The canonical policy evaluator returns policy evaluation results, not Claude hook decisions. A future native automatic evaluator must have a separately designed and qualified consumer-specific mapping, trusted policy and principal binding, bounded inputs, latency and usage, explicit failure semantics, and no regression of existing consumers. Never forward a raw event or change the existing evaluator response to accommodate a native hook.

## Qualification

Run Claude-native source checks and actual Claude Code acceptance for this edition. Verify separately that the portable installer still exports only its declared files. Shared backend contract changes require a separate ChatGPT actual-host test, not merely Claude success. A Claude-only release does not reopen or republish the ChatGPT listing.
