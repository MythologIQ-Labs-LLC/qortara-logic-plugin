// Build the public OpenAI (ChatGPT + Codex) plugin submission ZIP (remote MCP, no app binding) from openai/.
// Port of qortara-logic plugin/chatgpt/build_public.py at 2679ff8c (0.2.1 resubmission candidate). It refuses to
// build if any documented OpenAI public-submission rule is broken
// (https://developers.openai.com/plugins/deploy/submission and /submission-errors, checked 2026-11-10).
// Writes one local ZIP. Does not upload, submit or publish anything, and makes no network calls.
import { createHash } from 'node:crypto';
import { crc32, deflateRawSync } from 'node:zlib';
import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const LANE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const STAMP = [2026, 11, 10, 12, 0, 0];
export const APPROVED_LOGO_SHA256 = '01f33fd3b36ee34ed93bcca53cb2f441ad27943992bf1048bcc74ea2c8c86da4';
export const LOGO = 'assets/qortara-canonical-logo.png';
export const MCP_URL = 'https://api.qortara.com/mcp';
export const MCP_SCHEMA = 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json';
export const MCP_AUTH = { type: 'oauth', client: { mode: 'dcr' }, baseScopes: ['qortara.mcp.read'] };
export const SKILLS = new Set(['qortara-orient', 'qortara-govern', 'qortara-deliver', 'qortara-assure', 'qortara-improve']);
// The reviewed reference inventory. The Python builder took it from the private app-bound package; every entry
// must have a public edition here, and nothing else may ship.
export const REFERENCES = new Set([
  'branding.md', 'canonical-capability-surface.md', 'evaluator-applicability.md', 'evaluator-audit-verdict.md',
  'evaluator-compliance.md', 'evaluator-evidence-integrity.md', 'evaluator-policy.md', 'evaluator-remediation.md',
  'host-repository-bridge.md', 'unified-system.md'
]);
const APP_BINDING = /asdk_app_|.app.json/;
export const LEGAL_URLS = { privacyPolicyURL: 'https://qortara.com/legal/logic-privacy', termsOfServiceURL: 'https://qortara.com/legal/logic-terms' };
export const ROOT_FILES = new Set(['plugin.json', 'mcp.json', 'LICENSE']); // everything else must sit under skills/, references/ or assets/
const SUBDIRS = new Set(['skills', 'references', 'assets']);
export const DISCLAIMER = 'Qortara Logic evaluates the policies, artifacts and evidence you supply. Its results and framework mappings are ' +
  'informational and do not constitute legal advice, an independent audit, regulatory certification, or authorization to act.';
export const LICENSE_HEAD = 'Qortara Logic Plugin License, version 1.0';
// Claims the 2026-11-10 legal reviews (C1-C6, C9) found overstated. Matched case-insensitively as whole words against
// every public text file. The verbatim disclaimer is removed before matching, because it says "an independent audit".
export const FORBIDDEN = ['independently', 'independent review', 'plan, check and verify', 'govern ai-assisted delivery', 'executes governed operations',
  'evidence store', 'governed sdlc', 'full sdlc', 'never silently reduce', 'native', 'map work to compliance controls',
  'verify evidence chains', 'within authorized host operations', 'coordinate governed correction', 'shadow spectrum'];
const SECRET = /(gh[pousr]_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}|BEGIN [A-Z ]*PRIVATE KEY|client_secret|test_credentials|reviewer_instructions)/;

export class Refusal extends Error {}
const fail = msg => { throw new Refusal('public build refused: ' + msg); };
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const chars = s => [...s].length; // Python len(): code points, not UTF-16 units
const strictUtf8 = new TextDecoder('utf-8', { fatal: true });
const lossyUtf8 = new TextDecoder('utf-8');
// Python bytes.decode("utf-8", "ignore"): drop invalid sequences instead of replacing them.
const decodeIgnore = bytes => lossyUtf8.decode(bytes).replaceAll('�', '');
const decodeText = (name, bytes) => {
  try { return strictUtf8.decode(bytes); } catch { return fail(`${name} is not UTF-8 text`); }
};
const wordRe = phrase => new RegExp('(?<![\\p{L}\\p{N}_])' + phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}_])', 'u');

function pngSize(data) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (data.length < 24 || !data.subarray(0, 8).equals(sig)) fail('logo is not a PNG');
  return [data.readUInt32BE(16), data.readUInt32BE(20)];
}

