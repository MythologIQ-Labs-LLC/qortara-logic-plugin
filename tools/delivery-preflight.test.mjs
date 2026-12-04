import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { preflight, verifyWorktree, routeAgents, reconcileRouting, planRoutingTrial, compareRoutingTrial, selectDeliveryObjective } from './delivery-preflight.mjs';

const lane=(id,paths,depends_on=[])=>({id,paths,depends_on,checks:['targeted check']});
const sample=()=>({schema:1,mode:'standard',base_revision:'a'.repeat(40),profile_ref:null,authority_ref:'owner decision',
  lanes:[lane('a',['src/a.js']),lane('b',['src/b.js']),lane('c',['src/a.js'],['a','b'])]});

test('preflight produces deterministic dependency waves without granting authority',()=>{
  const p=sample();
  assert.deepEqual(preflight(p),{status:'structurally-valid',base_revision:p.base_revision,mode:'standard',dependency_waves:[['a','b'],['c']],authority_verified:false,profile_verified:false,dispatch_authorized:false,checks_deferred:0});
  p.lanes.reverse();assert.deepEqual(preflight(p).dependency_waves,[['a','b'],['c']]);
  p.mode='accelerated';assert.equal(preflight(p).code,'invalid-plan');p.profile_ref='explicit owner profile';
  assert.equal(preflight(p).checks_deferred,0);
  p.authority_ref='';assert.equal(preflight(p).code,'invalid-plan');
});
test('invalid revision, schema, unknown fields and missing checks fail',()=>{
  for(const sha of ['main','abc123','A'.repeat(40),null])assert.equal(preflight({...sample(),base_revision:sha}).code,'invalid-plan');
  assert.equal(preflight({...sample(),execute:true}).code,'invalid-plan');
  const p=sample();p.lanes[0].checks=[];assert.equal(preflight(p).code,'invalid-lane');
  p.lanes[0].checks=['test'];p.lanes[0].command='do something';assert.equal(preflight(p).code,'invalid-lane');
});
test('cycles, duplicate IDs, unknown dependencies and overlapping unordered lanes fail',()=>{
  const p=sample();p.lanes[0].depends_on=['c'];assert.equal(preflight(p).code,'dependency-cycle');
  p.lanes[0].depends_on=['missing'];assert.equal(preflight(p).code,'invalid-dependency');
  p.lanes[0].depends_on=['a'];assert.equal(preflight(p).code,'invalid-dependency');
  p.lanes[0].depends_on=[];p.lanes[1].id='a';assert.equal(preflight(p).code,'invalid-lane');
  p.lanes[1].id='b';p.lanes[1].paths=['SRC/A.JS'];assert.deepEqual(preflight(p),{status:'invalid',code:'unordered-scope-conflict',lanes:['a','b']});
  p.lanes[1].paths=['src'];assert.equal(preflight(p).code,'unordered-scope-conflict');
  p.lanes[1].depends_on=['a'];assert.equal(preflight(p).status,'structurally-valid');
});
test('conflict requires explicit transitive ordering, not incidental wave position',()=>{
  const p=sample();p.lanes=[lane('a',['x']),lane('b',['y']),lane('c',['x'],['b'])];
  assert.equal(preflight(p).code,'unordered-scope-conflict');
  p.lanes[1].depends_on=['a'];assert.deepEqual(preflight(p).dependency_waves,[['a'],['b'],['c']]);
});
test('portable path inputs reject aliases and ambiguous scope',()=>{
  for(const pth of ['../x','/x','C:/x','a\\b','a//b','a/./b','a/.git/x','a/CON.txt','a/NUL','a.','a:b','a/*','a/~1','a/å','a/']){
    const p=sample();p.lanes[0].paths=[pth];assert.equal(preflight(p).code,'invalid-path-scope',pth);
  }
  const p=sample();p.lanes[0].paths=['a','A'];assert.equal(preflight(p).code,'invalid-path-scope');
  p.lanes[0].paths=['a','a/b'];assert.equal(preflight(p).code,'redundant-path-scope');
});
test('CLI bounds input and never echoes authority or check text',()=>{
  const script=fileURLToPath(new URL('./delivery-preflight.mjs',import.meta.url));
  const run=input=>spawnSync(process.execPath,[script],{input,encoding:'utf8',timeout:4000});
  const p=sample();p.authority_ref='SECRET_CANARY';p.lanes[0].checks=['PRIVATE_CANARY'];
  const ok=run(JSON.stringify(p));assert.equal(ok.status,0);assert.doesNotMatch(ok.stdout,/CANARY/);
  for(const input of ['{','x'.repeat(270000)]){
    const r=run(input);assert.equal(r.status,2);assert.equal(JSON.parse(r.stdout).status,'invalid');
  }
});
test('native isolated implementer and explicit host command are shipped',async()=>{
  const read=rel=>readFile(new URL('../'+rel,import.meta.url),'utf8');
  assert.match(await read('agents/delivery-implementer.md'),/^isolation: worktree\r?$/m);
  assert.match(await read('agents/delivery-implementer.md'),/actual HEAD/);
  assert.match(await read('commands/parallel-delivery.md'),/delivery-preflight\.mjs/);
  assert.match(await read('commands/parallel-delivery.md'),/structural preflight is not authority/);
});

