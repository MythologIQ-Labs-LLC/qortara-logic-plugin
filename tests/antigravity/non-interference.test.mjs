import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, writeFile, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHA = /^[0-9a-f]{40}$/;
const git = async (cwd, ...args) => (await execFileAsync('git', ['--no-replace-objects', ...args], { cwd })).stdout;

function isAllowedPath(file) {
  return (
    file === '.github/workflows/antigravity-plugin.yml' ||
    file.startsWith('antigravity/') ||
    file.startsWith('tests/antigravity/')
  );
}

async function assertLane(cwd, baseline) {
  // Compare two committed trees, not an old initialization commit or a
  // mutable working tree. CI supplies the event's exact integration base.
  assert.match(baseline ?? '', SHA, 'An exact ANTIGRAVITY_BASE_SHA is required');
  assert.notEqual(baseline, '0'.repeat(40), 'Missing integration baseline');
  const head = (await git(cwd, 'rev-parse', 'HEAD')).trim();
  assert.notEqual(baseline, head, 'Baseline must precede candidate HEAD');
  await git(cwd, 'merge-base', '--is-ancestor', baseline, head);
  const committed = await git(cwd, 'diff', '--name-only', '--no-renames', '-z', baseline, head, '--');
  const staged = await git(cwd, 'diff', '--cached', '--name-only', '--no-renames', '-z', head, '--');
  const dirty = await git(cwd, 'diff', '--name-only', '--no-renames', '-z', '--');
  const untracked = await git(cwd, 'ls-files', '--others', '--exclude-standard', '-z');
  const changed = new Set([...committed.split('\0'), ...staged.split('\0'), ...dirty.split('\0'), ...untracked.split('\0')].filter(Boolean));
  for (const file of changed) {
    assert.ok(isAllowedPath(file), `Cross-host or protected file modified outside Antigravity lane: ${file}`);
  }
}

async function localBase(cwd) {
  // On a feature checkout, origin/main is the current integration baseline.
  // A post-merge/local-main audit needs the explicitly selected pre-merge SHA.
  return (await git(cwd, 'rev-parse', '--verify', 'refs/remotes/origin/main^{commit}')).trim();
}

test('all changes in Antigravity branch/PR stay strictly within Antigravity lane', async () => {
  await assertLane(root, process.env.ANTIGRAVITY_BASE_SHA ?? await localBase(root));
});

async function fixture(t) {
  const cwd = await mkdtemp(path.join(tmpdir(), 'qortara-antigravity-boundary-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  await git(cwd, 'init', '-b', 'main');
  await git(cwd, 'config', 'user.name', 'Fixture');
  await git(cwd, 'config', 'user.email', 'fixture@example.invalid');
  await git(cwd, 'config', 'commit.gpgsign', 'false');
  await git(cwd, 'config', 'core.hooksPath', '.git/no-hooks');
  async function commit(message) {
    await git(cwd, 'add', '-A');
    await git(cwd, 'commit', '-m', message);
    return (await git(cwd, 'rev-parse', 'HEAD')).trim();
  }
  await writeFile(path.join(cwd, 'SECURITY.md'), 'original\n');
  const historical = await commit('initialization');
  await writeFile(path.join(cwd, 'SECURITY.md'), 'accepted amendment\n');
  const base = await commit('accepted security policy');
  await git(cwd, 'update-ref', 'refs/remotes/origin/main', base);
  await mkdir(path.join(cwd, 'antigravity'));
  await writeFile(path.join(cwd, 'antigravity', 'plugin.json'), '{}\n');
  const head = await commit('Antigravity addition');
  return { cwd, historical, base, head, commit };
}

test('accepted intervening security changes do not fail integration qualification', async t => {
  const { cwd, historical, base } = await fixture(t);
  assert.equal(await localBase(cwd), base);
  await assertLane(cwd, base);
  await assert.rejects(assertLane(cwd, historical), /outside Antigravity lane: SECURITY.md/);
});

test('committed protected changes and renames out of protected scope are refused', async t => {
  const { cwd, base, commit } = await fixture(t);
  await rename(path.join(cwd, 'SECURITY.md'), path.join(cwd, 'antigravity', 'moved.md'));
  await commit('forbidden rename');
  await assert.rejects(assertLane(cwd, base), /outside Antigravity lane: SECURITY.md/);
});

test('dirty protected changes and untracked files are refused', async t => {
  const { cwd, base } = await fixture(t);
  await writeFile(path.join(cwd, 'SECURITY.md'), 'dirty\n');
  await assert.rejects(assertLane(cwd, base), /outside Antigravity lane: SECURITY.md/);
  await git(cwd, 'add', 'SECURITY.md');
  await writeFile(path.join(cwd, 'SECURITY.md'), 'accepted amendment\n');
  await assert.rejects(assertLane(cwd, base), /outside Antigravity lane: SECURITY.md/);
  await git(cwd, 'restore', '--source=HEAD', '--staged', '--worktree', '--', 'SECURITY.md');
  await writeFile(path.join(cwd, 'unexpected.txt'), 'untracked\n');
  await assert.rejects(assertLane(cwd, base), /outside Antigravity lane: unexpected.txt/);
});

test('unavailable, invalid, equal or divergent baseline fails closed', async t => {
  const { cwd, base, head, commit } = await fixture(t);
  for (const bad of [undefined, 'main', '0'.repeat(40), 'f'.repeat(40), head]) {
    await assert.rejects(assertLane(cwd, bad));
  }
  await git(cwd, 'checkout', '-b', 'unrelated', base);
  await writeFile(path.join(cwd, 'SECURITY.md'), 'divergent\n');
  const divergent = await commit('divergent policy');
  await git(cwd, 'checkout', 'main');
  await assert.rejects(assertLane(cwd, divergent));
});