function regularFile(file, rel) {
  let info;
  try { info = lstatSync(file); } catch { return null; }
  if (info.isSymbolicLink()) fail(`symlink ${rel}`);
  return info.isFile() ? info : null;
}

function walk(dir, rel, out) {
  let info;
  try { info = lstatSync(dir); } catch { return; }
  if (info.isSymbolicLink()) fail(`symlink ${rel}`);
  if (!info.isDirectory()) return;
  for (const name of readdirSync(dir).sort()) {
    const childRel = rel + '/' + name;
    const child = path.join(dir, name);
    const st = lstatSync(child);
    if (st.isSymbolicLink()) fail(`symlink ${childRel}`);
    if (st.isDirectory()) walk(child, childRel, out);
    else if (st.isFile()) out.push([childRel, readFileSync(child)]);
  }
}

// Collect [name, bytes] members from the lane root: the three root files plus everything under skills/,
// references/ and assets/. README, scripts and dot files in openai/ are lane tooling and never ship.
export function collectMembers(root = LANE_ROOT) {
  const out = [];
  for (const name of [...ROOT_FILES].sort()) {
    if (!regularFile(path.join(root, name), name)) fail(`${name} is missing`);
    out.push([name, readFileSync(path.join(root, name))]);
  }
  for (const sub of [...SUBDIRS].sort()) walk(path.join(root, sub), sub, out);
  const names = new Set(out.map(([n]) => n));
  const required = [...[...SKILLS].map(s => `skills/${s}/SKILL.md`), ...[...REFERENCES].map(r => `references/${r}`), LOGO];
  for (const rel of required) if (!names.has(rel)) fail(`${rel} has no public edition under openai/${rel}`);
  return out.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
}