test('actual Git worktree custody rejects parent fallback, stale HEAD and unrelated repositories',()=>{
  const dir=mkdtempSync(path.join(os.tmpdir(),'qortara-lane-'));
  const primary=path.join(dir,'primary with spaces'), lane=path.join(primary,'.claude','worktrees','lane'), other=path.join(dir,'other');
  const g=(cwd,...args)=>{
    const result=spawnSync('git',['-C',cwd,...args],{encoding:'utf8',timeout:10000});
    assert.equal(result.status,0,result.stderr);return result.stdout.trim();
  };
  try{
    mkdirSync(primary);g(primary,'init');g(primary,'-c','user.name=Test','-c','user.email=test@example.invalid','commit','--allow-empty','-m','base');
    const head=g(primary,'rev-parse','HEAD');
    mkdirSync(path.dirname(lane),{recursive:true});g(primary,'worktree','add','--detach',lane,head);
    const input={primary_root:primary,lane_root:lane,expected_head:head};
    assert.equal(verifyWorktree(input).status,'worktree-observed');
    const script=fileURLToPath(new URL('./delivery-preflight.mjs',import.meta.url));
    const direct=(...args)=>spawnSync(process.execPath,[script,'--worktree-args',...args],{stdio:['ignore','pipe','pipe'],encoding:'utf8',timeout:10000});
    const live=direct(primary,lane,head);assert.equal(live.status,0);assert.deepEqual(JSON.parse(live.stdout),verifyWorktree(input));
    for(const [args,code] of [[[primary,lane,'0'.repeat(40)],'lane-head-mismatch'],[[primary,primary,head],'primary-is-not-lane'],[[primary,'relative',head],'invalid-worktree-request'],[[primary,lane],'invalid-command'],[[primary,lane,head,'extra'],'invalid-command']]){
      const out=direct(...args);assert.equal(out.status,2);assert.equal(JSON.parse(out.stdout).code,code);assert.ok(!out.stdout.includes(primary));
    }
    assert.equal(verifyWorktree({...input,expected_head:'0'.repeat(40)}).code,'lane-head-mismatch');
    assert.equal(verifyWorktree({...input,lane_root:primary}).code,'primary-is-not-lane');
    mkdirSync(other);g(other,'init');g(other,'-c','user.name=Test','-c','user.email=test@example.invalid','commit','--allow-empty','-m','base');
    assert.equal(verifyWorktree({...input,lane_root:other}).code,'repository-mismatch');
    g(primary,'worktree','remove',lane);
    mkdirSync(lane,{recursive:true});
    // Reproduce D5: the abandoned directory inherits the parent's exact HEAD.
    assert.equal(g(lane,'rev-parse','HEAD'),head);
    assert.equal(verifyWorktree(input).code,'lane-root-mismatch');
    assert.equal(verifyWorktree({...input,lane_root:'relative'}).code,'invalid-worktree-request');
    const stale=direct(primary,lane,head);assert.equal(stale.status,2);assert.equal(JSON.parse(stale.stdout).code,'lane-root-mismatch');
    const output=spawnSync(process.execPath,[script,'--worktree'],{input:JSON.stringify(input),encoding:'utf8',timeout:10000});
    assert.equal(output.status,2);assert.equal(JSON.parse(output.stdout).code,'lane-root-mismatch');
  }finally{rmSync(dir,{recursive:true,force:true});}
});


