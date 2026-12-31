import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { evaluateNativePilotHook } from '../../antigravity/scripts/qortara-native-pilot-hook.mjs';

// The last test runs only against a local engine that the operator names in these two variables.
const PYTHON = process.env.QORTARA_TEST_PILOT_PYTHON || 'C:\\pilot\\python.exe';
const SRC = process.env.QORTARA_TEST_PILOT_SRC || 'C:\\pilot\\src';

test('unarmed native pilot hook is a no-op', () => {
  const out = evaluateNativePilotHook(
    JSON.stringify({ hookEventName: 'PreToolUse', toolCall: { name: 'run_command', args: { CommandLine: 'dir' } } }),
    {},
    'PreToolUse'
  );
  assert.deepEqual(JSON.parse(out), {});
});

test('armed native pilot hook fails closed when config or payload is invalid', () => {
  const missingCfg = JSON.parse(
    evaluateNativePilotHook(
      JSON.stringify({ hookEventName: 'PreToolUse', toolCall: { name: 'run_command', args: {} } }),
      { QORTARA_NATIVE_PILOT_ARMED: '1' },
      'PreToolUse'
    )
  );
  assert.equal(missingCfg.decision, 'deny');

  const badPayload = JSON.parse(
    evaluateNativePilotHook('{not-json', { QORTARA_NATIVE_PILOT_ARMED: '1' }, 'PreToolUse')
  );
  assert.equal(badPayload.decision, 'deny');

  const stopFailClosed = JSON.parse(
    evaluateNativePilotHook('{not-json', { QORTARA_NATIVE_PILOT_ARMED: '1' }, 'Stop')
  );
  assert.equal(stopFailClosed.decision, 'continue');

  const stopMissingState = JSON.parse(
    evaluateNativePilotHook(
      JSON.stringify({ hookEventName: 'Stop', continuationActive: false }),
      {
        QORTARA_NATIVE_PILOT_ROOT: 'C:\\repo',
        QORTARA_NATIVE_PILOT_GRANT: 'C:\\grant.json',
        QORTARA_NATIVE_PILOT_PIN: '0'.repeat(64),
        QORTARA_NATIVE_PILOT_PYTHON: PYTHON,
        QORTARA_NATIVE_PILOT_SRC: SRC
      },
      'Stop'
    )
  );
  assert.equal(stopMissingState.decision, 'continue');
});

test('armed native pilot hook delegates to Python qortara_logic_plugin.hook cleanly', (t) => {
  if (!fs.existsSync(PYTHON) || !fs.existsSync(SRC)) {
    t.skip('set QORTARA_TEST_PILOT_PYTHON and QORTARA_TEST_PILOT_SRC to run this against a local engine');
    return;
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qortara-agy-hook-'));
  try {
    const repo = path.join(tmp, 'repo');
    fs.mkdirSync(repo);
    execFileSync('git', ['-C', repo, 'init', '-q']);
    execFileSync('git', ['-C', repo, '-c', 'user.name=Fixture', '-c', 'user.email=f@example.invalid', 'commit', '-q', '--allow-empty', '-m', 'init']);
    const rev = execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const realRepo = fs.realpathSync(repo);
    const now = Math.floor(Date.now() / 1000);
    const grantObj = {
      schema: 'qortara.native-pilot-grant/v1',
      root: realRepo,
      session_id: 'agy-sess-1',
      repository: 'owner/disposable',
      work_item: 1132,
      revision: rev,
      issued_at: now - 5,
      expires_at: now + 120
    };
    const grantPath = path.join(tmp, 'grant.json');
    const grantBytes = Buffer.from(JSON.stringify(grantObj), 'utf8');
    fs.writeFileSync(grantPath, grantBytes);
    const pin = crypto.createHash('sha256').update(grantBytes).digest('hex');

    const runtimeEnv = {
      ...process.env,
      QORTARA_NATIVE_PILOT_ROOT: realRepo,
      QORTARA_NATIVE_PILOT_GRANT: grantPath,
      QORTARA_NATIVE_PILOT_PIN: pin,
      QORTARA_NATIVE_PILOT_PYTHON: PYTHON,
      QORTARA_NATIVE_PILOT_SRC: SRC
    };

    const allowedPayload = JSON.stringify({
      hookEventName: 'PreToolUse',
      conversationId: 'agy-sess-1',
      cwd: realRepo,
      workspacePaths: [realRepo],
      toolCall: {
        name: 'call_mcp_tool',
        args: { ServerName: 'qortara_pilot', ToolName: 'read_issue', Arguments: { repository: 'owner/disposable', issue_number: 1132 } }
      }
    });
    assert.deepEqual(JSON.parse(evaluateNativePilotHook(allowedPayload, runtimeEnv, 'PreToolUse')), {});

    const deniedPayload = JSON.stringify({
      hookEventName: 'PreToolUse',
      conversationId: 'agy-sess-1',
      cwd: realRepo,
      workspacePaths: [realRepo],
      toolCall: { name: 'run_command', args: { CommandLine: 'whoami' } }
    });
    const denied = JSON.parse(evaluateNativePilotHook(deniedPayload, runtimeEnv, 'PreToolUse'));
    assert.equal(denied.decision, 'deny');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