export function check(files) {
  const names = new Set(files.map(([n]) => n));
  const data = new Map(files);
  if ([...names].some(n => !n.includes('/') && !ROOT_FILES.has(n)) || [...names].some(n => n.includes('/') && !SUBDIRS.has(n.split('/')[0])))
    fail('unexpected file outside the plugin.json, mcp.json, LICENSE, skills/, references/ and assets/ allowlist');
  const lower = new Set([...names].map(n => n.toLowerCase()));
  if (lower.size !== names.size) fail('member names differ only by case');
  for (const n of names) {
    if (n.startsWith('references/') && !REFERENCES.has(n.slice('references/'.length))) fail(`unexpected reference ${n}`);
    if (n.startsWith('assets/') && n !== LOGO) fail(`unexpected asset ${n}`);
  }
  if (names.has('.app.json') || [...names].some(n => n.startsWith('.codex-plugin/'))) fail('app binding or Codex manifest present');
  if ([...names].some(n => /(^|\/)hooks?(\.json|\/)/.test(n))) fail('lifecycle hooks present');
  for (const r of ROOT_FILES) if (!data.has(r)) fail(`${r} is missing`);
  for (const [n, b] of files) if (!n.endsWith('.png') && b.includes(0x0d)) fail(`${n} has CR line endings; the shipped bytes must be LF (see openai/.gitattributes)`);
  let manifest;
  try { manifest = JSON.parse(decodeText('plugin.json', data.get('plugin.json'))); } catch (e) { if (e instanceof Refusal) throw e; fail('plugin.json is not JSON'); }
  if (JSON.stringify(manifest).includes('apps') || Object.hasOwn(manifest, 'hooks')) fail('manifest references apps or hooks');
  if (typeof manifest.name !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(manifest.name) ||
      typeof manifest.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(manifest.version)) fail('name or version');
  const openai = manifest.extensions?.['com.openai'] ?? {};
  const ui = openai.interface ?? {};
  const limits = { displayName: 30, shortDescription: 30, longDescription: 4000, developerName: 80 };
  for (const [key, limit] of Object.entries(limits)) {
    const v = ui[key];
    if (typeof v !== 'string' || !v || chars(v) > limit || (key !== 'longDescription' && v.includes('\n'))) fail(`${key} missing or longer than ${limit}`);
  }
  const caps = ui.capabilities;
  if (!Array.isArray(caps) || caps.length > 20 || caps.some(c => typeof c !== 'string' || chars(c) > 120 || c.includes('\n'))) fail('capabilities');
  const prompts = ui.defaultPrompt;
  if (!Array.isArray(prompts) || prompts.length > 3 || prompts.some(p => typeof p !== 'string' || chars(p) > 128 || p.includes('@')) ||
      new Set(prompts.map(p => p.toLowerCase().trim())).size !== prompts.length) fail('defaultPrompt');
  for (const key of ['websiteURL', 'supportURL', 'privacyPolicyURL', 'termsOfServiceURL']) {
    const v = ui[key] ?? '';
    if (typeof v !== 'string' || !v.startsWith('https://') || v.includes('@') || chars(v) > 1024) fail(`${key} must be an HTTPS URL`);
  }
  for (const [key, url] of Object.entries(LEGAL_URLS)) if (ui[key] !== url) fail(`${key} must be ${url}`);
  if (!ui.longDescription.includes(DISCLAIMER) || !ui.longDescription.includes('Limitations:'))
    fail('longDescription must state its limitations and carry the public disclaimer verbatim');
  const license = decodeText('LICENSE', data.get('LICENSE'));
  if (!license.startsWith(LICENSE_HEAD)) fail('LICENSE is not the Qortara Logic Plugin License');
  if (license.toUpperCase().includes('DRAFT')) fail('LICENSE is still marked DRAFT; only the owner-approved license may ship');
  const forbidden = FORBIDDEN.map(p => [p, wordRe(p)]);
  for (const [n, b] of files) {
    if (n.endsWith('.png')) continue;
    const text = decodeText(n, b).replaceAll(DISCLAIMER, '').toLowerCase();
    const hits = forbidden.filter(([, re]) => re.test(text)).map(([p]) => p);
    if (hits.length) fail(`${n} contains overstated or internal claims: ${JSON.stringify(hits)}`);
  }
  for (const key of ['logo', 'composerIcon']) {
    if (typeof ui[key] !== 'string' || !ui[key].startsWith('./') || !names.has(ui[key].slice(2))) fail(`${key} path`);
  }
  const logo = data.get(LOGO);
  if (!logo || sha256(logo) !== APPROVED_LOGO_SHA256) fail('logo is not the owner-approved Qortara Logic mark');
  const [w, h] = pngSize(logo);
  if (w !== h || w < 48 || w > 4096 || logo.length > 5 * 1024 * 1024) fail('logo must be square, 48-4096 px, at most 5 MiB');
  const review = openai.review ?? {};
  if (['test_credentials', 'reviewer_instructions'].some(k => Object.hasOwn(review, k)))
    fail('reviewer credentials and instructions belong in the portal, never in the package');
  const cases = review.test_cases ?? {};
  const pos = cases.positive ?? [], neg = cases.negative ?? [];
  if (!Array.isArray(pos) || !Array.isArray(neg) || pos.length !== 5 || neg.length !== 3)
    fail('OpenAI MCP review needs exactly five positive and three negative test cases');
  const filled = (c, keys) => keys.every(k => typeof c?.[k] === 'string' && c[k].trim());
  for (const c of pos) if (!filled(c, ['description', 'prompt', 'tools_triggered', 'expected_behavior']))
    fail('positive test cases need description, prompt, tools_triggered and expected_behavior');
  for (const c of neg) if (!filled(c, ['description', 'prompt'])) fail('negative test cases need description and prompt');
  let mcp;
  try { mcp = JSON.parse(decodeText('mcp.json', data.get('mcp.json'))); } catch (e) { if (e instanceof Refusal) throw e; fail('mcp.json is not JSON'); }
  const servers = Object.values(mcp?.mcpServers ?? {});
  if (servers.length !== 1) fail('exactly one remote MCP server is allowed');
  // OpenAI's portal links the server only when mcp.json carries the Agent Plugins schema; without it the upload is
  // treated as skills-only. Auth is OAuth with Dynamic Client Registration against auth.qortara.com (no secrets).
  if (mcp.$schema !== MCP_SCHEMA) fail('mcp.json must declare the Agent Plugins mcp schema');
  if (!isDeepStrictEqual(servers[0], { type: 'streamable-http', url: MCP_URL, extensions: { 'com.openai': { auth: MCP_AUTH } } }))
    fail('MCP server must be exactly the production streamable-http URL with OAuth DCR auth, and no headers or secrets');
  const found = new Set();
  for (const [n, b] of files) {
    if (n.startsWith('skills/') && n.endsWith('/SKILL.md')) {
      const head = /^---\n([\s\S]*?)\n---\n([\s\S]+)/.exec(decodeText(n, b));
      if (!head || !/^name: \S/m.test(head[1]) || !/^description: \S/m.test(head[1]) || !head[2].trim()) fail(`${n} front matter or body`);
      const name = /^name: (\S+)/m.exec(head[1])[1];
      if (chars(`${manifest.name}:${name}`) > 64) fail(`${n} combined name too long`);
      found.add(name);
    }
    const loose = decodeIgnore(b);
    if (APP_BINDING.test(loose)) fail(`${n} mentions the private App binding`);
    if (SECRET.test(loose)) fail(`${n} contains credential-like text`);
  }
  // The family GitHub App uses the Qortara parent reticle; marketplace packages must describe the distinct Logic diamond.
  for (const ref of ['references/canonical-capability-surface.md', 'references/unified-system.md']) {
    const description = decodeText(ref, data.get(ref) ?? Buffer.alloc(0));
    if (!description.includes('Qortara Logic product mark') || !description.includes('blue diamond of four nodes') || description.includes('not Logic-specific'))
      fail(`${ref} misidentifies the owner-approved Qortara Logic icon`);
  }
  if (found.size !== SKILLS.size || [...SKILLS].some(s => !found.has(s)))
    fail(`skills must be exactly ${JSON.stringify([...SKILLS].sort())}, found ${JSON.stringify([...found].sort())}`);
  return manifest;
}