test('native lane instructions preserve explicit local-only authorization boundary',async()=>{
  const read=rel=>readFile(new URL('../'+rel,import.meta.url),'utf8');
  for(const role of ['delivery-planner','delivery-implementer','evidence-reviewer']){
    const text=await read('agents/'+role+'.md');
    assert.match(text,/no-hosted-calls or local-only instruction before discovery/);
    assert.match(text,/Do not call qortara_capabilities/);
    assert.match(text,/NOT_EVALUATED/);
    assert.match(text,/stop any dependent work/);
  }
  const command=await read('commands/parallel-delivery.md');
  assert.match(command,/pass that restriction explicitly to every lane/);
  assert.match(command,/hard no-network guarantee/);
  assert.match(command,/NOT_EVALUATED and block dependent work/);
  assert.match(await read('references/claude-native.md'),/source-tested, but has not been exercised by the host/);
});


const routeInput=()=>{
  const p=sample();
  return {schema:1,plan:p,budget:{authority_ref:'owner budget',max_agents:3,max_parallel:1,max_estimated_tokens:3200,lead_estimated_tokens:200,allow_paid:false,allow_fable:false},
    models:['haiku','sonnet','opus','fable'].map(alias=>({alias,resolved_id:'claude-'+alias+'-test',efforts:['low','medium','high'],billing:'included'})),
    assignments:[
      {id:'a',kind:'mechanical',risk:'routine',clarity:'specified',exceptional:false,estimated_tokens:500},
      {id:'b',kind:'implementation',risk:'routine',clarity:'bounded',exceptional:false,estimated_tokens:1000},
      {id:'c',kind:'review',risk:'routine',clarity:'specified',exceptional:false,estimated_tokens:1500}
    ]};
};
test('model-aware routing keeps mechanical execution inexpensive and review strong',()=>{
  const x=routeInput(), out=routeAgents(x);
  assert.equal(out.status,'routing-proposed');
  assert.deepEqual(out.routes.map(r=>[r.lane,r.model,r.effort]),[['a','haiku','low'],['b','sonnet','medium'],['c','opus','high']]);
  assert.deepEqual(out.dependency_batches,[[['a'],['b']],[['c']]]);
  assert.equal(out.estimated_tokens,3200);
  assert.equal(out.actual_usage,null);
  assert.equal(out.dispatch_authorized,false);
  assert.equal(out.checks_deferred,0);
  assert.equal(out.host_availability_verified,false);
  x.assignments.reverse();assert.deepEqual(routeAgents(x),out);
});
test('critical or ambiguous work cannot route to mechanical low effort',()=>{
  const x=routeInput();
  x.assignments[0].risk='critical';assert.equal(routeAgents(x).routes[0].model,'opus');
  x.assignments[0].risk='routine';x.assignments[0].clarity='ambiguous';
  assert.equal(routeAgents(x).routes[0].model,'opus');
  x.assignments[0].clarity='bounded';assert.equal(routeAgents(x).routes[0].model,'sonnet');
  x.assignments[0].risk='elevated';assert.equal(routeAgents(x).routes[0].effort,'high');
});
test('fable, unsupported effort and unknown or paid billing fail closed',()=>{
  const x=routeInput();x.assignments[0].kind='investigation';x.assignments[0].clarity='ambiguous';x.assignments[0].exceptional=true;
  assert.equal(routeAgents(x).code,'fable-not-authorized');
  x.budget.allow_fable=true;x.models[3].billing='paid';assert.equal(routeAgents(x).code,'billing-not-authorized');
  x.budget.allow_paid=true;assert.equal(routeAgents(x).routes[0].model,'fable');
  x.models[3].billing='unknown';assert.equal(routeAgents(x).code,'billing-not-authorized');
  x.models[3].billing='included';x.models[3].efforts=['low'];assert.equal(routeAgents(x).code,'required-route-unavailable');
  x.models[3].efforts=['high'];x.assignments[0].kind='mechanical';assert.equal(routeAgents(x).code,'invalid-exceptional-route');
});
test('routing rejects missing assignments, oversubscribed budgets, conflicts and invalid estimates',()=>{
  const x=routeInput();x.assignments.pop();assert.equal(routeAgents(x).code,'assignment-coverage');
  x.assignments=routeInput().assignments;x.budget.max_estimated_tokens=3199;assert.equal(routeAgents(x).code,'estimated-token-budget-exceeded');
  x.budget=routeInput().budget;x.budget.max_agents=2;assert.equal(routeAgents(x).code,'agent-budget-exceeded');
  x.budget=routeInput().budget;x.assignments[0].estimated_tokens=NaN;assert.equal(routeAgents(x).code,'invalid-assignment');
  x.assignments=routeInput().assignments;x.plan.lanes[1].paths=['src/a.js'];assert.equal(routeAgents(x).code,'invalid-routing-plan');
});
test('ten simple execution lanes preserve all checks and use bounded concurrency',()=>{
  const x=routeInput();
  x.plan.lanes=Array.from({length:10},(_,i)=>lane('lane-'+i,['docs/file-'+i+'.md']));
  x.assignments=x.plan.lanes.map(l=>({id:l.id,kind:'mechanical',risk:'routine',clarity:'specified',exceptional:false,estimated_tokens:100}));
  x.budget.max_agents=10;x.budget.max_parallel=3;x.budget.max_estimated_tokens=1200;
  const out=routeAgents(x);
  assert.equal(out.status,'routing-proposed');assert.equal(out.routes.length,10);
  assert.ok(out.routes.every(r=>r.model==='haiku'&&r.effort==='low'));
  assert.deepEqual(out.dependency_batches[0].map(b=>b.length),[3,3,3,1]);assert.equal(out.checks_deferred,0);
  assert.equal(out.estimated_tokens,1200);
});
test('routing CLI returns proposals without exposing owner references or task content',()=>{
  const x=routeInput();x.budget.authority_ref='SECRET_CANARY';x.plan.lanes[0].checks=['PRIVATE_CANARY'];
  const script=fileURLToPath(new URL('./delivery-preflight.mjs',import.meta.url));
  const result=spawnSync(process.execPath,[script,'--route'],{input:JSON.stringify(x),encoding:'utf8',timeout:4000});
  assert.equal(result.status,0);assert.equal(JSON.parse(result.stdout).status,'routing-proposed');assert.doesNotMatch(result.stdout,/CANARY/);
});


