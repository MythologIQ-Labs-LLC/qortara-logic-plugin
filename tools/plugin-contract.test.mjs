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
  assert.match(bridge, /historical list of evaluator tools is not a cap/);
});

// The hosted backend grows independently of this repository, so any tool count
// written into shipped Markdown goes stale. Only live qortara_capabilities may
// report the current count.
const NUMBER_WORDS = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty';
const TOOL_COUNT = new RegExp('\\b(?:\\d+|' + NUMBER_WORDS + ')(?:[- ](?:' + NUMBER_WORDS + '))?[- ](?:[a-z-]+ ){0,3}(?:tools|evaluators)\\b', 'i');

async function shippedMarkdown(dir = '') {
  const out = [];
  for (const entry of await readdir(path.join(root, dir), { withFileTypes: true })) {
    const relative = dir ? dir + '/' + entry.name : entry.name;
    if (entry.isDirectory()) {
      if (['.git', 'node_modules', 'antigravity', 'tests', 'docs'].includes(entry.name) && !dir) continue;
      out.push(...await shippedMarkdown(relative));
    } else if (entry.name.endsWith('.md')) out.push(relative);
  }
  return out;
}

test('shipped documentation never hard-codes the hosted tool count', async () => {
  const files = await shippedMarkdown();
  assert.ok(files.includes('README.md') && files.includes('references/canonical-capability-surface.md'));
  for (const file of files) {
    const lines = (await read(file)).split(/\r?\n/);
    lines.forEach((line, index) => {
      const hit = line.match(TOOL_COUNT);
      assert.equal(hit, null, file + ':' + (index + 1) + ' states a tool count ("' + (hit && hit[0]) + '"); point readers to qortara_capabilities instead');
    });
  }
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
