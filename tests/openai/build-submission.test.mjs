// Port of qortara-logic tests/test_marketplace_public_builders.py (OpenAI cases), the 0.2.1 baseline from
// tests/release/test_versioning_policy.py and the symlink/secret refusals from tests/test_public_distribution_sync.py.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  APPROVED_LOGO_SHA256, LANE_ROOT, LOGO, Refusal, build, check, collectMembers, zipBytes
} from '../../openai/scripts/build-submission.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const script = path.join(LANE_ROOT, 'scripts/build-submission.mjs');
const sha256 = b => createHash('sha256').update(b).digest('hex');

function scratch(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'qortara-openai-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function laneCopy(t) {
  const dir = path.join(scratch(t), 'openai');
  cpSync(LANE_ROOT, dir, { recursive: true, filter: src => !src.includes(`${path.sep}dist`) });
  return dir;
}
const refuses = (fn, pattern) => assert.throws(fn, err => err instanceof Refusal && pattern.test(err.message));
const edit = (file, fn) => writeFileSync(file, fn(readFileSync(file, 'utf8')));
const editManifest = (dir, fn) => edit(path.join(dir, 'plugin.json'), s => { const m = JSON.parse(s); fn(m); return JSON.stringify(m, null, 2) + '\n'; });

// Independent reader: parses the central directory and inflates every member.
function readZip(buf) {
  const end = buf.length - 22;
  assert.equal(buf.readUInt32LE(end), 0x06054b50);
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const entry = {
      madeBy: buf.readUInt8(p + 5), flags: buf.readUInt16LE(p + 8), method: buf.readUInt16LE(p + 10),
      time: buf.readUInt16LE(p + 12), date: buf.readUInt16LE(p + 14), size: buf.readUInt32LE(p + 24),
      external: buf.readUInt32LE(p + 38), name: buf.subarray(p + 46, p + 46 + nameLen).toString('utf8'), extraLen
    };
    const local = buf.readUInt32LE(p + 42);
    assert.equal(buf.readUInt32LE(local), 0x04034b50);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    entry.data = inflateRawSync(buf.subarray(start, start + buf.readUInt32LE(p + 20)));
    out.push(entry);
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

test('the OpenAI ZIP is reproducible, allowlisted and independent of the build OS', t => {
  const dir = scratch(t);
  const one = build(LANE_ROOT, path.join(dir, 'one.zip'));
  const two = build(LANE_ROOT, path.join(dir, 'two.zip'));
  assert.equal(one.sha256, two.sha256);
  assert.deepEqual(readFileSync(one.output), readFileSync(two.output));
  assert.equal(one.fileCount, 19);
  const entries = readZip(readFileSync(one.output));
  assert.deepEqual(entries.map(e => e.name), one.files);
  assert.deepEqual(one.files, [...one.files].sort());
  for (const e of entries) {
    assert.equal(e.madeBy, 3, e.name);                      // Python: info.create_system = 3
    assert.equal(e.external >>> 16, 0o100644, e.name);
    assert.equal(e.method, 8, e.name);
    assert.equal(e.flags, 0, e.name);
    assert.equal(e.extraLen, 0, e.name);
    assert.equal(e.time, 12 << 11, e.name);                 // 2026-11-10 12:00:00
    assert.equal(e.date, (46 << 9) | (11 << 5) | 10, e.name);
    assert.deepEqual(e.data, readFileSync(path.join(LANE_ROOT, e.name)), e.name);
  }
  const license = entries.find(e => e.name === 'LICENSE').data.toString('utf8');
  assert.ok(license.startsWith('Qortara Logic Plugin License, version 1.0'));
  assert.ok(!license.toUpperCase().includes('DRAFT'));
  assert.equal(sha256(entries.find(e => e.name === LOGO).data), APPROVED_LOGO_SHA256);
  for (const name of one.files) assert.match(name, /^(plugin\.json|mcp\.json|LICENSE|skills\/qortara-[a-z]+\/SKILL\.md|references\/[a-z-]+\.md|assets\/qortara-canonical-logo\.png)$/);
});

test('0.2.1 is the resubmission candidate; scripts, README and dot files never ship', () => {
  const files = collectMembers();
  const manifest = check(files);
  assert.equal(manifest.version, '0.2.1');
  assert.equal(manifest.name, 'qortara-logic');
  assert.ok(!files.some(([n]) => /^(README|scripts\/|dist\/|\.)/.test(n)));
});

for (const phrase of ['Independently validate verdicts', 'the full governed SDLC', 'an evidence store', 'Plan, check and verify work', 'native skills']) {
  test(`refuses overstated claim: ${phrase}`, t => {
    const dir = laneCopy(t);
    edit(path.join(dir, 'skills/qortara-assure/SKILL.md'), s => s + phrase + '\n');
    refuses(() => check(collectMembers(dir)), /overstated or internal claims/);
  });
}

test('refuses a missing public edition', t => {
  const dir = laneCopy(t);
  unlinkSync(path.join(dir, 'references/host-repository-bridge.md'));
  refuses(() => collectMembers(dir), /no public edition/);
});

test('requires the verbatim disclaimer and the Logic legal URLs', t => {
  const dir = laneCopy(t);
  const file = path.join(dir, 'plugin.json');
  const original = readFileSync(file, 'utf8');
  writeFileSync(file, original.replace('authorization to act.', 'permission.'));
  refuses(() => check(collectMembers(dir)), /disclaimer/);
  writeFileSync(file, original.replace('legal/logic-privacy', 'legal/privacy/'));
  refuses(() => check(collectMembers(dir)), /privacyPolicyURL/);
  writeFileSync(file, original.replace('legal/logic-terms', 'legal/terms'));
  refuses(() => check(collectMembers(dir)), /termsOfServiceURL/);
});

test('refuses files outside the allowlist, extra references and extra assets', t => {
  refuses(() => check([...collectMembers(), ['NOTES.md', Buffer.from('internal')]].sort()), /allowlist/);
  refuses(() => check([...collectMembers(), ['docs/x.md', Buffer.from('x')]].sort()), /allowlist/);
  refuses(() => check([...collectMembers(), ['references/internal.md', Buffer.from('x')]].sort()), /unexpected reference/);
  refuses(() => check([...collectMembers(), ['assets/other.png', Buffer.from('x')]].sort()), /unexpected asset/);
  refuses(() => check([...collectMembers(), ['Mcp.json', Buffer.from('x')]].sort()), /allowlist|case/);
  const dir = laneCopy(t);
  writeFileSync(path.join(dir, 'skills/qortara-orient/notes.md'), 'x\n');
  assert.ok(collectMembers(dir).some(([n]) => n === 'skills/qortara-orient/notes.md'));
});

test('refuses the private App binding, a Codex manifest and lifecycle hooks', t => {
  const base = collectMembers();
  refuses(() => check([...base, ['.app.json', Buffer.from('{}')]].sort()), /allowlist|app binding/);
  refuses(() => check([...base, ['skills/hooks/hooks.json', Buffer.from('{}')]].sort()), /hooks/);
  const dir = laneCopy(t);
  edit(path.join(dir, 'references/branding.md'), s => s + 'Bound to asdk_app_0123.\n');
  refuses(() => check(collectMembers(dir)), /private App binding/);
  const dir2 = laneCopy(t);
  edit(path.join(dir2, 'references/branding.md'), s => s + 'See the .app.json file.\n');
  refuses(() => check(collectMembers(dir2)), /private App binding/);
  const dir3 = laneCopy(t);
  editManifest(dir3, m => { m.apps = {}; });
  refuses(() => check(collectMembers(dir3)), /apps or hooks/);
  const dir4 = laneCopy(t);
  editManifest(dir4, m => { m.hooks = './hooks.json'; });
  refuses(() => check(collectMembers(dir4)), /apps or hooks/);
});

for (const [label, text] of [
  ['PEM private key', '-----BEGIN ' + 'PRIVATE KEY-----'],
  ['GitHub token', 'ghp_' + 'A'.repeat(36)],
  ['API key', 'sk-' + 'b'.repeat(32)],
  ['client secret', 'client' + '_secret: x'],
  ['reviewer credentials', 'test' + '_credentials']
]) {
  test(`refuses credential-like text: ${label}`, t => {
    const dir = laneCopy(t);
    edit(path.join(dir, 'references/unified-system.md'), s => s + text + '\n');
    refuses(() => check(collectMembers(dir)), /credential-like/);
  });
}

test('refuses a logo that is not the owner-approved mark', t => {
  const dir = laneCopy(t);
  const logo = readFileSync(path.join(dir, LOGO));
  logo[logo.length - 1] ^= 1;
  writeFileSync(path.join(dir, LOGO), logo);
  refuses(() => check(collectMembers(dir)), /owner-approved Qortara Logic mark/);
  const dir2 = laneCopy(t);
  editManifest(dir2, m => { m.extensions['com.openai'].interface.logo = './assets/missing.png'; });
  refuses(() => check(collectMembers(dir2)), /logo path/);
});

test('requires exactly the production MCP URL, Agent Plugins schema and OAuth DCR auth', t => {
  const cases = [
    [m => { m.$schema = 'https://example.invalid/schema.json'; }, /Agent Plugins mcp schema/],
    [m => { m.mcpServers['qortara-logic'].url = 'https://staging.qortara.com/mcp'; }, /production streamable-http/],
    [m => { m.mcpServers['qortara-logic'].headers = { Authorization: 'Bearer x' }; }, /production streamable-http/],
    [m => { m.mcpServers['qortara-logic'].extensions['com.openai'].auth.client.mode = 'static'; }, /OAuth DCR/],
    [m => { m.mcpServers.other = { type: 'streamable-http', url: 'https://example.invalid' }; }, /exactly one remote MCP server/]
  ];
  for (const [mutate, pattern] of cases) {
    const dir = laneCopy(t);
    edit(path.join(dir, 'mcp.json'), s => { const m = JSON.parse(s); mutate(m); return JSON.stringify(m, null, 2) + '\n'; });
    refuses(() => check(collectMembers(dir)), pattern);
  }
});

test('requires exactly the five skills with valid front matter', t => {
  const dir = laneCopy(t);
  edit(path.join(dir, 'skills/qortara-orient/SKILL.md'), s => s.replace(/^name: .*$/m, 'name: qortara-other'));
  refuses(() => check(collectMembers(dir)), /skills must be exactly/);
  const dir2 = laneCopy(t);
  edit(path.join(dir2, 'skills/qortara-govern/SKILL.md'), s => s.replace(/^description: .*\n/m, ''));
  refuses(() => check(collectMembers(dir2)), /front matter or body/);
  const dir3 = laneCopy(t);
  unlinkSync(path.join(dir3, 'skills/qortara-improve/SKILL.md'));
  refuses(() => collectMembers(dir3), /no public edition/);
});

test('refuses DRAFT or foreign LICENSE text', t => {
  const dir = laneCopy(t);
  edit(path.join(dir, 'LICENSE'), s => s + 'DRAFT\n');
  refuses(() => check(collectMembers(dir)), /DRAFT/);
  const dir2 = laneCopy(t);
  writeFileSync(path.join(dir2, 'LICENSE'), 'MIT License\n');
  refuses(() => check(collectMembers(dir2)), /not the Qortara Logic Plugin License/);
});

test('refuses reviewer secrets in the package and incomplete review test cases', t => {
  const dir = laneCopy(t);
  editManifest(dir, m => { m.extensions['com.openai'].review.reviewer_instructions = 'x'; });
  refuses(() => check(collectMembers(dir)), /belong in the portal/);
  const dir2 = laneCopy(t);
  editManifest(dir2, m => { m.extensions['com.openai'].review.test_cases.negative.pop(); });
  refuses(() => check(collectMembers(dir2)), /five positive and three negative/);
  const dir3 = laneCopy(t);
  editManifest(dir3, m => { m.extensions['com.openai'].review.test_cases.positive[0].tools_triggered = ' '; });
  refuses(() => check(collectMembers(dir3)), /positive test cases need/);
});

test('enforces listing field limits', t => {
  const cases = [
    [ui => { ui.shortDescription = 'x'.repeat(31); }, /shortDescription/],
    [ui => { ui.displayName = 'Qortara\nLogic'; }, /displayName/],
    [ui => { ui.defaultPrompt = ['a', 'A ']; }, /defaultPrompt/],
    [ui => { ui.defaultPrompt = ['email me@example.com']; }, /defaultPrompt/],
    [ui => { ui.capabilities = Array(21).fill('x'); }, /capabilities/],
    [ui => { ui.supportURL = 'http://qortara.com/support/'; }, /supportURL/]
  ];
  for (const [mutate, pattern] of cases) {
    const dir = laneCopy(t);
    editManifest(dir, m => mutate(m.extensions['com.openai'].interface));
    refuses(() => check(collectMembers(dir)), pattern);
  }
  const dir = laneCopy(t);
  editManifest(dir, m => { m.version = '0.2.1-rc.1'; });
  refuses(() => check(collectMembers(dir)), /name or version/);
});

test('references must describe the Logic diamond, not the parent reticle', t => {
  const dir = laneCopy(t);
  edit(path.join(dir, 'references/unified-system.md'), s => s.replaceAll('blue diamond of four nodes', 'reticle'));
  refuses(() => check(collectMembers(dir)), /misidentifies/);
});

test('refuses CR line endings so a Windows autocrlf checkout cannot change the digest silently', t => {
  const dir = laneCopy(t);
  edit(path.join(dir, 'skills/qortara-deliver/SKILL.md'), s => s.replace(/\n/g, '\r\n'));
  refuses(() => check(collectMembers(dir)), /CR line endings/);
});

test('refuses symlinked members', t => {
  const dir = laneCopy(t);
  const target = path.join(dir, 'references/branding.md');
  const saved = readFileSync(target);
  unlinkSync(target);
  try { symlinkSync(path.join(dir, 'references/policy-copy.md'), target); } catch (e) {
    if (e.code === 'EPERM') return t.skip('host lacks symlink privilege');
    throw e;
  }
  writeFileSync(path.join(dir, 'references/policy-copy.md'), saved);
  refuses(() => collectMembers(dir), /symlink/);
});

test('the CLI writes one local ZIP, reports no publication and refuses broken input with exit 2', t => {
  const dir = scratch(t);
  const ok = spawnSync(process.execPath, [script, '--out', path.join(dir, 'cli.zip')], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  const report = JSON.parse(ok.stdout);
  assert.equal(report.version, '0.2.1');
  assert.equal(report.appBinding, null);
  assert.equal(report.hooks, null);
  assert.equal(report.hostUiAccepted, false);
  assert.equal(report.uploaded, false);
  assert.equal(report.sha256, sha256(readFileSync(path.join(dir, 'cli.zip'))));
  const lane = laneCopy(t);
  unlinkSync(path.join(lane, 'mcp.json'));
  const bad = spawnSync(process.execPath, [script, '--root', lane, '--out', path.join(dir, 'bad.zip')], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /public build refused: mcp\.json is missing/);
});

test('the builder has no network, upload or child-process capability', () => {
  const source = readFileSync(script, 'utf8');
  for (const banned of ['node:http', 'node:https', 'node:net', 'node:tls', 'node:dgram', 'node:child_process', 'fetch(', 'XMLHttpRequest', 'WebSocket'])
    assert.ok(!source.includes(banned), banned);
});

test('zipBytes refuses non-ASCII member names', () => {
  refuses(() => zipBytes([['skills/café.md', Buffer.from('x')]]), /ASCII/);
});

test('lane text stays LF in git so Windows checkouts keep the shipped bytes', () => {
  const attrs = readFileSync(path.join(root, 'openai/.gitattributes'), 'utf8');
  assert.match(attrs, /^\* text eol=lf$/m);
  assert.match(attrs, /^\*\.png binary$/m);
});
