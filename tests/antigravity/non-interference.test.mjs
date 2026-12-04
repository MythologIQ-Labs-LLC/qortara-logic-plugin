import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const BASE_CANDIDATE = '65b213dbaf688a907f1acc1b9b26cc57d8f7a092';

function isAllowedPath(file) {
  return (
    file === '.github/workflows/antigravity-plugin.yml' ||
    file.startsWith('antigravity/') ||
    file.startsWith('tests/antigravity/')
  );
}

async function resolveDiffBase() {
  if (process.env.GITHUB_BASE_REF) {
    return `origin/${process.env.GITHUB_BASE_REF}...HEAD`;
  }
  try {
    await execFileAsync('git', ['merge-base', '--is-ancestor', BASE_CANDIDATE, 'HEAD'], { cwd: root });
    return BASE_CANDIDATE;
  } catch {
    return 'HEAD~1..HEAD';
  }
}

test('all changes in Antigravity branch/PR stay strictly within Antigravity lane', async () => {
  const diffRange = await resolveDiffBase();
  const { stdout: trackedDiff } = await execFileAsync('git', ['diff', '--name-only', diffRange], { cwd: root });
  const { stdout: untracked } = await execFileAsync('git', ['ls-files', '--others', '--exclude-standard'], { cwd: root });

  const changedFiles = [
    ...trackedDiff.split(/\r?\n/),
    ...untracked.split(/\r?\n/)
  ].map(s => s.trim()).filter(Boolean);

  for (const file of changedFiles) {
    assert.ok(isAllowedPath(file), `Cross-host or protected file modified outside Antigravity lane: ${file}`);
  }
});
