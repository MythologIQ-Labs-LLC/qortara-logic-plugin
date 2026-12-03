import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { preflight, verifyWorktree } from './delivery-preflight.mjs';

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
  const primary=path.join(dir,'primary'), lane=path.join(primary,'.claude','worktrees','lane'), other=path.join(dir,'other');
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
    const script=fileURLToPath(new URL('./delivery-preflight.mjs',import.meta.url));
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