const usage=n=>({input:n,output:0,cache_read:0,cache_write:0});
const receipt=()=>{
  const request=routeInput(), p=routeAgents(request);
  return {schema:1,request,routing_sha256:p.routing_sha256,lead_usage:usage(100),lanes:p.routes.map(r=>({
    id:r.lane,outcome:'accepted',attempts:[{handle:'run-'+r.lane,model_id:r.resolved_id,effort:r.effort,billing:r.billing,usage:usage(100),fallback:false}]
  }))};
};
test('routing receipts bind exact proposed scope, budget, model IDs and reported usage',()=>{
  const x=receipt(), result=reconcileRouting(x);
  assert.equal(result.status,'routing-reconciled');
  assert.equal(result.reported_total_tokens,400);
  assert.equal(result.savings_verified,false);assert.equal(result.acceptance_verified,false);
  assert.equal(result.receipt_authenticated,false);
  x.request.plan.lanes[0].checks=['changed check'];
  assert.equal(reconcileRouting(x).code,'routing-digest-mismatch');
});
test('host fallback, effort overrides, billing mismatch and overruns cannot pass reconciliation',()=>{
  const x=receipt();
  x.lanes[0].attempts[0].model_id='different-model';
  x.lanes[1].attempts[0].effort='low';
  x.lanes[2].attempts[0].fallback=true;
  x.lanes[2].attempts[0].billing='paid';
  x.lanes[0].attempts[0].usage={input:1000,output:1000,cache_read:1000,cache_write:1000};
  x.lead_usage=usage(300);
  const r=reconcileRouting(x);
  assert.equal(r.status,'routing-review-required');
  for(const code of ['actual-route-mismatch','actual-billing-mismatch','lane-estimate-exceeded','lead-estimate-exceeded','total-estimate-budget-exceeded'])assert.ok(r.findings.some(f=>f.code===code),code);
  assert.equal(r.reported_total_tokens,4500);
});
test('missing usage, duplicate handles, automatic retries and incomplete outcomes fail closed',()=>{
  const x=receipt();
  x.lead_usage=usage(0);assert.equal(reconcileRouting(x).code,'missing-lead-usage');
  x.lead_usage=usage(100);x.lanes[0].attempts[0].usage=usage(0);assert.equal(reconcileRouting(x).code,'missing-attempt-usage');
  x.lanes[0].attempts[0].usage=usage(100);x.lanes[1].attempts[0].handle=x.lanes[0].attempts[0].handle;
  assert.equal(reconcileRouting(x).code,'invalid-attempt-receipt');
  x.lanes[1].attempts[0].handle='run-b';x.lanes[0].attempts.push({...x.lanes[0].attempts[0],handle:'retry-a'});
  assert.equal(reconcileRouting(x).code,'invalid-lane-receipt');
  x.lanes[0].attempts.pop();x.lanes[0].outcome='blocked';
  assert.equal(reconcileRouting(x).status,'routing-review-required');
  x.lanes.pop();assert.equal(reconcileRouting(x).code,'receipt-coverage');
});
test('receipt CLI does not print raw run handles or task content',()=>{
  const x=receipt();x.lanes[0].attempts[0].handle='private-canary';
  const script=fileURLToPath(new URL('./delivery-preflight.mjs',import.meta.url));
  const output=spawnSync(process.execPath,[script,'--reconcile-routing'],{input:JSON.stringify(x),encoding:'utf8',timeout:4000});
  assert.equal(output.status,0);assert.equal(JSON.parse(output.stdout).status,'routing-reconciled');
  assert.doesNotMatch(output.stdout,/private-canary/);
});


