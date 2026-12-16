# Qortara Logic for OpenAI (ChatGPT and Codex)

This lane holds the public OpenAI plugin package for **Qortara Logic** by MythologIQ Labs, LLC: five workflow skills, ten references, the hosted MCP connection and the approved logo. It is the source for the ZIP uploaded to the OpenAI plugin directory, which serves ChatGPT and Codex.

The package connects only to the hosted, read-only evaluator at `https://api.qortara.com/mcp` (streamable HTTP, OAuth with Dynamic Client Registration, scope `qortara.mcp.read`). It has no app binding, no lifecycle hooks and no credentials.

## Versions

- `0.2.1` (in `plugin.json`) is the resubmission candidate. It describes the hosted tool set without a fixed tool count.
- `0.2.0` is the reviewed, published version.

This lane was moved from the private engine repository (`plugin/chatgpt/public` at commit `2679ff8c`); every shipped file is byte-identical to that source.

## Build and verify

Requires Node 24. From the repository root:

```sh
node --test tests/openai/*.test.mjs
node openai/scripts/build-submission.mjs
```

The builder checks the package against the OpenAI public-submission rules and refuses to build if any rule is broken. It refuses app bindings, hooks, secrets, overstated claims, a changed logo, a different MCP server or auth, missing or extra skills and references, a missing disclaimer, wrong legal URLs, an unapproved LICENSE and CR line endings. It then writes `openai/dist/qortara-logic-public-<version>.zip` (git-ignored) and prints its SHA-256. Fixed timestamps, modes and member order make the ZIP reproducible: two builds on the same Node release give the same digest. Use `--out <path>` to write elsewhere.

`openai/.gitattributes` keeps every shipped text file LF on every OS. Without it, a Windows checkout would change the bytes and the digest.

## Submission is an owner action

The builder makes no network calls and does not upload, submit or publish anything. Uploading the ZIP to the OpenAI portal, entering reviewer credentials and instructions there, and submitting for review are owner actions. A passing build does not approve submission.