// Deterministic ZIP in the layout Python's zipfile writes: no data descriptors or extra fields, version 2.0,
// "made by Unix" (3), mode 0100644, a fixed DOS timestamp and raw deflate at level 9.
export function zipBytes(files) {
  const [y, mo, d, hh, mm, ss] = STAMP;
  const dosTime = (hh << 11) | (mm << 5) | (ss >> 1);
  const dosDate = ((y - 1980) << 9) | (mo << 5) | d;
  const locals = [], central = [];
  let offset = 0;
  for (const [name, data] of files) {
    const nameBytes = Buffer.from(name, 'utf8');
    if (!/^[\x20-\x7e]+$/.test(name)) fail(`${name} must be an ASCII member name`);
    const body = deflateRawSync(data, { level: 9 });
    const crc = crc32(data) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10); local.writeUInt16LE(dosDate, 12); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBytes.length, 26); local.writeUInt16LE(0, 28);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0); cd.writeUInt8(20, 4); cd.writeUInt8(3, 5); cd.writeUInt16LE(20, 6); cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(8, 10); cd.writeUInt16LE(dosTime, 12); cd.writeUInt16LE(dosDate, 14); cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(body.length, 20); cd.writeUInt32LE(data.length, 24); cd.writeUInt16LE(nameBytes.length, 28);
    cd.writeUInt16LE(0, 30); cd.writeUInt16LE(0, 32); cd.writeUInt16LE(0, 34); cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE((0o100644 << 16) >>> 0, 38); cd.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, body);
    central.push(cd, nameBytes);
    offset += local.length + nameBytes.length + body.length;
  }
  const cdBytes = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cdBytes.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cdBytes, end]);
}

export function build(root = LANE_ROOT, out) {
  const files = collectMembers(root);
  const manifest = check(files);
  const target = out ?? path.join(root, 'dist', `qortara-logic-public-${manifest.version}.zip`);
  const bytes = zipBytes(files);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, bytes);
  return { output: target, sha256: sha256(bytes), fileCount: files.length, files: files.map(([n]) => n), version: manifest.version };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    let root = LANE_ROOT, out;
    for (let i = 0; i < args.length; i += 2) {
      if (args[i] === '--root' && args[i + 1]) root = path.resolve(args[i + 1]);
      else if (args[i] === '--out' && args[i + 1]) out = path.resolve(args[i + 1]);
      else throw new Refusal('usage: build-submission.mjs [--root <openai dir>] [--out <zip path>]');
    }
    const r = build(root, out);
    console.log(JSON.stringify({ output: r.output, sha256: r.sha256, version: r.version, fileCount: r.fileCount, files: r.files,
      mcpUrl: MCP_URL, appBinding: null, hooks: null, hostUiAccepted: false, uploaded: false }, null, 2));
  } catch (e) {
    console.error(e instanceof Refusal ? e.message : 'build-submission: ' + e.message);
    process.exitCode = 2;
  }
}
