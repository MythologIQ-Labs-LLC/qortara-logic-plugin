// Structural handoff review, not evidence authentication or canonical enforcement.
const event = process.argv[2];
const mode = process.env.CLAUDE_PLUGIN_OPTION_COMPLETION_REVIEW ?? 'off';
const allowed = new Set(['TaskCompleted','SubagentStop','Stop']);
const MAX_BYTES = 256 * 1024;
const labels = ['Revision','Acceptance','Verification','Review','Blockers'];
const emit = value => process.stdout.write(JSON.stringify(value)+'\n');
async function main() {
  if (mode !== 'on' || !allowed.has(event)) return emit({});
  let size = 0;
  const chunks = [];
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_BYTES) return emit({systemMessage:'Qortara completion review omitted: oversized event.'});
    chunks.push(chunk);
  }
  let data;
  try { data=JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { return emit({systemMessage:'Qortara completion review omitted: malformed event.'}); }
  if (!data || typeof data !== 'object' || Array.isArray(data) || data.hook_event_name !== event) return emit({});
  if (event === 'TaskCompleted') {
    if (typeof data.task_subject === 'string' && data.task_subject.startsWith('[QORTARA] ')) {
      return emit({systemMessage:'Qortara task completion is host-reported only. Verify the revision, acceptance criteria, test receipts, review and blockers before admitting the handoff.'});
    }
    return emit({});
  }
  // Require an explicit delivery-completion claim; never interfere with ordinary turns or blockers.
  if (typeof data.last_assistant_message !== 'string') return emit({});
  const lines=data.last_assistant_message.split(/\r?\n/);
  if (!lines.includes('QORTARA DELIVERY: COMPLETE')) return emit({});
  const missing=labels.filter(label=>{
    const matches=lines.filter(line=>line.startsWith(label+': '));
    if (matches.length !== 1) return true;
    const value=matches[0].slice(label.length+2).trim();
    return !value || /^(?:unknown|pending|not run|not established|n\/a|tbd|none|unverified|blocked|missing)(?:[.:\s]|$)/i.test(value) && !(label==='Blockers' && /^none\.?$/i.test(value));
  });
  const blockers=lines.find(line=>line.startsWith('Blockers: '));
  if (blockers && !/^none\.?$/i.test(blockers.slice(10).trim()) && !missing.includes('Blockers')) missing.push('Blockers');
  if (!missing.length) return emit({});
  const reason='Qortara handoff structure incomplete: '+missing.join(', ')+'. Supply actual evidence or report a partial/blocked handoff; never invent receipts. Do not perform unauthorized work.';
  // Never request another continuation when the host reports one is already active or unknown.
  if (data.stop_hook_active !== false) return emit({systemMessage:reason});
  return emit({decision:'block',reason});
}
main().catch(()=>emit({systemMessage:'Qortara completion review unavailable; handoff has not been verified.'}));
