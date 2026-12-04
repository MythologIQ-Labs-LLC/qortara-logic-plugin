// Local structural preflight for host-managed delivery lanes. Not an authority or state store.
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const MAX_BYTES = 256 * 1024;
const ID = /^[a-z][a-z0-9-]{0,63}$/;
const SHA = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const reserved = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
const isObject = x => !!x && typeof x === 'object' && !Array.isArray(x);
const hasKeys = (x, keys) => isObject(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x,k));
const isText = x => typeof x === 'string' && x.trim().length > 0 && x.length <= 1024;
function fileKey(p) {
  if (typeof p !== 'string' || p.length > 240 || !/^[a-zA-Z0-9_.\/-]+$/.test(p)) return null;
  const parts=p.split('/');
  if (parts.some(s=>!s||s==='.'||s==='..'||s.endsWith('.')||s.toLowerCase()==='.git'||reserved.test(s))) return null;
  return p.toLowerCase();
}
function overlap(a,b) { return a===b || a.startsWith(b+'/') || b.startsWith(a+'/'); }
const fail = (code, details={}) => ({status:'invalid',code,...details});
export function preflight(plan) {
  if (!hasKeys(plan,['schema','mode','base_revision','profile_ref','authority_ref','lanes']) || plan.schema!==1 ||
      !['standard','accelerated'].includes(plan.mode) || typeof plan.base_revision!=='string' || !SHA.test(plan.base_revision) ||
      !isText(plan.authority_ref) ||
      (plan.mode==='accelerated' ? !isText(plan.profile_ref) : plan.profile_ref!==null) ||
      !Array.isArray(plan.lanes) || plan.lanes.length===0 || plan.lanes.length>32) return fail('invalid-plan');
  const map=new Map();
  for (const [i,lane] of plan.lanes.entries()) {
    if (!hasKeys(lane,['id','paths','depends_on','checks']) || typeof lane.id!=='string'||!ID.test(lane.id)||map.has(lane.id)||
        !Array.isArray(lane.paths)||lane.paths.length===0||lane.paths.length>128 ||
        !Array.isArray(lane.depends_on)||lane.depends_on.length>31||lane.depends_on.some(d=>typeof d!=='string'||!ID.test(d)) ||
        new Set(lane.depends_on).size!==lane.depends_on.length||
        !Array.isArray(lane.checks)||lane.checks.length===0||lane.checks.length>32||lane.checks.some(c=>!isText(c))) return fail('invalid-lane',{index:i});
    const keys=lane.paths.map(fileKey);
    if (keys.some(k=>k===null)||new Set(keys).size!==keys.length) return fail('invalid-path-scope',{index:i});
    if (keys.some((k,i)=>keys.slice(i+1).some(other=>overlap(k,other)))) return fail('redundant-path-scope',{index:i});
    map.set(lane.id,{keys,depends:lane.depends_on});
  }
  for (const [id,lane] of map) if (lane.depends.some(d=>!map.has(d)||d===id)) return fail('invalid-dependency',{lane:id});
  const waves=[], settled=new Set();
  while (settled.size<map.size) {
    const ready=[...map.keys()].filter(id=>!settled.has(id)&&map.get(id).depends.every(d=>settled.has(d))).sort();
    if (!ready.length) return fail('dependency-cycle');
    waves.push(ready); ready.forEach(id=>settled.add(id));
  }
  function ancestors(id) {
    const seen=new Set(),stack=[...map.get(id).depends];
    while(stack.length) { const d=stack.pop(); if(seen.has(d))continue; seen.add(d); stack.push(...map.get(d).depends); }
    return seen;
  }
  const ids=[...map.keys()].sort();
  const ancestry=new Map(ids.map(id=>[id,ancestors(id)]));
  for(let i=0;i<ids.length;i++) for(let j=i+1;j<ids.length;j++) {
    const [a,b]=[ids[i],ids[j]];
    if(ancestry.get(a).has(b)||ancestry.get(b).has(a))continue;
    if(map.get(a).keys.some(k=>map.get(b).keys.some(other=>overlap(k,other))))return fail('unordered-scope-conflict',{lanes:[a,b]});
  }
  // No evidence is granted, no checks are deferred, no work is reserved or dispatched.
  return {status:'structurally-valid',base_revision:plan.base_revision,mode:plan.mode,dependency_waves:waves,
    authority_verified:false,profile_verified:false,dispatch_authorized:false,checks_deferred:0};
}
// Point-in-time host check, not a sandbox or a lease. No filesystem writes.
function git(cwd,args) {
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.toUpperCase().startsWith('GIT_')));
  const result=spawnSync('git',['--no-replace-objects','-C',cwd,...args],{env,encoding:'utf8',maxBuffer:1024*1024,timeout:5000,windowsHide:true});
  if(result.error||result.status!==0)throw Error('git-read-failed');
  return result.stdout;
}
const canonical=p=>realpathSync.native(p);
const equal=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
export function verifyWorktree(input) {
  if(!hasKeys(input,['primary_root','lane_root','expected_head'])||![input.primary_root,input.lane_root].every(p=>typeof p==='string'&&p.length<=4096&&path.isAbsolute(p))||typeof input.expected_head!=='string'||!SHA.test(input.expected_head))return fail('invalid-worktree-request');
  try {
    const primary=canonical(input.primary_root), lane=canonical(input.lane_root);
    if(equal(primary,lane))return fail('primary-is-not-lane');
    if(!equal(canonical(git(primary,['rev-parse','--show-toplevel']).trim()),primary))return fail('primary-root-mismatch');
    if(!equal(canonical(git(lane,['rev-parse','--show-toplevel']).trim()),lane))return fail('lane-root-mismatch');
    const common=cwd=>canonical(git(cwd,['rev-parse','--path-format=absolute','--git-common-dir']).trim());
    if(!equal(common(primary),common(lane)))return fail('repository-mismatch');
    const records=git(primary,['worktree','list','--porcelain','-z']).split('\0\0').map(r=>r.split('\0'));
    const matching=records.filter(fields=>{
      const p=fields.find(f=>f.startsWith('worktree '));
      if(!p)return false;
      try{return equal(canonical(p.slice(9)),lane);}catch{return false;}
    });
    if(matching.length!==1||matching[0].some(f=>f==='bare'||f.startsWith('prunable')))return fail('lane-not-registered');
    const primaryEntry=records[0]?.find(f=>f.startsWith('worktree '));
    if(!primaryEntry||!equal(canonical(primaryEntry.slice(9)),primary))return fail('primary-not-main-worktree');
    if(git(lane,['rev-parse','HEAD']).trim()!==input.expected_head)return fail('lane-head-mismatch');
    return {status:'worktree-observed',head:input.expected_head,authority_verified:false,dispatch_authorized:false};
  }catch{return fail('worktree-unavailable');}
}
async function main() {
  const chunks=[]; let size=0;
  for await(const chunk of process.stdin) {
    size+=chunk.length;
    if(size>MAX_BYTES){console.log(JSON.stringify(fail('oversized-input')));process.exitCode=2;return;}
    chunks.push(chunk);
  }
  let result;
  try {
    const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const args=process.argv.slice(2);
    result=args.length===0?preflight(input):args.length===1&&args[0]==='--worktree'?verifyWorktree(input):fail('invalid-command');
  }
  catch {result=fail('malformed-input');}
  console.log(JSON.stringify(result));
  if(!['structurally-valid','worktree-observed'].includes(result.status))process.exitCode=2;
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  main().catch(()=>{console.log(JSON.stringify(fail('input-unavailable')));process.exitCode=2;});
}
