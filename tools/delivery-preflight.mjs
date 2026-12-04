// Local structural preflight for host-managed delivery lanes. Not an authority or state store.
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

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
const modelId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,255}$/.test(x);
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const canonicalValue=x=>Array.isArray(x)?x.map(canonicalValue):isObject(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonicalValue(x[k])])):x;
export function routeAgents(input) {
  if(!hasKeys(input,['schema','plan','budget','models','assignments'])||input.schema!==1)return fail('invalid-routing-request');
  const plan=preflight(input.plan);
  if(plan.status!=='structurally-valid')return fail('invalid-routing-plan',{plan_code:plan.code});
  const b=input.budget;
  if(!hasKeys(b,['authority_ref','max_agents','max_parallel','max_estimated_tokens','lead_estimated_tokens','allow_paid','allow_fable'])||
     !isText(b.authority_ref)||!boundedInt(b.max_agents,1,32)||!boundedInt(b.max_parallel,1,b.max_agents)||
     !boundedInt(b.max_estimated_tokens,1,1000000000)||!boundedInt(b.lead_estimated_tokens,1,b.max_estimated_tokens)||typeof b.allow_paid!=='boolean'||typeof b.allow_fable!=='boolean')return fail('invalid-routing-budget');
  if(!Array.isArray(input.models)||input.models.length===0||input.models.length>4)return fail('invalid-model-inventory');
  const inventory=new Map();
  for(const m of input.models){
    if(!hasKeys(m,['alias','resolved_id','efforts','billing'])||!MODELS.includes(m.alias)||inventory.has(m.alias)||!modelId(m.resolved_id)||
       !Array.isArray(m.efforts)||m.efforts.length===0||m.efforts.length>5||m.efforts.some(e=>!EFFORTS.includes(e))||
       new Set(m.efforts).size!==m.efforts.length||!['included','paid','unknown'].includes(m.billing))return fail('invalid-model-inventory');
    inventory.set(m.alias,m);
  }
  const ids=new Set(input.plan.lanes.map(l=>l.id));
  if(!Array.isArray(input.assignments)||input.assignments.length!==ids.size)return fail('assignment-coverage');
  if(ids.size>b.max_agents)return fail('agent-budget-exceeded');
  const routes=[], seen=new Set();
  let total=b.lead_estimated_tokens;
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
    routes.push({lane:a.id,model,resolved_id:observed.resolved_id,effort,billing:observed.billing,estimated_tokens:a.estimated_tokens});
  }
  routes.sort((a,b)=>a.lane<b.lane?-1:a.lane>b.lane?1:0);
  // Batch ready lanes without inventing dependencies or discarding existing obligations.
  const batches=plan.dependency_waves.map(w=>Array.from({length:Math.ceil(w.length/b.max_parallel)},(_,i)=>w.slice(i*b.max_parallel,(i+1)*b.max_parallel)));
  const bound=canonicalValue({...input,models:[...input.models].sort((a,b)=>a.alias.localeCompare(b.alias)),assignments:[...input.assignments].sort((a,b)=>a.id.localeCompare(b.id))});
  return {status:'routing-proposed',base_revision:plan.base_revision,routing_sha256:digest(bound),routes,dependency_batches:batches,
    estimated_tokens:total,lead_estimated_tokens:b.lead_estimated_tokens,estimate_basis:'caller-supplied',actual_usage:null,
    authority_verified:false,profile_verified:false,host_availability_verified:false,dispatch_authorized:false,checks_deferred:0};
}

