import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { audit, inspectEntries, inspectConfig, inspectInstalledOptions, reconcile } from './release-audit.mjs';

const rev=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('exact committed source inventory is deterministic and does not claim admission',()=>{
  const a=audit(rev),b=audit(rev);
  assert.deepEqual(a,b);
  assert.equal(a.commit,rev);
  assert.equal(a.status,'source-inventory-passed');
  assert.ok([58,83,101,126].includes(a.files.length));
  assert.equal(a.components.hook_registrations,10);
  assert.equal(a.components.mcp_servers,1);
  assert.equal(a.native_host_qualified,false);
  assert.equal(a.portal_validated,false);
  assert.equal(a.publication_authorized,false);
  assert.match(a.inventory_sha256,/^[a-f0-9]{64}$/);
  assert.throws(()=>audit('main'),/full-commit-required/);
});
test('unexpected, missing, duplicate, executable, symlink and oversized entries fail',()=>{
  const base=audit(rev).files.map(f=>({path:f.path,size:f.bytes,sha:f.git_blob,mode:'100644',type:'blob'}));
  assert.doesNotThrow(()=>inspectEntries(base));
  assert.throws(()=>inspectEntries([...base,{...base[0],path:'.env'}]),/unexpected-package-path/);
  assert.throws(()=>inspectEntries(base.slice(1)),/missing-package-path/);
  assert.throws(()=>inspectEntries([...base,base[0]]),/duplicate-package-path/);
  for(const mode of ['100755','120000','160000']){
    assert.throws(()=>inspectEntries([{...base[0],mode},...base.slice(1)]),/nonregular-package-entry/);
  }
  assert.throws(()=>inspectEntries([{...base[0],size:3*1024*1024},...base.slice(1)]),/package-file-size/);
});
test('native manifest, hook and MCP changes need an explicit release review',()=>{
  const mutate=(p,fn)=>file=>{if(file!==p)return read(file);const o=JSON.parse(read(file));fn(o);return JSON.stringify(o);};
  assert.doesNotThrow(()=>inspectConfig(read));
  assert.throws(()=>inspectConfig(mutate('.mcp.json',o=>o.mcpServers.other={type:'http',url:'https://example.invalid'})),/mcp-contract/);
  assert.throws(()=>inspectConfig(mutate('hooks/hooks.json',o=>o.hooks.Stop[0].hooks[0].command='bash')),/hook-contract/);
  assert.throws(()=>inspectConfig(mutate('hooks/hooks.json',o=>o.hooks.Stop[0].hooks[0].args.push('SECRET_CANARY'))),/hook-contract/);
  assert.throws(()=>inspectConfig(mutate('.claude-plugin/plugin.json',o=>o.userConfig.write_review.default='confirm')),/unsafe-option-default/);
  for(const hosts of [[],['api.qortara.com'],['api.qortara.com','auth.qortara.com','example.invalid']])
    assert.throws(()=>inspectConfig(mutate('.claude-plugin/plugin.json',o=>o.network.hosts=hosts)),/network-hosts/);
  assert.throws(()=>inspectConfig(mutate('.claude-plugin/plugin.json',o=>o.mcpServers={})),/unexpected-manifest-fields/);
  assert.throws(()=>inspectConfig(mutate('.claude-plugin/marketplace.json',o=>o.plugins[0].source.repo='different/repo')),/marketplace-source/);
});

test('cross-platform receipts must match the independently recomputed exact candidate',()=>{
  const a=audit(rev), b=structuredClone(a);
  const result=reconcile(rev,[a,b]);
  assert.equal(result.status,'source-inventory-reconciled');
  assert.equal(result.receipt_count,2);
  assert.equal(result.publication_authorized,false);
  assert.throws(()=>reconcile(rev,[a]),/two-platform-receipts-required/);
  assert.throws(()=>reconcile(rev,[a,{...b,commit:'0'.repeat(40)}]),/receipt-commit-mismatch/);
  assert.throws(()=>reconcile(rev,[a,{...b,tree:'0'.repeat(40)}]),/receipt-tree-mismatch/);
  for(const mutate of [
    x=>x.files[0].sha256='0'.repeat(64),
    x=>x.files.pop(),
    x=>x.inventory_sha256='0'.repeat(64),
    x=>x.native_host_qualified=true,
    x=>x.publication_authorized=true
  ]){
    const bad=structuredClone(b);mutate(bad);
    assert.throws(()=>reconcile(rev,[a,bad]),/receipt-content-mismatch/);
    assert.throws(()=>reconcile(rev,[bad,bad]),/receipt-content-mismatch/);
  }
});

