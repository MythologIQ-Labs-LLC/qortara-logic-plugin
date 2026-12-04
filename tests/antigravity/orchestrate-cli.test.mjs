import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const cliScript = path.join(root, 'antigravity/scripts/qortara-orchestrate.mjs');

async function runCli(subcommand, payload) {
  const child = execFileAsync(process.execPath, [cliScript, subcommand], {
    timeout: 2000,
    maxBuffer: 1024 * 64
  });
  child.child.stdin.write(typeof payload === 'string' ? payload : JSON.stringify(payload));
  child.child.stdin.end();
  const { stdout } = await child;
  return JSON.parse(stdout.trim());
}

test('qortara-orchestrate CLI executes capabilities, plan, handoff, and resource advisory checks', async () => {
  const cap = await runCli('capabilities', {
    hostVersion: 'antigravity-2.0',
    nativePrimitives: { subagents: { available: true, enforceable: true } },
    mcpCapabilities: { reachable: true, authenticated: true, tools: ['qortara_capabilities'] }
  });
  assert.equal(cap.mcp.status, 'supported');

  const plan = await runCli('plan', {
    baseRevision: 'abc1234',
    tasks: [{ id: 't1', role: 'implementer', mode: 'write', writablePaths: ['antigravity/a.mjs'], dependsOn: [] }],
    hostCapabilities: { subagents: 'supported' }
  });
  assert.equal(plan.status, 'READY');
  assert.equal(plan.advisoryOnly, true);

  const handoff = await runCli('handoff', {
    expectedRevision: 'abc1234',
    expectedDigest: 'sha256:123',
    handoff: {
      taskId: 't1',
      baseRevision: 'abc1234',
      digest: 'sha256:123',
      provenance: { source: 'git:HEAD', capturedAt: '2026-12-04T17:50:00Z' }
    }
  });
  assert.equal(handoff.valid, true);

  const res = await runCli('resource', {
    strategy: 'balanced',
    preferredPool: 'antigravity_gemini'
  });
  assert.equal(res.status, 'PROCEED_WITH_UNKNOWN_QUOTA');
  assert.equal(res.advisoryOnly, true);
  assert.equal(res.gateExecutionAttested, false);
});

test('qortara-orchestrate CLI rejects prototype commands and malformed or non-object JSON stdin', async () => {
  for (const [cmd, body, expectedCode] of [
    ['toString', '{}', 'UNKNOWN_COMMAND'],
    ['plan', 'null', 'INVALID_JSON_INPUT'],
    ['plan', '[]', 'INVALID_JSON_INPUT'],
    ['plan', '{bad', 'INVALID_JSON_INPUT']
  ]) {
    let failed = false;
    try {
      await runCli(cmd, body);
    } catch (err) {
      failed = true;
      assert.equal(err.code, 1);
      const parsed = JSON.parse(err.stdout.trim());
      assert.equal(parsed.status, 'BLOCKED');
      assert.equal(parsed.reasonCode, expectedCode);
    }
    assert.ok(failed, `Expected CLI to exit non-zero for ${cmd} / ${body}`);
  }
});

test('qortara-orchestrate CLI refuses incomplete/open stdin on timeout with STDIN_TIMEOUT', async () => {
  const { spawn } = await import('node:child_process');
  const res = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliScript, 'plan'], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, QORTARA_ORCHESTRATE_TIMEOUT_MS: '150' }
    });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    const killer = setTimeout(() => {
      child.kill();
      reject(new Error('CLI hung on open stdin'));
    }, 2000);
    child.on('exit', code => {
      clearTimeout(killer);
      resolve({ code, out: out.trim() });
    });
    // Write complete-looking JSON without closing stdin (no EOF)
    child.stdin.write('{"baseRevision":"abc1234","tasks":[]}');
  });
  assert.equal(res.code, 1);
  const parsed = JSON.parse(res.out);
  assert.equal(parsed.status, 'BLOCKED');
  assert.equal(parsed.reasonCode, 'STDIN_TIMEOUT');
});
