import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { preflight } from './delivery-preflight.mjs';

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