// Governance files must remain in the exact tree, including empty journals.
test('required repository governance is preserved in the distribution inventory',()=>{
  const base=audit(rev).files.map(f=>({path:f.path,size:f.bytes,sha:f.git_blob,mode:'100644',type:'blob'}));
  for(const path of [".qortara/.gitignore",".qortara/ledger.jsonl",".qortara/shadow.jsonl","AGENTS.md","ARCHITECTURE_INDEX.md","CLAUDE.md","GEMINI.md","GOVERNANCE.md","docs/README.md","docs/architecture/multi-host-distribution.md"]){
    assert.ok(base.some(f=>f.path===path),path);
    assert.throws(()=>inspectEntries(base.filter(f=>f.path!==path)),/missing-package-path/);
  }
});


// A complete independently reviewed sibling package may coexist with Claude.
const siblingPaths = [
  ".github/workflows/antigravity-plugin.yml",
  "antigravity/README.md",
  "antigravity/agents/qortara-architect.md",
  "antigravity/agents/qortara-governor.md",
  "antigravity/agents/qortara-implementer.md",
  "antigravity/agents/qortara-reconciler.md",
  "antigravity/agents/qortara-reviewer.md",
  "antigravity/agents/qortara-verifier.md",
  "antigravity/assets/qortara-logic.png",
  "antigravity/hooks.json",
  "antigravity/lib/capability-discovery.mjs",
  "antigravity/lib/orchestration-adapter.mjs",
  "antigravity/lib/resource-policy.mjs",
  "antigravity/mcp_config.json",
  "antigravity/plugin.json",
  "antigravity/references/antigravity-capability-matrix.md",
  "antigravity/references/antigravity-orchestration.md",
  "antigravity/references/antigravity-resource-policy.md",
  "antigravity/references/branding.md",
  "antigravity/references/canonical-capability-surface.md",
  "antigravity/references/evaluator-applicability.md",
  "antigravity/references/evaluator-audit-verdict.md",
  "antigravity/references/evaluator-compliance.md",
  "antigravity/references/evaluator-evidence-integrity.md",
  "antigravity/references/evaluator-policy.md",
  "antigravity/references/evaluator-remediation.md",
  "antigravity/references/host-repository-bridge.md",
  "antigravity/references/unified-system.md",
  "antigravity/rules/AGENTS.md",
  "antigravity/scripts/qortara-advisory-hook.mjs",
  "antigravity/scripts/qortara-native-pilot-hook.mjs",
  "antigravity/scripts/qortara-orchestrate.mjs",
  "antigravity/skills/qortara-assure/SKILL.md",
  "antigravity/skills/qortara-deliver/SKILL.md",
  "antigravity/skills/qortara-govern/SKILL.md",
  "antigravity/skills/qortara-improve/SKILL.md",
  "antigravity/skills/qortara-orient/SKILL.md",
  "tests/antigravity/hooks.test.mjs",
  "tests/antigravity/native-pilot-hook.test.mjs",
  "tests/antigravity/non-interference.test.mjs",
  "tests/antigravity/orchestrate-cli.test.mjs",
  "tests/antigravity/orchestration-conformance.test.mjs",
  "tests/antigravity/plugin-manifest.test.mjs"
];
test('Claude and complete Antigravity inventories coexist without waiving required paths',()=>{
  const entries=audit(rev).files.map(f=>({path:f.path,size:f.bytes,sha:f.git_blob,mode:'100644',type:'blob'}));
  const allSiblingPaths=[...siblingPaths,'antigravity/scripts/qortara-native-pilot-hook.mjs','tests/antigravity/native-pilot-hook.test.mjs'];
  const base=entries.filter(f=>!allSiblingPaths.includes(f.path)&&!openaiPaths.includes(f.path));
  const sibling=siblingPaths.map(path=>({path,size:1,sha:'a'.repeat(40),mode:'100644',type:'blob'}));
  const combined=[...base,...sibling];
  assert.equal(base.length,58);
  assert.equal(combined.length,101);
  assert.doesNotThrow(()=>inspectEntries(base));
  assert.doesNotThrow(()=>inspectEntries(combined));
  for(const f of base) {
    assert.throws(()=>inspectEntries(combined.filter(e=>e.path!==f.path)),/missing-package-path/);
  }
  for(const f of sibling) {
    assert.throws(()=>inspectEntries(combined.filter(e=>e.path!==f.path)),/incomplete-antigravity-inventory/);
  }
  assert.throws(()=>inspectEntries([...combined,{...sibling[0],path:'antigravity/unreviewed.mjs'}]),/unexpected-package-path/);
  assert.throws(()=>inspectEntries([...combined,sibling[0]]),/duplicate-package-path/);
  assert.throws(()=>inspectEntries([...base,...sibling.map((f,i)=>i?f:{...f,mode:'120000'})]),/nonregular-package-entry/);
  assert.throws(()=>inspectEntries(combined.map(f=>({...f,size:1024*1024}))),/package-total-size/);
});

