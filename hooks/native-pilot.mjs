// Refusal-only bridge to an independently provisioned, operator-controlled engine.
import { spawnSync } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';
const LIMIT = 65536;
const deny = () => ({hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'deny',permissionDecisionReason:'Qortara Logic: native pilot scope or policy not established'}});
// The engine gets only what an interpreter and Git need to start, never the session's other variables
// (tokens, keys, proxies, Git or Python overrides). Windows spells these names in mixed case, and Node.js
// itself adds the user and profile names there (HOMEDRIVE, HOMEPATH, LOGONSERVER, USERDOMAIN, USERNAME, USERPROFILE).
const PASS = new Set(['PATH','PATHEXT','SYSTEMROOT','SYSTEMDRIVE','WINDIR','COMSPEC','TEMP','TMP','TMPDIR','LANG','LC_ALL']);
export function childEnvironment(env, src) {
  const kept = Object.fromEntries(Object.entries(env).filter(([k])=>PASS.has(k.toUpperCase())));
  return {...kept,PYTHONPATH:src,PYTHONSAFEPATH:'1'};
}
export function armed(env) {
  return env.QORTARA_NATIVE_PILOT_ARMED === '1' || ['ROOT','GRANT','PIN','PYTHON','SRC'].some(k=>Boolean(env['QORTARA_NATIVE_PILOT_'+k]));
}
export function evaluate(raw, env, spawn = spawnSync) {
  if (!armed(env)) return {};
  try {
    if (!Buffer.isBuffer(raw) || raw.length > LIMIT) return deny();
    const payload = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
    if (!payload || payload.hook_event_name !== 'PreToolUse' || typeof payload.session_id !== 'string' || !payload.session_id || typeof payload.cwd !== 'string' || typeof payload.tool_name !== 'string') return deny();
    const [root,grant,pin,python,src] = ['ROOT','GRANT','PIN','PYTHON','SRC'].map(k=>env['QORTARA_NATIVE_PILOT_'+k]);
    if (env.QORTARA_NATIVE_PILOT_ARMED !== '1' || ![root,grant,python,src].every(v=>typeof v==='string' && isAbsolute(v)) || typeof pin!=='string' || !/^[a-f0-9]{64}$/.test(pin)) return deny();
    // Engine, interpreter, environment and grant custody are operator prerequisites.
    // No shell, no host permission grant, no raw engine output reflected.
    const result = spawn(python,['-s','-P','-m','qortara_logic_plugin.hook','--host','claude','--event','PreToolUse','--root',root,'--pilot-grant',grant,'--pilot-pin',pin],{cwd:root,input:raw,env:childEnvironment(env,src),timeout:10000,killSignal:'SIGKILL',maxBuffer:LIMIT,windowsHide:true,shell:false});
    if (result.error || result.status !== 0 || result.signal || !Buffer.isBuffer(result.stdout) || !Buffer.isBuffer(result.stderr) || result.stderr.length || result.stdout.length) return deny();
    return {}; // Exact empty success: native host permissions remain in force.
  } catch { return deny(); }
}
async function main() {
  if (!armed(process.env)) { process.stdout.write('{}\n'); return; }
  const chunks=[]; let size=0;
  const timer=setTimeout(()=>{process.stdout.write(JSON.stringify(deny())+'\n');process.exit(0);},1000);
  try {
    for await (const chunk of process.stdin) {
      size+=chunk.length;
      if(size>LIMIT){clearTimeout(timer);process.stdout.write(JSON.stringify(deny())+'\n');process.exit(0);}
      chunks.push(chunk);
    }
    clearTimeout(timer);
    process.stdout.write(JSON.stringify(evaluate(Buffer.concat(chunks),process.env))+'\n');
  } catch {clearTimeout(timer);process.stdout.write(JSON.stringify(deny())+'\n');}
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await main();
