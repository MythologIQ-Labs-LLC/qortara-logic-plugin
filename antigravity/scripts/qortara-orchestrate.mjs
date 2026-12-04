import { stdin, stdout } from 'node:process';
import { discoverHostCapabilities } from '../lib/capability-discovery.mjs';
import { planGovernedExecution, validateHandoff } from '../lib/orchestration-adapter.mjs';
import { evaluateResourceAllocation } from '../lib/resource-policy.mjs';

const MAX_STDIN_BYTES = 64 * 1024;
const COMMANDS = {
  capabilities: discoverHostCapabilities,
  plan: planGovernedExecution,
  handoff: validateHandoff,
  resource: evaluateResourceAllocation
};

function readStdinBounded() {
  return new Promise(resolve => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;
    let overflowed = false;

    const finish = val => {
      if (!settled) {
        settled = true;
        stdin.pause();
        stdin.destroy();
        resolve({ raw: val, overflowed });
      }
    };

    const timer = setTimeout(() => {
      finish(Buffer.concat(chunks).toString('utf8'));
    }, 1000);
    timer.unref();

    stdin.on('data', chunk => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
      totalBytes += buf.length;
      if (totalBytes > MAX_STDIN_BYTES) {
        overflowed = true;
        clearTimeout(timer);
        finish('');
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
      finish('');
    });
  });
}

async function main() {
  const mode = process.argv[2];
  if (!mode || !Object.hasOwn(COMMANDS, mode)) {
    stdout.write(
      JSON.stringify({
        status: 'BLOCKED',
        reasonCode: 'UNKNOWN_COMMAND',
        supportedCommands: Object.keys(COMMANDS)
      }) + '\n'
    );
    process.exitCode = 1;
    return;
  }

  const { raw, overflowed } = await readStdinBounded();
  if (overflowed) {
    stdout.write(JSON.stringify({ status: 'BLOCKED', reasonCode: 'STDIN_LIMIT_EXCEEDED' }) + '\n');
    process.exitCode = 1;
    return;
  }

  let input = {};
  if (raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        stdout.write(JSON.stringify({ status: 'BLOCKED', reasonCode: 'INVALID_JSON_INPUT' }) + '\n');
        process.exitCode = 1;
        return;
      }
      input = parsed;
    } catch {
      stdout.write(JSON.stringify({ status: 'BLOCKED', reasonCode: 'INVALID_JSON_INPUT' }) + '\n');
      process.exitCode = 1;
      return;
    }
  }

  const result = COMMANDS[mode](input);
  stdout.write(JSON.stringify(result) + '\n');
}

main();
