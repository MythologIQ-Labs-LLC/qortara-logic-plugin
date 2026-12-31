import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = relative => readFile(path.join(root, relative), 'utf8');
const expected = ['qortara-orient', 'qortara-govern', 'qortara-deliver', 'qortara-assure', 'qortara-improve'];

test('one public Claude plugin exposes exactly five Qortara orchestration skills', async () => {
  const found = (await readdir(path.join(root, 'skills'), { withFileTypes: true }))
    .filter(item => item.isDirectory()).map(item => item.name).sort();
  assert.deepEqual(found, [...expected].sort());
  for (const name of expected) {
    const body = (await read('skills/' + name + '/SKILL.md')).replace(/\r\n/g, '\n');
    assert.ok(body.startsWith('---\nname: ' + name + '\n'));
    assert.match(body, /qortara_capabilities/);
    assert.match(body, /\.\.\/\.\.\/references\/host-repository-bridge\.md/);
    assert.doesNotMatch(body, /12-tool hosted evaluations|offers 12 read-only evaluation tools/);
  }
  const plugin = JSON.parse(await read('.claude-plugin/plugin.json'));
  assert.equal(plugin.name, 'qortara-logic');
  const mcp = JSON.parse(await read('.mcp.json'));
  assert.deepEqual(Object.keys(mcp.mcpServers), ['qortara-logic']);
  assert.equal(mcp.mcpServers['qortara-logic'].url, 'https://api.qortara.com/mcp');
});

test('backend capabilities are routed through existing five skills, with host-only writes', async () => {
  assert.match(await read('skills/qortara-govern/SKILL.md'), /qortara_repository_prepare/);
  const deliver = await read('skills/qortara-deliver/SKILL.md');
  assert.match(deliver, /repository-refactor/);
  assert.match(deliver, /workflow_digest/);
  assert.match(await read('skills/qortara-assure/SKILL.md'), /CI Guard/);
  assert.match(await read('skills/qortara-improve/SKILL.md'), /Repository Delivery Assessor/);
  const bridge = await read('references/host-repository-bridge.md');
  assert.match(bridge, /never receives GitHub write authority/);
  assert.match(bridge, /12 evaluator tools is not a cap/);
});

test('public README gives exact installation, authentication, update and platform boundaries', async () => {
  const readme = await read('README.md');
  const marketplace = JSON.parse(await read('.claude-plugin/marketplace.json'));
  const marketplaceName = marketplace.name;
  const pluginName = JSON.parse(await read('.claude-plugin/plugin.json')).name;
  assert.match(readme, new RegExp('\\/plugin install ' + pluginName + ' --marketplace MythologIQ-Labs-LLC\\/' + marketplaceName));
  assert.ok(readme.includes('claude plugin update ' + pluginName + '@' + marketplaceName));
  assert.ok(readme.includes('https://api.qortara.com/mcp'));
  assert.ok(readme.includes('qortara_capabilities'));
  assert.ok(readme.includes('codex mcp login qortara-logic'));
  assert.ok(readme.includes('node tools/skill-kit.mjs verify'));
  for (const skill of expected) assert.ok(readme.includes(skill));
  assert.match(readme, /do not automatically|not automatic/i);
  assert.match(readme, /not.*GitHub.*write authority|host.*separate.*authorization|needs separate authorization/i);
  assert.match(readme, /Streamable HTTP/);
});

test('hosted init handles throttling and locked governance without inventing completion', async () => {
  const govern = await read('skills/qortara-govern/SKILL.md');
  const bridge = await read('references/host-repository-bridge.md');
  assert.match(govern, /file="all"/);
  assert.match(govern, /retryAfterSeconds/);
  assert.match(govern, /managed_append_section_sha256/);
  assert.match(govern, /BLOCKED_NATIVE_EXECUTION/);
  assert.match(bridge, /template lock/);
  assert.match(bridge, /Capacity is not policy/);
  assert.match(bridge, /contains no local Qortara CLI/);
  // A real external template lock may remain invalid after the host's required append.
  // Host instruction drift must not revert to blocking Qortara's canonical AGENTS setup.
  assert.match(govern, /OPEN_OWNER_ACTION/);
  assert.match(govern, /AGENTS\.md.*must still be present in the canonical file/);
  assert.match(govern, /unchanged prefix plus appended suffix/);
  assert.match(bridge, /OPEN_OWNER_ACTION/);
  assert.match(bridge, /Do not alter `template\.lock`/);
  assert.match(bridge, /NOT_ESTABLISHED/);
  assert.doesNotMatch(govern, /\*\*Do not append\*\* if the host discovers such a lock/);
  assert.doesNotMatch(bridge, /prevents append until that governing contract is amended/);
  // Canonical structural checks and the no-install byte verifier are not native check-all.
  assert.match(govern, /file="validate"/);
  assert.match(govern, /file="host-verifier"/);
  assert.match(govern, /Neither is full native/);
  const skills = (await readdir(path.join(root, 'skills'), {withFileTypes:true}))
    .filter(x => x.isDirectory()).map(x => x.name).sort();
  assert.deepEqual(skills, [...expected].sort());
});

