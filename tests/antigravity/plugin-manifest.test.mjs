import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const agyRoot = path.join(root, 'antigravity');
const readAgy = rel => readFile(path.join(agyRoot, rel), 'utf8');

const ALLOWED_PLUGIN_FIELDS = new Set([
  'name',
  'displayName',
  'version',
  'description',
  'logo',
  'suggestedPrompts',
  'author',
  'homepage',
  'repository',
  'disabled'
]);

const EXPECTED_SKILLS = [
  'qortara-orient',
  'qortara-govern',
  'qortara-deliver',
  'qortara-assure',
  'qortara-improve'
];

const EXPECTED_AGENTS = [
  'qortara-architect.md',
  'qortara-governor.md',
  'qortara-implementer.md',
  'qortara-reviewer.md',
  'qortara-verifier.md',
  'qortara-reconciler.md'
];

test('antigravity/plugin.json uses strict Antigravity manifest schema', async () => {
  const raw = await readAgy('plugin.json');
  const manifest = JSON.parse(raw);

  for (const key of Object.keys(manifest)) {
    assert.ok(ALLOWED_PLUGIN_FIELDS.has(key), `Unexpected top-level field in plugin.json: ${key}`);
  }

  assert.equal(manifest.name, 'qortara-logic');
  assert.equal(manifest.displayName, 'Qortara Logic');
  assert.match(manifest.version, /^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/);
  assert.ok(typeof manifest.description === 'string' && manifest.description.length > 20);
  assert.equal(manifest.logo, 'assets/qortara-logic.png');
  await stat(path.join(agyRoot, manifest.logo));

  assert.ok(Array.isArray(manifest.suggestedPrompts));
  assert.equal(manifest.suggestedPrompts.length, 3);
  for (const prompt of manifest.suggestedPrompts) {
    assert.ok(typeof prompt === 'string' && prompt.trim().length > 10);
  }
});

test('antigravity/mcp_config.json configures hosted Streamable HTTP endpoint without secrets', async () => {
  const mcp = JSON.parse(await readAgy('mcp_config.json'));
  assert.deepEqual(Object.keys(mcp.mcpServers), ['qortara-logic']);
  const server = mcp.mcpServers['qortara-logic'];
  assert.equal(server.url, 'https://api.qortara.com/mcp');
  assert.equal(server.headers, undefined);
  assert.equal(server.command, undefined);
});

test('antigravity/hooks.json sits at plugin root and ships disabled pending SECURITY.md reconciliation', async () => {
  const hooks = JSON.parse(await readAgy('hooks.json'));
  assert.ok(hooks['qortara-advisory'], 'Missing qortara-advisory hook spec');
  const spec = hooks['qortara-advisory'];
  assert.equal(spec.enabled, false);
  assert.ok(Array.isArray(spec.SessionStart) && spec.SessionStart.length === 1);
  assert.ok(Array.isArray(spec.Stop) && spec.Stop.length === 1);
  for (const handler of [...spec.SessionStart, ...spec.Stop]) {
    assert.equal(handler.type, 'command');
    assert.ok(handler.command.includes('./scripts/qortara-advisory-hook.mjs'));
    assert.ok(handler.timeout > 0 && handler.timeout <= 10);
  }
});

test('antigravity/rules/AGENTS.md has no frontmatter, stays under 24KB, and enforces boundaries', async () => {
  const rules = await readAgy('rules/AGENTS.md');
  assert.ok(!rules.startsWith('---'), 'Plugin rules/AGENTS.md must not contain YAML frontmatter');
  assert.ok(Buffer.byteLength(rules, 'utf8') < 24000, 'rules/AGENTS.md exceeds 24,000 byte limit');
  assert.match(rules, /qortara_capabilities/);
  assert.match(rules, /speed-first/i);
  assert.match(rules, /cost-first/i);
  assert.match(rules, /balanced/i);
  assert.match(rules, /independent review/i);
});

test('antigravity/skills exposes exactly the 5 canonical skills with provenance and bridge links', async () => {
  const found = (await readdir(path.join(agyRoot, 'skills'), { withFileTypes: true }))
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .sort();
  assert.deepEqual(found, [...EXPECTED_SKILLS].sort());

  for (const skill of EXPECTED_SKILLS) {
    const content = (await readAgy(`skills/${skill}/SKILL.md`)).replace(/\r\n/g, '\n');
    assert.ok(content.startsWith(`---\nname: ${skill}\n`), `Missing frontmatter name for ${skill}`);
    assert.match(content, /qortara_capabilities/);
    assert.match(content, /\.\.\/\.\.\/references\/host-repository-bridge\.md/);
    assert.match(content, /Antigravity/i);
  }

  await stat(path.join(agyRoot, 'references/host-repository-bridge.md'));
  await stat(path.join(agyRoot, 'references/antigravity-orchestration.md'));
  await stat(path.join(agyRoot, 'references/antigravity-resource-policy.md'));
});

test('antigravity/agents defines all 6 governance and orchestration roles', async () => {
  const found = (await readdir(path.join(agyRoot, 'agents'), { withFileTypes: true }))
    .filter(entry => entry.isFile() && entry.name.endsWith('.md'))
    .map(entry => entry.name)
    .sort();
  assert.deepEqual(found, [...EXPECTED_AGENTS].sort());

  for (const file of EXPECTED_AGENTS) {
    const content = (await readAgy(`agents/${file}`)).replace(/\r\n/g, '\n');
    assert.ok(content.startsWith('---\n'), `${file} missing YAML frontmatter`);
    assert.match(content, /\nname:\s*qortara-/);
    assert.match(content, /\ndescription:\s*/);
    assert.match(content, /\nmodel:\s*(pro|flash|inherit)\b/);
    assert.match(content, /\nmainAgent:\s*(true|false)\b/);
    assert.match(content, /\nsubagent:\s*true\b/);
  }
});

// The hosted backend grows independently of this repository, so any tool count
// written into shipped Antigravity Markdown goes stale. Only live
// qortara_capabilities may report the current count.
const NUMBER_WORDS = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty';
const TOOL_COUNT = new RegExp('\\b(?:\\d+|' + NUMBER_WORDS + ')(?:[- ](?:' + NUMBER_WORDS + '))?[- ](?:[a-z-]+ ){0,3}(?:tools|evaluators)\\b', 'i');

async function agyMarkdown(dir = '') {
  const out = [];
  for (const entry of await readdir(path.join(agyRoot, dir), { withFileTypes: true })) {
    const relative = dir ? dir + '/' + entry.name : entry.name;
    if (entry.isDirectory()) out.push(...await agyMarkdown(relative));
    else if (entry.name.endsWith('.md')) out.push(relative);
  }
  return out;
}

test('shipped Antigravity documentation never hard-codes the hosted tool count', async () => {
  const files = await agyMarkdown();
  assert.ok(files.includes('references/canonical-capability-surface.md'));
  for (const file of files) {
    const lines = (await readAgy(file)).split(/\r?\n/);
    lines.forEach((line, index) => {
      const hit = line.match(TOOL_COUNT);
      assert.equal(hit, null, 'antigravity/' + file + ':' + (index + 1) + ' states a tool count ("' + (hit && hit[0]) + '"); point readers to qortara_capabilities instead');
    });
  }
});