const hex=n=>n.toString(16).padStart(64,'0');
const pairedTrial=()=>{
  const trial={schema:1,candidate_revision:'c'.repeat(40),host_version:'2.1.332',protocol_sha256:hex(1),environment_sha256:hex(2),baseline_config_sha256:hex(3),adaptive_config_sha256:hex(4),
    fixtures:[{id:'mechanical',base_revision:'a'.repeat(40),task_sha256:hex(5),acceptance_sha256:hex(6),criteria:['exact-output','required-review']},
      {id:'mixed',base_revision:'b'.repeat(40),task_sha256:hex(7),acceptance_sha256:hex(8),criteria:['regression','negative-control']}]};
  let n=10;
  const pairs=trial.fixtures.map(fixture=>{
    const pair={id:fixture.id};
    for(const arm of ['baseline','adaptive']){
      const makeRun=(role,tokens)=>{const id='run-'+n++;return {id,role,receipt_sha256:hex(n),model_id:'claude-test',effort:'medium',billing:'included',fallback:false,usage:usage(tokens)};};
      pair[arm]={base_revision:fixture.base_revision,task_sha256:fixture.task_sha256,acceptance_sha256:fixture.acceptance_sha256,config_sha256:trial[arm+'_config_sha256'],environment_sha256:trial.environment_sha256,
        outcome:'accepted',elapsed_ms:1000,checks:fixture.criteria.map(id=>({id,status:'pass',evidence_sha256:hex(n++)})),
        runs:[makeRun('lead',100),makeRun('execution',arm==='baseline'?900:400),makeRun('review',100)]};
    }
    return pair;
  });
  return {schema:1,trial,trial_sha256:planRoutingTrial(trial).trial_sha256,pairs};
};
test('paired pilot counts all attempts and overhead and never verifies a savings claim',()=>{
  const x=pairedTrial();
  const retry=structuredClone(x.pairs[0].adaptive.runs[1]);retry.id='retry-extra';retry.receipt_sha256=hex(999);retry.usage=usage(200);
  x.pairs[0].adaptive.runs.push(retry);
  const result=compareRoutingTrial(x);
  assert.equal(result.status,'trial-reconciled');
  assert.equal(result.totals.baseline.tokens,2200);
  assert.equal(result.totals.adaptive.tokens,1400);
  assert.equal(result.totals.adaptive.attempts,7);
  assert.equal(result.reported_token_delta,800);assert.equal(result.reported_token_reduction_pct,36.36);
  assert.equal(result.comparison_basis,'raw-token-volume-only');assert.equal(result.price_equivalent_assessed,false);
  for(const key of ['savings_verified','financial_savings_verified','acceptance_verified','receipt_authenticated','preregistration_verified','dispatch_authorized'])assert.equal(result[key],false);
});
test('paired pilot refuses cherry-picked cases, changed criteria and reused run evidence',()=>{
  const x=pairedTrial();x.pairs.pop();assert.equal(compareRoutingTrial(x).code,'trial-pair-coverage');
  const y=pairedTrial();y.trial.fixtures[0].criteria.pop();assert.equal(compareRoutingTrial(y).code,'trial-digest-mismatch');
  const z=pairedTrial();z.pairs[0].adaptive.runs[0].receipt_sha256=z.pairs[0].baseline.runs[0].receipt_sha256;
  assert.equal(compareRoutingTrial(z).code,'invalid-or-reused-trial-run');
  const a=pairedTrial();a.pairs[0].adaptive.config_sha256=a.trial.baseline_config_sha256;
  assert.equal(compareRoutingTrial(a).code,'trial-arm-mismatch');
});
test('paired pilot does not count failed quality, missing checks or fallback as savings',()=>{
  const x=pairedTrial();x.pairs[0].adaptive.checks[0].status='fail';
  assert.equal(compareRoutingTrial(x).code,'contradictory-trial-acceptance');
  x.pairs[0].adaptive.outcome='failed';const failed=compareRoutingTrial(x);
  assert.equal(failed.status,'trial-review-required');assert.equal(failed.reported_token_delta,null);
  assert.equal(failed.totals.adaptive.accepted,1);assert.equal(failed.totals.adaptive.tokens,1200);
  const y=pairedTrial();y.pairs[0].baseline.runs[0].fallback=true;
  assert.equal(compareRoutingTrial(y).reported_token_reduction_pct,null);
  const z=pairedTrial();z.pairs[0].baseline.runs.shift();
  assert.equal(compareRoutingTrial(z).code,'missing-trial-overhead-or-execution');
  const a=pairedTrial();a.pairs[0].adaptive.checks.pop();
  assert.equal(compareRoutingTrial(a).code,'trial-arm-mismatch');
});
test('trial CLI preserves private run identifiers and blocks unknown usage',()=>{
  const x=pairedTrial(),script=fileURLToPath(new URL('./delivery-preflight.mjs',import.meta.url));
  x.pairs[0].baseline.runs[0].id='private-canary';
  const run=(mode,body)=>spawnSync(process.execPath,[script,mode],{input:JSON.stringify(body),encoding:'utf8',timeout:5000});
  const plan=run('--plan-trial',x.trial);assert.equal(plan.status,0);assert.equal(JSON.parse(plan.stdout).trial_sha256,x.trial_sha256);
  const ok=run('--compare-trial',x);assert.equal(ok.status,0);assert.doesNotMatch(ok.stdout,/private-canary/);
  x.pairs[0].baseline.runs[0].usage=usage(0);
  const bad=run('--compare-trial',x);assert.equal(bad.status,2);assert.equal(JSON.parse(bad.stdout).code,'missing-trial-usage');
});