// The complete OpenAI submission lane may coexist with Claude and Antigravity; a partial lane may not.
const openaiPaths = [
  ".github/workflows/openai-plugin.yml",
  "openai/.gitattributes",
  "openai/.gitignore",
  "openai/LICENSE",
  "openai/README.md",
  "openai/assets/qortara-canonical-logo.png",
  "openai/mcp.json",
  "openai/plugin.json",
  "openai/references/branding.md",
  "openai/references/canonical-capability-surface.md",
  "openai/references/evaluator-applicability.md",
  "openai/references/evaluator-audit-verdict.md",
  "openai/references/evaluator-compliance.md",
  "openai/references/evaluator-evidence-integrity.md",
  "openai/references/evaluator-policy.md",
  "openai/references/evaluator-remediation.md",
  "openai/references/host-repository-bridge.md",
  "openai/references/unified-system.md",
  "openai/scripts/build-submission.mjs",
  "openai/skills/qortara-assure/SKILL.md",
  "openai/skills/qortara-deliver/SKILL.md",
  "openai/skills/qortara-govern/SKILL.md",
  "openai/skills/qortara-improve/SKILL.md",
  "openai/skills/qortara-orient/SKILL.md",
  "tests/openai/build-submission.test.mjs"
];
test('Claude, Antigravity and complete OpenAI inventories coexist without waiving required paths',()=>{
  const entries=audit(rev).files.map(f=>({path:f.path,size:f.bytes,sha:f.git_blob,mode:'100644',type:'blob'}));
  const base=entries.filter(f=>!siblingPaths.includes(f.path)&&!openaiPaths.includes(f.path));
  const agy=siblingPaths.map(path=>({path,size:1,sha:'a'.repeat(40),mode:'100644',type:'blob'}));
  const openai=openaiPaths.map(path=>({path,size:1,sha:'b'.repeat(40),mode:'100644',type:'blob'}));
  assert.equal(base.length,58);
  assert.equal(openai.length,25);
  assert.doesNotThrow(()=>inspectEntries([...base,...openai]));
  assert.doesNotThrow(()=>inspectEntries([...base,...agy,...openai]));
  const all=[...base,...agy,...openai];
  for(const f of base) assert.throws(()=>inspectEntries(all.filter(e=>e.path!==f.path)),/missing-package-path/);
  for(const f of openai) assert.throws(()=>inspectEntries(all.filter(e=>e.path!==f.path)),/incomplete-openai-inventory/);
  for(const path of ['openai/dist/qortara-logic-public-0.2.1.zip','openai/.app.json','openai/private_demo/README.md','openai/release.json','tests/openai/extra.test.mjs'])
    assert.throws(()=>inspectEntries([...all,{...openai[0],path}]),/unexpected-package-path/);
  assert.throws(()=>inspectEntries([...all,openai[0]]),/duplicate-package-path/);
  assert.throws(()=>inspectEntries([...base,...openai.map((f,i)=>i?f:{...f,mode:'100755'})]),/nonregular-package-entry/);
});