// The hosted tool was renamed without a compatibility alias; native CLI commands are separate.
test('public skill kit uses the current repository preparation tool', async () => {
  const files = ['references/canonical-capability-surface.md','references/unified-system.md','skills/qortara-govern/SKILL.md','skills/qortara-orient/SKILL.md','references/host-repository-bridge.md'];
  for (const file of files) {
    const body = await read(file);
    assert.match(body, /\bqortara_repository_prepare\b/);
    assert.doesNotMatch(body, /\bqortara_repository_init\b/);
  }
  assert.match(await read('skills/qortara-orient/SKILL.md'), /qortara repository init/);
});

// These are instruction-contract checks, not measured native-host call counts.
test('every explicit discovery entrypoint uses the shared authorized session answer', async () => {
  const bridge = await read('references/host-repository-bridge.md');
  assert.match(bridge, /Before discovery or invocation, honor explicit local-only or no-hosted-calls instructions/);
  assert.match(bridge, /reuse the current session's verified capability answer/);
  assert.match(bridge, /actual invocable schemas/);
  for (const file of ['commands/governance-checkpoint.md', 'commands/parallel-delivery.md',
    'agents/delivery-planner.md', 'agents/delivery-implementer.md', 'agents/evidence-reviewer.md',
    'skills/qortara-orient/SKILL.md', 'skills/qortara-deliver/SKILL.md']) {
    const body = await read(file);
    assert.match(body, /host-repository-bridge\.md/, file);
    assert.match(body, /reuse (?:the |a |that )?(?:verified )?current[- ]session capability answer/i, file);
    assert.doesNotMatch(body, /Call qortara_capabilities and inspect|call authenticated qortara_capabilities\./, file);
  }
});

test('checkpoint and delegated workflows spend one shared bounded budget, not a fresh one per invocation', async () => {
  const checkpoint = await read('commands/governance-checkpoint.md');
  assert.match(checkpoint, /local-only or no-hosted-calls/);
  assert.match(checkpoint, /NOT_EVALUATED/);
  assert.match(checkpoint, /10 calls.*40.*whole task/);
  const parallel = await read('commands/parallel-delivery.md');
  assert.match(parallel, /reserve disjoint call allowances before dispatch/);
  assert.match(parallel, /lead, planner, implementers and reviewers/);
  assert.match(parallel, /unknown usage.*stop further hosted calls/i);
  for (const role of ['delivery-planner', 'delivery-implementer', 'evidence-reviewer']) {
    const agent = await read('agents/' + role + '.md');
    assert.match(agent, /assigned remaining allowance/, role);
    assert.match(agent, /NOT_EVALUATED/, role);
    assert.match(agent, /no-hosted-calls or local-only/, role);
  }
});

test('commands and roles name the shared budget by a path the host resolves, and nothing calls it enforced', async () => {
  // Claude Code expands CLAUDE_PLUGIN_ROOT in command and agent bodies; a relative path would resolve in the user's project.
  for (const file of ['commands/governance-checkpoint.md', 'commands/parallel-delivery.md',
    'agents/delivery-planner.md', 'agents/delivery-implementer.md', 'agents/evidence-reviewer.md']) {
    const body = await read(file);
    assert.ok(body.includes('`${CLAUDE_PLUGIN_ROOT}/references/host-repository-bridge.md`'), file);
    assert.ok(!body.includes('../references/'), file);
  }
  assert.match(await read('hooks/session-context.mjs'), /discover the hosted capabilities once per session/);
  assert.match(await read('references/host-repository-bridge.md'), /instruction-level coordination, not a hard account limit/);
  assert.match(await read('SECURITY.md'), /hosted call budget[^\n]*guidance to the assistant[^\n]*Nothing in this plugin counts or blocks calls/);
  assert.match(await read('references/claude-native.md'), /This is guidance, not an enforced limit/);
});
