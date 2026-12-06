// Bounded host-event context. No persistent storage or external requests.
const event = process.argv[2];
const mode = process.env.CLAUDE_PLUGIN_OPTION_EXECUTION_EVIDENCE ?? 'off';
const events = new Set(['PostToolUse','PostToolUseFailure']);
const tools = new Set(['Bash','PowerShell','Write','Edit','MultiEdit','NotebookEdit']);
const MAX_BYTES = 256 * 1024;
function emit(value) { process.stdout.write(JSON.stringify(value)+'\n'); }
function receipt(context) { emit({hookSpecificOutput:{hookEventName:event,additionalContext:context}}); }
async function main() {
  if (mode !== 'on' || !events.has(event)) { emit({}); return; }
  let size = 0;
  const chunks = [];
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_BYTES) {
      receipt('Qortara evidence: oversized host event omitted. Verify the actual tool result separately.');
      return;
    }
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { receipt('Qortara evidence: malformed host event omitted. Verify the actual tool result separately.'); return; }
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.hook_event_name !== event || !tools.has(data.tool_name)) {
    receipt('Qortara evidence: unsupported host event omitted. Verify the actual tool result separately.');
    return;
  }
  const status = event === 'PostToolUse' ? 'reported completion' : data.is_interrupt === true ? 'reported interruption' : 'reported failure';
  const timing = Number.isSafeInteger(data.duration_ms) && data.duration_ms >= 0 && data.duration_ms <= 86400000
    ? '; duration_ms='+data.duration_ms : '';
  receipt('Qortara host observation: '+data.tool_name+' '+status+timing+'. This is not proof of test success, repository state or approval. Verify actual results; retain authorized revision-bound evidence for Assure.');
}
main().catch(() => { receipt('Qortara evidence unavailable. Verify actual results separately.'); });