// Result lines as Claude Code 2.1.357 prints them. A rejected --config still exits 0 with outcome "ok".
const pluginId='qortara-logic@qortara-logic-plugin';
const installed={command:'install',outcome:'ok',plugin:pluginId,pluginId,scope:'user',message:'Configuration saved.',configApplied:true,unsetOptionCount:3};
const rejected={command:'install',outcome:'ok',plugin:pluginId,pluginId,scope:'user',message:'Installed, but --config not applied: --config validation failed: File change review must be one of: off, advisory, confirm',configApplied:false};
const saved=options=>({pluginConfigs:{[pluginId]:{options}}});
test('an install that did not save the requested options is a failure even when the host reports success',()=>{
  const ok=inspectInstalledOptions(installed,saved({write_review:'confirm'}),{write_review:'confirm'});
  assert.equal(ok.status,'requested-options-saved');
  assert.deepEqual(ok.options,{write_review:'confirm'});
  assert.equal(ok.native_host_qualified,false);
  assert.throws(()=>inspectInstalledOptions(rejected,{pluginConfigs:{}},{write_review:'confirm'}),/install-options-not-applied/);
  // A rejected change keeps the earlier saved value, so matching settings alone prove nothing.
  assert.throws(()=>inspectInstalledOptions(rejected,saved({write_review:'confirm'}),{write_review:'confirm'}),/install-options-not-applied/);
  const {configApplied,...silent}=installed;
  assert.throws(()=>inspectInstalledOptions(silent,saved({write_review:'confirm'}),{write_review:'confirm'}),/install-options-not-applied/);
  assert.throws(()=>inspectInstalledOptions(installed,saved({write_review:'off'}),{write_review:'confirm'}),/saved-option-mismatch/);
  assert.throws(()=>inspectInstalledOptions(installed,{},{write_review:'confirm'}),/saved-option-mismatch/);
  assert.throws(()=>inspectInstalledOptions({...installed,outcome:'error'},saved({write_review:'confirm'}),{write_review:'confirm'}),/install-not-confirmed/);
  assert.throws(()=>inspectInstalledOptions({...installed,pluginId:'other@market'},saved({write_review:'confirm'}),{write_review:'confirm'}),/install-not-confirmed/);
  for(const bad of [{write_review:'Confirm'},{write_reviw:'confirm'},{toString:'on'}])
    assert.throws(()=>inspectInstalledOptions(installed,saved(bad),bad),/unknown-option-or-value/);
  assert.throws(()=>inspectInstalledOptions(installed,saved({}),{}),/requested-options-required/);
});
test('install option check exits nonzero from the command line when an option was not saved',()=>{
  const dir=mkdtempSync(path.join(tmpdir(),'qortara-install-options-'));
  try{
    const write=(name,value)=>{const file=path.join(dir,name);writeFileSync(file,JSON.stringify(value));return file;};
    const script=fileURLToPath(new URL('./release-audit.mjs',import.meta.url));
    const run=(...args)=>spawnSync(process.execPath,[script,'--install-options',...args],{encoding:'utf8',timeout:10000});
    const good=write('installed.json',installed),bad=write('rejected.json',rejected);
    const settings=write('settings.json',saved({write_review:'confirm'}));
    assert.equal(run(good,settings,'write_review=confirm').status,0);
    const failed=run(bad,settings,'write_review=confirm');
    assert.equal(failed.status,2);
    assert.match(failed.stderr,/install-options-not-applied/);
    assert.equal(run(good,settings).status,2);
    assert.match(run(good,settings,'write_review').stderr,/option-must-be-key-value/);
    assert.match(run(good,settings,'write_review=off','write_review=confirm').stderr,/duplicate-option/);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