// Compare a complete, caller-supplied run receipt with the exact proposal.
// No authentication of host receipts, no reservation, no automatic retry or release.
const counters=['input','output','cache_read','cache_write'];
function usageTotal(u){
  if(!hasKeys(u,counters)||counters.some(k=>!boundedInt(u[k],0,1000000000)))return null;
  const n=counters.reduce((sum,k)=>sum+u[k],0);
  return n>0?n:null;
}
export function reconcileRouting(input){
  if(!hasKeys(input,['schema','request','routing_sha256','lead_usage','lanes'])||input.schema!==1)return fail('invalid-routing-receipt');
  const proposed=routeAgents(input.request);
  if(proposed.status!=='routing-proposed')return fail('invalid-receipt-plan',{plan_code:proposed.code});
  if(input.routing_sha256!==proposed.routing_sha256)return fail('routing-digest-mismatch');
  const lead=usageTotal(input.lead_usage);
  if(lead===null)return fail('missing-lead-usage');
  if(!Array.isArray(input.lanes)||input.lanes.length!==proposed.routes.length)return fail('receipt-coverage');
  const routes=new Map(proposed.routes.map(r=>[r.lane,r]));
  const seen=new Set(),handles=new Set(),findings=[];
  let total=lead;
  for(const l of input.lanes){
    if(!hasKeys(l,['id','attempts','outcome'])||!routes.has(l.id)||seen.has(l.id)||
       !['accepted','failed','blocked','not-assessed'].includes(l.outcome)||!Array.isArray(l.attempts)||l.attempts.length!==1)return fail('invalid-lane-receipt');
    seen.add(l.id);
    const a=l.attempts[0],r=routes.get(l.id);
    if(!hasKeys(a,['handle','model_id','effort','billing','usage','fallback'])||typeof a.handle!=='string'||!ID.test(a.handle)||handles.has(a.handle)||
       !modelId(a.model_id)||!EFFORTS.includes(a.effort)||!['included','paid','unknown'].includes(a.billing)||typeof a.fallback!=='boolean')return fail('invalid-attempt-receipt');
    handles.add(a.handle);
    const n=usageTotal(a.usage);
    if(n===null)return fail('missing-attempt-usage',{lane:l.id});
    total+=n;
    if(a.model_id!==r.resolved_id||a.effort!==r.effort||a.fallback)findings.push({lane:l.id,code:'actual-route-mismatch'});
    if(a.billing!==r.billing||a.billing==='unknown'||(a.billing==='paid'&&!input.request.budget.allow_paid))findings.push({lane:l.id,code:'actual-billing-mismatch'});
    if(n>r.estimated_tokens)findings.push({lane:l.id,code:'lane-estimate-exceeded'});
    if(l.outcome!=='accepted')findings.push({lane:l.id,code:'outcome-not-accepted'});
  }
  if(lead>proposed.lead_estimated_tokens)findings.push({code:'lead-estimate-exceeded'});
  if(total>input.request.budget.max_estimated_tokens)findings.push({code:'total-estimate-budget-exceeded'});
  return {status:findings.length?'routing-review-required':'routing-reconciled',
    routing_sha256:proposed.routing_sha256,reported_total_tokens:total,reported_lead_tokens:lead,
    estimated_tokens:proposed.estimated_tokens,findings,receipt_basis:'caller-supplied',receipt_authenticated:false,
    savings_verified:false,acceptance_verified:false,dispatch_authorized:false,checks_deferred:0};
}

