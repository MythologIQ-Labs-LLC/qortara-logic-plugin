import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const hookScript = path.join(root, 'antigravity/scripts/qortara-advisory-hook.mjs');

async function runHook(payload) {
  const child = execFileAsync(process.execPath, [hookScript], {
    timeout: 2000,
    maxBuffer: 1024 * 64
  });
  child.child.stdin.write(typeof payload === 'string' ? payload : JSON.stringify(payload));
  child.child.stdin.end();
  const { stdout, stderr } = await child;
  return { stdout: stdout.trim(), stderr: stderr.trim() };
}

test('SessionStart hook emits bounded advisory systemMessage without leaking inputs', async () => {
  const secretToken = 'ghp_SECRET_DO_NOT_ECHO_12345';
  const { stdout } = await runHook({
    hookEventName: 'SessionStart',
    conversationId: 'conv-123',
    workspacePaths: ['/c/secret/workspace/path'],
    transcriptPath: '/c/secret/transcript.jsonl',
    lastUserInput: `Run command with ${secretToken}`,
    modelName: 'auto'
  });

  const parsed = JSON.parse(stdout);
  assert.ok(Array.isArray(parsed.injectSteps));
  assert.equal(parsed.injectSteps.length, 1);
  assert.ok(parsed.injectSteps[0].systemMessage?.systemMessage);
  assert.ok(!stdout.includes(secretToken));
  assert.ok(!stdout.includes('/c/secret/workspace/path'));
  assert.ok(!stdout.includes('transcript.jsonl'));
});

test('Stop hook allows termination cleanly with empty JSON object', async () => {
  const res1 = await runHook({
    hookEventName: 'Stop',
    executionNum: 0,
    terminationReason: 'NO_TOOL_CALL',
    fullyIdle: true,
    continuationActive: false
  });
  assert.deepEqual(JSON.parse(res1.stdout), {});

  const res2 = await runHook({
    hookEventName: 'Stop',
    executionNum: 1,
    terminationReason: 'NO_TOOL_CALL',
    fullyIdle: true,
    continuationActive: true
  });
  assert.deepEqual(JSON.parse(res2.stdout), {});
});

test('Hook fails open on malformed or oversized input and exits promptly even if stdin stays open', async () => {
  const malformed = await runHook('{not-valid-json');
  assert.deepEqual(JSON.parse(malformed.stdout), {});

  const oversized = await runHook('x'.repeat(70 * 1024));
  assert.deepEqual(JSON.parse(oversized.stdout), {});

  const exitResult = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [hookScript], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    const killer = setTimeout(() => {
      child.kill();
      reject(new Error('Hook hung with open stdin'));
    }, 1500);
    child.on('exit', code => {
      clearTimeout(killer);
      resolve({ code, out: out.trim() });
    });
    // Intentionally leave stdin open without calling stdin.end()
  });
  assert.equal(exitResult.code, 0);
  assert.deepEqual(JSON.parse(exitResult.out), {});
});