test('native write lanes use a single direct command and common fail-closed recovery rules',async()=>{
  const read=rel=>readFile(new URL('../'+rel,import.meta.url),'utf8');
  const implementer=await read('agents/delivery-implementer.md'),command=await read('commands/parallel-delivery.md');
  for(const body of [implementer,command]){
    assert.match(body,/--worktree-args "<absolute-primary-root>" "<absolute-lane-root>" "<full-assigned-checkpoint>"/);
    assert.match(body,/before every|before each/i);
    assert.match(body,/late check/i);
    assert.match(body,/separate/i);
  }
  assert.match(implementer,/no scratch file, pipeline, redirect, heredoc/i);
  assert.match(implementer,/permission denial or declined approval stops the affected lane/i);
  assert.match(command,/same recovery rules to standard and adaptive delivery/);
  assert.match(command,/no automatic retry or alternate tool, shell, agent or encoding/);
  assert.match(command,/continue genuinely independent ready lanes/i);
  assert.match(await read('agents/evidence-reviewer.md'),/chronological custody evidence/);
});


test('custody chronology separates suspected deviations from confirmed unchecked mutations',async()=>{
  const read=rel=>readFile(new URL('../'+rel,import.meta.url),'utf8');
  const command=await read('commands/parallel-delivery.md'),implementer=await read('agents/delivery-implementer.md'),reviewer=await read('agents/evidence-reviewer.md');
  for(const body of [command,implementer]){
    assert.match(body,/own tool call and wait for its successful result before issuing exactly one mutation tool call/);
    assert.match(body,/Never batch a check with a mutation/);
  }
  assert.match(command,/If direct evidence is unavailable, record NOT_ASSESSED/);
  assert.match(command,/redundant batched check is a scheduling deviation/);
  assert.match(command,/no intervening mutation or invalidating event/);
  assert.match(command,/applicable review disposition before integration/);
  assert.match(command,/never broaden permissions/i);
  assert.match(command,/raw token-volume differences only/);
  assert.match(implementer,/CUSTODY_REVIEW_REQUIRED/);
  assert.match(reviewer,/Never credit an in-flight or same-batch check/);
});


