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
// Caller-supplied capability/budget observations, never live entitlement or spend enforcement.
const MODELS=['haiku','sonnet','opus','fable'];
const EFFORTS=['low','medium','high','xhigh','max'];
const boundedInt=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
export function routeAgents(input) {
  if(!hasKeys(input,['schema','plan','budget','models','assignments'])||input.schema!==1)return fail('invalid-routing-request');
  const plan=preflight(input.plan);
  if(plan.status!=='structurally-valid')return fail('invalid-routing-plan',{plan_code:plan.code});
  const b=input.budget;
  if(!hasKeys(b,['authority_ref','max_agents','max_parallel','max_estimated_tokens','allow_paid','allow_fable'])||
     !isText(b.authority_ref)||!boundedInt(b.max_agents,1,32)||!boundedInt(b.max_parallel,1,b.max_agents)||
     !boundedInt(b.max_estimated_tokens,1,1000000000)||typeof b.allow_paid!=='boolean'||typeof b.allow_fable!=='boolean')return fail('invalid-routing-budget');
  if(!Array.isArray(input.models)||input.models.length===0||input.models.length>4)return fail('invalid-model-inventory');
  const inventory=new Map();
  for(const m of input.models){
    if(!hasKeys(m,['alias','efforts','billing'])||!MODELS.includes(m.alias)||inventory.has(m.alias)||
       !Array.isArray(m.efforts)||m.efforts.length===0||m.efforts.length>5||m.efforts.some(e=>!EFFORTS.includes(e))||
       new Set(m.efforts).size!==m.efforts.length||!['included','paid','unknown'].includes(m.billing))return fail('invalid-model-inventory');
    inventory.set(m.alias,m);
  }
  const ids=new Set(input.plan.lanes.map(l=>l.id));
  if(!Array.isArray(input.assignments)||input.assignments.length!==ids.size)return fail('assignment-coverage');
  if(ids.size>b.max_agents)return fail('agent-budget-exceeded');
  const routes=[], seen=new Set();
  let total=0;
  for(const a of input.assignments){
    if(!hasKeys(a,['id','kind','risk','clarity','exceptional','estimated_tokens'])||
       !ids.has(a.id)||seen.has(a.id)||!['mechanical','implementation','planning','review','investigation'].includes(a.kind)||
       !['routine','elevated','critical'].includes(a.risk)||!['specified','bounded','ambiguous'].includes(a.clarity)||
       typeof a.exceptional!=='boolean'||!boundedInt(a.estimated_tokens,1,1000000000))return fail('invalid-assignment');
    seen.add(a.id);
    total+=a.estimated_tokens;
    if(total>b.max_estimated_tokens)return fail('estimated-token-budget-exceeded');
    let model,effort;
    if(a.exceptional){
      if(!['planning','investigation'].includes(a.kind)||a.clarity!=='ambiguous')return fail('invalid-exceptional-route',{lane:a.id});
      if(!b.allow_fable)return fail('fable-not-authorized',{lane:a.id});
      model='fable';effort='high';
    }else if(a.risk==='critical'||a.kind==='review'||a.clarity==='ambiguous'){
      model='opus';effort='high';
    }else if(a.kind==='mechanical'&&a.risk==='routine'&&a.clarity==='specified'){
      model='haiku';effort='low';
    }else{
      model='sonnet';effort=a.risk==='elevated'||a.kind==='investigation'||a.kind==='planning'?'high':'medium';
    }
    const observed=inventory.get(model);
    if(!observed||!observed.efforts.includes(effort))return fail('required-route-unavailable',{lane:a.id,model,effort});
    if(observed.billing==='unknown'||(observed.billing==='paid'&&!b.allow_paid))return fail('billing-not-authorized',{lane:a.id,model});
    routes.push({lane:a.id,model,effort,estimated_tokens:a.estimated_tokens});
  }
  routes.sort((a,b)=>a.lane<b.lane?-1:a.lane>b.lane?1:0);
  // Batch ready lanes without inventing dependencies or discarding existing obligations.
  const batches=plan.dependency_waves.map(w=>Array.from({length:Math.ceil(w.length/b.max_parallel)},(_,i)=>w.slice(i*b.max_parallel,(i+1)*b.max_parallel)));
  return {status:'routing-proposed',base_revision:plan.base_revision,routes,dependency_batches:batches,
    estimated_tokens:total,estimate_basis:'caller-supplied',actual_usage:null,
    authority_verified:false,profile_verified:false,host_availability_verified:false,dispatch_authorized:false,checks_deferred:0};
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
    result=args.length===0?preflight(input):args.length===1&&args[0]==='--worktree'?verifyWorktree(input):args.length===1&&args[0]==='--route'?routeAgents(input):fail('invalid-command');
  }
  catch {result=fail('malformed-input');}
  console.log(JSON.stringify(result));
  if(!['structurally-valid','worktree-observed','routing-proposed'].includes(result.status))process.exitCode=2;
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  main().catch(()=>{console.log(JSON.stringify(fail('input-unavailable')));process.exitCode=2;});
}
