import { spawnSync } from 'node:child_process';
import { argv, env, stdin, stdout } from 'node:process';

const MAX_STDIN_BYTES = 64 * 1024;
const TIMEOUT_MS = 10_000;

function readStdinBounded() {
  return new Promise((resolve) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const finish = (val) => {
      if (!settled) {
        settled = true;
        stdin.pause();
        stdin.destroy();
        resolve(val);
      }
    };

    const timer = setTimeout(() => {
      finish(Buffer.concat(chunks).toString('utf8'));
    }, 500);
    timer.unref();

    stdin.on('data', (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
      totalBytes += buf.length;
      if (totalBytes > MAX_STDIN_BYTES) {
        clearTimeout(timer);
        finish(null);
        return;
      }
      chunks.push(buf);
    });
    stdin.on('end', () => {
      clearTimeout(timer);
      finish(Buffer.concat(chunks).toString('utf8'));
    });
    stdin.on('error', () => {
      clearTimeout(timer);
      finish(null);
    });
  });
}

function failClosed(eventName, detail) {
  if (eventName === 'Stop') {
    return JSON.stringify({
      decision: 'continue',
      reason: `Qortara Logic: native pilot progression check failed (${detail})`
    });
  }
  return JSON.stringify({
    decision: 'deny',
    reason: `Qortara Logic: native pilot enforcement failure (${detail})`
  });
}

function parseEventArg() {
  const idx = argv.indexOf('--event');
  if (idx !== -1 && argv[idx + 1]) {
    return argv[idx + 1];
  }
  return null;
}

export function evaluateNativePilotHook(rawInput, runtimeEnv = env, eventOverride = null) {
  const armed = Boolean(
    runtimeEnv.QORTARA_NATIVE_PILOT_ARMED === '1' ||
      runtimeEnv.QORTARA_NATIVE_PILOT_ROOT ||
      runtimeEnv.QORTARA_NATIVE_PILOT_GRANT ||
      runtimeEnv.QORTARA_NATIVE_PILOT_PIN
  );

  let parsed = null;
  if (typeof rawInput === 'string' && rawInput.trim()) {
    try {
      parsed = JSON.parse(rawInput);
    } catch {
      parsed = null;
    }
  }
  const eventName =
    eventOverride ||
    parseEventArg() ||
    (parsed && parsed.hookEventName === 'PreToolUse' ? 'PreToolUse' : 'PreToolUse');

  if (!armed) {
    return '{}\n';
  }

  if (rawInput === null || parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return failClosed(eventName, 'malformed or oversized hook payload') + '\n';
  }

  if (eventName !== 'PreToolUse' && eventName !== 'Stop') {
    return failClosed(eventName, 'unsupported hook event') + '\n';
  }

  const root = runtimeEnv.QORTARA_NATIVE_PILOT_ROOT;
  const grant = runtimeEnv.QORTARA_NATIVE_PILOT_GRANT;
  const pin = runtimeEnv.QORTARA_NATIVE_PILOT_PIN;
  const python = runtimeEnv.QORTARA_NATIVE_PILOT_PYTHON;
  const src = runtimeEnv.QORTARA_NATIVE_PILOT_SRC;
  const progressionState = runtimeEnv.QORTARA_NATIVE_PILOT_PROGRESSION_STATE;

  if (!root || !grant || !pin || !python || !src) {
    return failClosed(eventName, 'incomplete pilot operator configuration') + '\n';
  }
  if (eventName === 'Stop' && !progressionState) {
    return failClosed(eventName, 'missing pilot progression state path') + '\n';
  }

  const args = ['-s', '-m', 'qortara_logic_plugin.hook', '--host', 'antigravity', '--event', eventName];
  if (eventName === 'PreToolUse') {
    args.push('--root', root, '--pilot-grant', grant, '--pilot-pin', pin);
  } else {
    args.push('--progression-state', progressionState);
  }

  const childEnv = { ...runtimeEnv, PYTHONPATH: src, PYTHONSAFEPATH: '1' };
  const res = spawnSync(python, args, {
    input: rawInput,
    encoding: 'utf8',
    timeout: TIMEOUT_MS,
    env: childEnv
  });

  if (res.error || res.status !== 0) {
    return failClosed(eventName, 'hook runtime unavailable or exited non-zero') + '\n';
  }

  const out = (res.stdout || '').trim();
  if (!out) {
    return failClosed(eventName, 'empty hook output') + '\n';
  }
  try {
    const outJson = JSON.parse(out);
    if (!outJson || typeof outJson !== 'object' || Array.isArray(outJson)) {
      return failClosed(eventName, 'invalid hook JSON output') + '\n';
    }
    return JSON.stringify(outJson) + '\n';
  } catch {
    return failClosed(eventName, 'malformed hook JSON output') + '\n';
  }
}

async function main() {
  const raw = await readStdinBounded();
  stdout.write(evaluateNativePilotHook(raw, env, parseEventArg()));
}

const isEntry =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());

if (isEntry) {
  main().catch(() => {
    stdout.write(failClosed(parseEventArg() || 'PreToolUse', 'unhandled hook exception') + '\n');
  });
}
