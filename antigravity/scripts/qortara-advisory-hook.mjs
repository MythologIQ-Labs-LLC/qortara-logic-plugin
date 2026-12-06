import { stdin, stdout } from 'node:process';

const MAX_STDIN_BYTES = 64 * 1024;

function readStdinBounded() {
  return new Promise(resolve => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    const finish = val => {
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

    stdin.on('data', chunk => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
      totalBytes += buf.length;
      if (totalBytes > MAX_STDIN_BYTES) {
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
  const raw = await readStdinBounded();
  let payload = null;
  try {
    payload = raw.trim() ? JSON.parse(raw) : null;
  } catch {
    stdout.write('{}\n');
    return;
  }

  const eventName = payload?.hookEventName;

  if (eventName === 'SessionStart') {
    stdout.write(
      JSON.stringify({
        injectSteps: [
          {
            systemMessage: {
              systemMessage:
                'Qortara Logic advisory mode active: orient repository governance first (qortara-orient) and verify live MCP capabilities via qortara_capabilities before protected work.'
            }
          }
        ]
      }) + '\n'
    );
    return;
  }

  if (eventName === 'Stop') {
    // Advisory only: never force-continue or block stop; empty object permits normal stop.
    stdout.write('{}\n');
    return;
  }

  stdout.write('{}\n');
}

main().catch(() => {
  stdout.write('{}\n');
});