// A fixed, paired pilot, not an independent measurement or a statistical claim.
// The operator must freeze the protocol before running either arm and retain every attempt.
const hexDigest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export function planRoutingTrial(t){
  if(!hasKeys(t,['schema','candidate_revision','host_version','protocol_sha256','environment_sha256','baseline_config_sha256','adaptive_config_sha256','fixtures'])||
     t.schema!==1||typeof t.candidate_revision!=='string'||!SHA.test(t.candidate_revision)||!modelId(t.host_version)||
     ![t.protocol_sha256,t.environment_sha256,t.baseline_config_sha256,t.adaptive_config_sha256].every(hexDigest)||
     t.baseline_config_sha256===t.adaptive_config_sha256||
     !Array.isArray(t.fixtures)||t.fixtures.length<1||t.fixtures.length>16)return fail('invalid-trial-plan');
  const ids=new Set();
  for(const x of t.fixtures){
    if(!hasKeys(x,['id','base_revision','task_sha256','acceptance_sha256','criteria'])||
       typeof x.id!=='string'||!ID.test(x.id)||ids.has(x.id)||typeof x.base_revision!=='string'||!SHA.test(x.base_revision)||
       !hexDigest(x.task_sha256)||!hexDigest(x.acceptance_sha256)||!Array.isArray(x.criteria)||x.criteria.length<1||x.criteria.length>32||
       x.criteria.some(c=>typeof c!=='string'||!ID.test(c))||new Set(x.criteria).size!==x.criteria.length)return fail('invalid-trial-fixture');
    ids.add(x.id);
  }
  return {status:'trial-planned',trial_sha256:digest(canonicalValue(t)),pairs:t.fixtures.length,
    preregistration_verified:false,dispatch_authorized:false,savings_verified:false};
}
export function compareRoutingTrial(input){
  if(!hasKeys(input,['schema','trial','trial_sha256','pairs'])||input.schema!==1)return fail('invalid-trial-receipt');
  const p=planRoutingTrial(input.trial);
  if(p.status!=='trial-planned')return fail('invalid-trial-plan');
  if(input.trial_sha256!==p.trial_sha256)return fail('trial-digest-mismatch');
  if(!Array.isArray(input.pairs)||input.pairs.length!==p.pairs)return fail('trial-pair-coverage');
  const fixtures=new Map(input.trial.fixtures.map(x=>[x.id,x]));
  const seen=new Set(),runIds=new Set(),runDigests=new Set(),findings=[],rows=[];
  const totals={baseline:{input:0,output:0,cache_read:0,cache_write:0,tokens:0,elapsed_ms:0,attempts:0,accepted:0},
    adaptive:{input:0,output:0,cache_read:0,cache_write:0,tokens:0,elapsed_ms:0,attempts:0,accepted:0}};
  for(const pair of input.pairs){
    if(!hasKeys(pair,['id','baseline','adaptive'])||!fixtures.has(pair.id)||seen.has(pair.id))return fail('invalid-trial-pair');
    seen.add(pair.id);
    const fixture=fixtures.get(pair.id),row={id:pair.id};
    for(const arm of ['baseline','adaptive']){
      const a=pair[arm], total=totals[arm];
      if(!hasKeys(a,['base_revision','task_sha256','acceptance_sha256','config_sha256','environment_sha256','outcome','elapsed_ms','checks','runs'])||
         a.base_revision!==fixture.base_revision||a.task_sha256!==fixture.task_sha256||a.acceptance_sha256!==fixture.acceptance_sha256||
         a.config_sha256!==input.trial[arm+'_config_sha256']||a.environment_sha256!==input.trial.environment_sha256||
         !['accepted','failed','blocked','not-assessed'].includes(a.outcome)||!boundedInt(a.elapsed_ms,1,1000000000)||
         !Array.isArray(a.checks)||a.checks.length!==fixture.criteria.length||!Array.isArray(a.runs)||a.runs.length<1||a.runs.length>64)
        return fail('trial-arm-mismatch',{pair:pair.id,arm});
      const checkIds=new Set(),expected=new Set(fixture.criteria);
      let allPassed=true, fallback=false, count=0;
      for(const c of a.checks){
        if(!hasKeys(c,['id','status','evidence_sha256'])||!expected.has(c.id)||checkIds.has(c.id)||
           !['pass','fail','missing'].includes(c.status)||(c.status==='missing'?c.evidence_sha256!==null:!hexDigest(c.evidence_sha256)))
          return fail('invalid-trial-check',{pair:pair.id,arm});
        checkIds.add(c.id);if(c.status!=='pass')allPassed=false;
      }
      const roles=new Set();
      for(const run of a.runs){
        if(!hasKeys(run,['id','role','receipt_sha256','model_id','effort','billing','fallback','usage'])||
           typeof run.id!=='string'||!ID.test(run.id)||runIds.has(run.id)||!hexDigest(run.receipt_sha256)||runDigests.has(run.receipt_sha256)||
           !['lead','execution','review','integration'].includes(run.role)||!modelId(run.model_id)||!EFFORTS.includes(run.effort)||
           !['included','paid','unknown'].includes(run.billing)||typeof run.fallback!=='boolean')
          return fail('invalid-or-reused-trial-run',{pair:pair.id,arm});
        const n=usageTotal(run.usage);
        if(n===null)return fail('missing-trial-usage',{pair:pair.id,arm});
        runIds.add(run.id);runDigests.add(run.receipt_sha256);roles.add(run.role);
        if(run.fallback||run.billing==='unknown')fallback=true;
        count+=n;for(const k of counters)total[k]+=run.usage[k];
      }
      if(!roles.has('lead')||!roles.has('execution'))return fail('missing-trial-overhead-or-execution',{pair:pair.id,arm});
      if(a.outcome==='accepted'&&!allPassed)return fail('contradictory-trial-acceptance',{pair:pair.id,arm});
      const accepted=a.outcome==='accepted'&&allPassed;
      if(!accepted)findings.push({pair:pair.id,arm,code:'outcome-not-accepted'});
      if(fallback)findings.push({pair:pair.id,arm,code:'fallback-or-unknown-billing'});
      total.tokens+=count;total.elapsed_ms+=a.elapsed_ms;total.attempts+=a.runs.length;total.accepted+=accepted?1:0;
      row[arm]={reported_tokens:count,reported_elapsed_ms:a.elapsed_ms,reported_attempts:a.runs.length,reported_accepted:accepted};
    }
    rows.push(row);
  }
  const comparable=findings.length===0;
  return {status:comparable?'trial-reconciled':'trial-review-required',trial_sha256:p.trial_sha256,
    pairs:rows.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0),totals,findings,
    reported_token_delta:comparable?totals.baseline.tokens-totals.adaptive.tokens:null,
    reported_token_reduction_pct:comparable?Math.round(10000*(1-totals.adaptive.tokens/totals.baseline.tokens))/100:null,
    measurement_basis:'caller-supplied-paired-pilot',comparison_basis:'raw-token-volume-only',price_equivalent_assessed:false,receipt_authenticated:false,preregistration_verified:false,
    acceptance_verified:false,savings_verified:false,financial_savings_verified:false,dispatch_authorized:false};
}

