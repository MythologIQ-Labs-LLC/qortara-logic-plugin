# Architecture owner register

This is the canonical owner register for the public distribution repository, not the private engine. Read the root architecture index and owning pages before architecture-affecting work.

| Scope | Owning decision or contract | Status |
| --- | --- | --- |
| Public distribution structure and package isolation | [Multi-host distribution](architecture/multi-host-distribution.md) | Root Claude, Antigravity and OpenAI (`openai/`, ChatGPT and Codex) packages integrated; release and remaining host acceptance separate |
| Existing hosted product and authority boundary | [Public unified system](../references/unified-system.md) | Existing public contract; live capabilities require readback |
| Hosted capabilities | [Canonical capability surface](../references/canonical-capability-surface.md) | Historical baseline; discover current capabilities |
| Governance and authority | [Governance](../GOVERNANCE.md) | Initialization candidate; verify actual owner and host grants |
| Security and disclosure | [Security](../SECURITY.md) | Existing owner policy; reconcile before new host hooks ship |
| Agent-principal mapping and independent review | [Governance](../GOVERNANCE.md) | No authenticated per-agent mapping established; do not infer independence |

Do not copy proprietary engine architecture into this repository. Link accepted public contracts; private dependencies require authorized access and separate scope.
