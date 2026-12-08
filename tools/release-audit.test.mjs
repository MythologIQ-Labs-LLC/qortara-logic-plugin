import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { audit, inspectEntries, inspectConfig, reconcile } from './release-audit.mjs';

const rev=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('exact committed source inventory is deterministic and does not claim admission',()=>{
  const a=audit(rev),b=audit(rev);
  assert.deepEqual(a,b);
  assert.equal(a.commit,rev);
  assert.equal(a.status,'source-inventory-passed');
  assert.ok([57,98,100].includes(a.files.length));
  assert.equal(a.components.hook_registrations,9);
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
  "antigravity/scripts/qortara-orchestrate.mjs",
  "antigravity/skills/qortara-assure/SKILL.md",
  "antigravity/skills/qortara-deliver/SKILL.md",
  "antigravity/skills/qortara-govern/SKILL.md",
  "antigravity/skills/qortara-improve/SKILL.md",
  "antigravity/skills/qortara-orient/SKILL.md",
  "tests/antigravity/hooks.test.mjs",
  "tests/antigravity/non-interference.test.mjs",
  "tests/antigravity/orchestrate-cli.test.mjs",
  "tests/antigravity/orchestration-conformance.test.mjs",
  "tests/antigravity/plugin-manifest.test.mjs"
];
test('Claude and complete Antigravity inventories coexist without waiving required paths',()=>{
  const entries=audit(rev).files.map(f=>({path:f.path,size:f.bytes,sha:f.git_blob,mode:'100644',type:'blob'}));
  const allSiblingPaths=[...siblingPaths,'antigravity/scripts/qortara-native-pilot-hook.mjs','tests/antigravity/native-pilot-hook.test.mjs'];
  const base=entries.filter(f=>!allSiblingPaths.includes(f.path));
  const sibling=siblingPaths.map(path=>({path,size:1,sha:'a'.repeat(40),mode:'100644',type:'blob'}));
  const combined=[...base,...sibling];
  assert.equal(base.length,57);
  assert.equal(combined.length,98);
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

test('transitional pre-admission validates exact baseline and pilot inventories and rejects partial or substituted sets',()=>{
  const entries=audit(rev).files.map(f=>({path:f.path,size:f.bytes,sha:f.git_blob,mode:'100644',type:'blob'}));
  const allSiblingPaths=[...siblingPaths,'antigravity/scripts/qortara-native-pilot-hook.mjs','tests/antigravity/native-pilot-hook.test.mjs'];
  const base=entries.filter(f=>!allSiblingPaths.includes(f.path));
  const baselineSibling=siblingPaths.map(path=>({path,size:1,sha:'a'.repeat(40),mode:'100644',type:'blob'}));
  const pilotAdditions=[
    'antigravity/scripts/qortara-native-pilot-hook.mjs',
    'tests/antigravity/native-pilot-hook.test.mjs'
  ].map(path=>({path,size:1,sha:'b'.repeat(40),mode:'100644',type:'blob'}));
  const combinedPilot=[...base,...baselineSibling,...pilotAdditions];

  assert.equal(combinedPilot.length,100);
  assert.doesNotThrow(()=>inspectEntries(base));
  assert.doesNotThrow(()=>inspectEntries([...base,...baselineSibling]));
  assert.doesNotThrow(()=>inspectEntries(combinedPilot));

  // Partial pilot additions (42 sibling files) must fail
  assert.throws(()=>inspectEntries([...base,...baselineSibling,pilotAdditions[0]]),/incomplete-antigravity-inventory/);
  assert.throws(()=>inspectEntries([...base,...baselineSibling,pilotAdditions[1]]),/incomplete-antigravity-inventory/);

  // Unauthorized substitution (41 sibling files: 40 baseline + 1 pilot) must fail
  assert.throws(()=>inspectEntries([...base,...baselineSibling.slice(1),pilotAdditions[0]]),/incomplete-antigravity-inventory/);

  // Unexpected additional file must fail
  assert.throws(()=>inspectEntries([...combinedPilot,{path:'antigravity/unreviewed.mjs',size:1,sha:'c'.repeat(40),mode:'100644',type:'blob'}]),/unexpected-package-path/);
});