// Pure plan objective selection. Inputs are assertions, never authorization or enforced limits.
export function selectDeliveryObjective(input){
  const keys=(o,ks)=>o!==null&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
  const hex=x=>typeof x==="string"&&/^[0-9a-f]{64}$/.test(x);
  const id=x=>typeof x==="string"&&/^[a-z][a-z0-9-]{0,63}$/.test(x);
  const int=(x,min)=>Number.isSafeInteger(x)&&x>=min&&x<=1000000000000;
  const metric=(x,min)=>x===null||int(x,min);
  const flags={authority_verified:false,qualification_verified:false,estimate_verified:false,dispatch_authorized:false,financial_cap_enforced:false,deadline_guaranteed:false,savings_verified:false,checks_deferred:0};
  const invalid=code=>({status:"objective-invalid",code,...flags});
  if(!keys(input,["schema","objective","price_basis","scope_sha256","acceptance_sha256","environment_sha256","authority_ref","limits","alternatives"])||input.schema!==1||
    !["cost","speed","pareto"].includes(input.objective)||!["api-list-equivalent","actual-charge-estimate"].includes(input.price_basis)||
    ![input.scope_sha256,input.acceptance_sha256,input.environment_sha256].every(hex)||
    typeof input.authority_ref!=="string"||!input.authority_ref.trim()||input.authority_ref.length>256||
    !keys(input.limits,["max_estimated_cost_microusd","max_estimated_elapsed_ms"])||
    !metric(input.limits.max_estimated_cost_microusd,0)||!metric(input.limits.max_estimated_elapsed_ms,1)||
    !Array.isArray(input.alternatives)||input.alternatives.length<1||input.alternatives.length>32)return invalid("invalid-objective-input");
  const seen=new Set(),plans=new Set(),eligible=[],excluded=[];
  const fields=["id","plan_sha256","scope_sha256","acceptance_sha256","environment_sha256","qualification","qualification_sha256","estimate_sha256","price_basis","estimated_cost_microusd","estimated_elapsed_ms","complete_plan_estimate","billing"];
  for(const a of input.alternatives){
    if(!keys(a,fields)||!id(a.id)||seen.has(a.id)||!hex(a.plan_sha256)||plans.has(a.plan_sha256)||
      ![a.scope_sha256,a.acceptance_sha256,a.environment_sha256].every(hex)||
      !["admitted","screened","failed","not-assessed"].includes(a.qualification)||
      !(a.qualification_sha256===null||hex(a.qualification_sha256))||!(a.estimate_sha256===null||hex(a.estimate_sha256))||
      !["api-list-equivalent","actual-charge-estimate"].includes(a.price_basis)||
      !metric(a.estimated_cost_microusd,0)||!metric(a.estimated_elapsed_ms,1)||typeof a.complete_plan_estimate!=="boolean"||
      !["included","paid","unknown"].includes(a.billing))return invalid("invalid-or-duplicate-alternative");
    seen.add(a.id);plans.add(a.plan_sha256);
    const reasons=[];
    if(a.scope_sha256!==input.scope_sha256||a.acceptance_sha256!==input.acceptance_sha256||a.environment_sha256!==input.environment_sha256)reasons.push("incomparable-obligations-or-environment");
    if(a.qualification!=="admitted"||!a.qualification_sha256)reasons.push("not-admitted");
    if(!a.estimate_sha256||!a.complete_plan_estimate||a.estimated_cost_microusd===null||a.estimated_elapsed_ms===null)reasons.push("incomplete-estimate");
    if(a.price_basis!==input.price_basis)reasons.push("incomparable-price-basis");
    if(a.billing==="unknown")reasons.push("unknown-billing");
    // Objective selection cannot establish authorization for a paid route.
    if(a.billing==="paid")reasons.push("paid-route-requires-separate-authorization");
    if(input.limits.max_estimated_cost_microusd!==null&&a.estimated_cost_microusd!==null&&a.estimated_cost_microusd>input.limits.max_estimated_cost_microusd)reasons.push("estimated-cost-limit");
    if(input.limits.max_estimated_elapsed_ms!==null&&a.estimated_elapsed_ms!==null&&a.estimated_elapsed_ms>input.limits.max_estimated_elapsed_ms)reasons.push("estimated-time-limit");
    if(reasons.length)excluded.push({id:a.id,reasons});else eligible.push({id:a.id,plan_sha256:a.plan_sha256,estimated_cost_microusd:a.estimated_cost_microusd,estimated_elapsed_ms:a.estimated_elapsed_ms});
  }
  const lex=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
  const cost=(a,b)=>a.estimated_cost_microusd-b.estimated_cost_microusd||a.estimated_elapsed_ms-b.estimated_elapsed_ms||lex(a,b);
  const speed=(a,b)=>a.estimated_elapsed_ms-b.estimated_elapsed_ms||a.estimated_cost_microusd-b.estimated_cost_microusd||lex(a,b);
  const dominates=(a,b)=>a.estimated_cost_microusd<=b.estimated_cost_microusd&&a.estimated_elapsed_ms<=b.estimated_elapsed_ms&&(a.estimated_cost_microusd<b.estimated_cost_microusd||a.estimated_elapsed_ms<b.estimated_elapsed_ms);
  const frontier=eligible.filter(b=>!eligible.some(a=>dominates(a,b))).sort(cost);
  return {status:!frontier.length?"objective-blocked":input.objective==="pareto"?"objective-choice-required":"objective-proposed",objective:input.objective,price_basis:input.price_basis,
    selected:!frontier.length||input.objective==="pareto"?null:[...frontier].sort(input.objective==="speed"?speed:cost)[0],frontier,excluded:excluded.sort(lex),
    comparison_basis:"caller-supplied-complete-plan-estimates",...flags};
}