// Synthetic complete-plan estimates, not measured model performance.
test('delivery objectives choose different qualified alternatives and expose the frontier',()=>{
 const hex=n=>n.toString(16).padStart(64,"0");const alt=(id,n,cost,time)=>({id,plan_sha256:hex(n),scope_sha256:hex(1),acceptance_sha256:hex(2),environment_sha256:hex(3),qualification:"admitted",qualification_sha256:hex(n+100),estimate_sha256:hex(n+200),price_basis:"api-list-equivalent",estimated_cost_microusd:cost,estimated_elapsed_ms:time,complete_plan_estimate:true,billing:"included"});const sample=()=>({schema:1,objective:"cost",price_basis:"api-list-equivalent",scope_sha256:hex(1),acceptance_sha256:hex(2),environment_sha256:hex(3),authority_ref:"synthetic owner",limits:{max_estimated_cost_microusd:null,max_estimated_elapsed_ms:null},alternatives:[alt("cheap",10,50,200),alt("fast",11,100,100),alt("dominated",12,150,300)]});
 const controls=[];const check=(name,fn)=>{assert.ok(fn(),name);controls.push(name);};
 check("cost",()=>selectDeliveryObjective(sample()).selected.id==="cheap");
 check("speed",()=>selectDeliveryObjective({...sample(),objective:"speed"}).selected.id==="fast");
 check("pareto",()=>(()=>{const x=selectDeliveryObjective({...sample(),objective:"pareto"});return x.selected===null&&x.frontier.length===2&&x.status==="objective-choice-required"})());
 check("time-ceiling",()=>(()=>{const x=sample();x.limits.max_estimated_elapsed_ms=100;return selectDeliveryObjective(x).selected.id==="fast"})());
 check("cost-ceiling",()=>(()=>{const x=sample();x.objective="speed";x.limits.max_estimated_cost_microusd=50;return selectDeliveryObjective(x).selected.id==="cheap"})());
 check("infeasible",()=>(()=>{const x=sample();x.limits.max_estimated_cost_microusd=0;return selectDeliveryObjective(x).status==="objective-blocked"})());
 check("screening",()=>(()=>{const x=sample();x.alternatives[0].qualification="screened";return selectDeliveryObjective(x).selected.id==="fast"})());
 check("mismatched-acceptance",()=>(()=>{const x=sample();x.alternatives[0].acceptance_sha256=hex(999);return selectDeliveryObjective(x).selected.id==="fast"})());
 check("missing-estimate",()=>(()=>{const x=sample();x.alternatives[0].estimated_elapsed_ms=null;return selectDeliveryObjective(x).selected.id==="fast"})());
 check("partial-plan",()=>(()=>{const x=sample();x.alternatives[0].complete_plan_estimate=false;return selectDeliveryObjective(x).selected.id==="fast"})());
 check("unknown-billing",()=>(()=>{const x=sample();x.alternatives[0].billing="unknown";return selectDeliveryObjective(x).selected.id==="fast"})());
 check("paid",()=>(()=>{const x=sample();x.alternatives[0].billing="paid";return selectDeliveryObjective(x).selected.id==="fast"})());
 check("price-basis",()=>(()=>{const x=sample();x.alternatives[0].price_basis="actual-charge-estimate";return selectDeliveryObjective(x).selected.id==="fast"})());
 check("duplicate-plan",()=>(()=>{const x=sample();x.alternatives[1].plan_sha256=x.alternatives[0].plan_sha256;return selectDeliveryObjective(x).status==="objective-invalid"})());
 check("invalid-number",()=>(()=>{const x=sample();x.alternatives[0].estimated_cost_microusd=0.5;return selectDeliveryObjective(x).status==="objective-invalid"})());
 check("zero-charge",()=>(()=>{const x=sample();x.price_basis="actual-charge-estimate";x.alternatives.forEach(a=>{a.price_basis=x.price_basis;a.estimated_cost_microusd=0});return selectDeliveryObjective(x).selected.id==="fast"})());
 check("no-authority",()=>["dispatch_authorized","qualification_verified","authority_verified","estimate_verified","financial_cap_enforced","deadline_guaranteed","savings_verified"].every(k=>selectDeliveryObjective(sample())[k]===false));
 check("order-invariant",()=>(()=>{const x=sample(),a=selectDeliveryObjective(x);x.alternatives.reverse();return JSON.stringify(a)===JSON.stringify(selectDeliveryObjective(x))})());
 assert.equal(controls.length,18);
 const cli=spawnSync(process.execPath,[fileURLToPath(new URL('./delivery-preflight.mjs',import.meta.url)),'--select-objective'],{input:JSON.stringify({...sample(),objective:'speed'}),encoding:'utf8',timeout:5000});
 assert.equal(cli.status,0);assert.equal(JSON.parse(cli.stdout).selected.id,'fast');
});