async function main() {
  const args=process.argv.slice(2);
  // Direct argument mode avoids scratch-file writes, pipes and shell redirection.
  // Same read-only point-in-time verifier; no new authority or execution path.
  if(args[0]==='--worktree-args'){
    const result=args.length===4?verifyWorktree({primary_root:args[1],lane_root:args[2],expected_head:args[3]}):fail('invalid-command');
    console.log(JSON.stringify(result));
    if(result.status!=='worktree-observed')process.exitCode=2;
    return;
  }
  const chunks=[]; let size=0;
  for await(const chunk of process.stdin) {
    size+=chunk.length;
    if(size>MAX_BYTES){console.log(JSON.stringify(fail('oversized-input')));process.exitCode=2;return;}
    chunks.push(chunk);
  }
  let result;
  try {
    const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    result=args.length===0?preflight(input):args.length===1&&args[0]==='--worktree'?verifyWorktree(input):args.length===1&&args[0]==='--route'?routeAgents(input):args.length===1&&args[0]==='--reconcile-routing'?reconcileRouting(input):args.length===1&&args[0]==='--plan-trial'?planRoutingTrial(input):args.length===1&&args[0]==='--compare-trial'?compareRoutingTrial(input):args.length===1&&args[0]==='--select-objective'?selectDeliveryObjective(input):fail('invalid-command');
  }
  catch {result=fail('malformed-input');}
  console.log(JSON.stringify(result));
  if(!['structurally-valid','worktree-observed','routing-proposed','routing-reconciled','trial-planned','trial-reconciled','objective-proposed','objective-choice-required'].includes(result.status))process.exitCode=2;
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  main().catch(()=>{console.log(JSON.stringify(fail('input-unavailable')));process.exitCode=2;});
}
