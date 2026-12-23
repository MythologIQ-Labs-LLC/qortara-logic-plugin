// Inspect an exact Git tree, not mutable working-copy files. No network, install or publication.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { readFileSync, statSync } from 'node:fs';

const EXPECTED = new Set([
  ".qortara/.gitignore",
  ".qortara/ledger.jsonl",
  ".qortara/shadow.jsonl",
  "AGENTS.md",
  "ARCHITECTURE_INDEX.md",
  "CLAUDE.md",
  "GEMINI.md",
  "GOVERNANCE.md",
  "docs/README.md",
  "docs/architecture/multi-host-distribution.md",
  ".claude-plugin/marketplace.json",
  ".claude-plugin/plugin.json",
  ".github/workflows/public-skill-kit.yml",
  ".mcp.json",
  "CONNECT.md",
  "LICENSE",
  "README.md",
  "SECURITY.md",
  "agents/delivery-implementer.md",
  "agents/delivery-planner.md",
  "agents/evidence-reviewer.md",
  "assets/qortara-logic.png",
  "commands/governance-checkpoint.md",
  "commands/parallel-delivery.md",
  "hooks/compaction-context.mjs",
  "hooks/completion-review.mjs",
  "hooks/execution-evidence.mjs",
  "hooks/hooks.json",
  "hooks/native-pilot.mjs",
  "hooks/session-context.mjs",
  "hooks/write-review.mjs",
  "references/branding.md",
  "references/canonical-capability-surface.md",
  "references/claude-native.md",
  "references/claude-release-qualification.md",
  "references/evaluator-applicability.md",
  "references/evaluator-audit-verdict.md",
  "references/evaluator-compliance.md",
  "references/evaluator-evidence-integrity.md",
  "references/evaluator-policy.md",
  "references/evaluator-remediation.md",
  "references/host-editions.md",
  "references/host-repository-bridge.md",
  "references/parallel-delivery.md",
  "references/unified-system.md",
  "skills/qortara-assure/SKILL.md",
  "skills/qortara-deliver/SKILL.md",
  "skills/qortara-govern/SKILL.md",
  "skills/qortara-improve/SKILL.md",
  "skills/qortara-orient/SKILL.md",
  "tools/delivery-preflight.mjs",
  "tools/delivery-preflight.test.mjs",
  "tools/native-plugin.test.mjs",
  "tools/plugin-contract.test.mjs",
  "tools/release-audit.mjs",
  "tools/release-audit.test.mjs",
  "tools/skill-kit.mjs",
  "tools/skill-kit.test.mjs"
]);
// Reviewed optional sibling inventory from Antigravity PR #16 + #559/#561 native pilot (43 files).
// Presence is structural only, not release admission or host qualification.
const ANTIGRAVITY = new Set([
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
]);
// Reviewed optional sibling inventory: the public OpenAI (ChatGPT + Codex) submission lane, moved from
// qortara-logic plugin/chatgpt/public at 2679ff8c (25 files). Presence is structural only, not submission approval.
const OPENAI = new Set([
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
]);
const SHA = /^[a-f0-9]{40}$/;
const MAX_FILE = 2 * 1024 * 1024;
const MAX_TOTAL = 8 * 1024 * 1024;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
const requireThat = (ok,code) => { if(!ok) throw new Error(code); };
export function inspectEntries(entries) {
  const seen=new Set();
  let total=0;
  for(const entry of entries){
    requireThat(EXPECTED.has(entry.path)||ANTIGRAVITY.has(entry.path)||OPENAI.has(entry.path),'unexpected-package-path');
    requireThat(!seen.has(entry.path),'duplicate-package-path');
    seen.add(entry.path);
    requireThat(entry.mode==='100644' && entry.type==='blob' && SHA.test(entry.sha),'nonregular-package-entry');
    requireThat(Number.isSafeInteger(entry.size)&&entry.size>=0&&entry.size<=MAX_FILE,'package-file-size');
    total+=entry.size;
    requireThat(total<=MAX_TOTAL,'package-total-size');
  }
  requireThat([...EXPECTED].every(path=>seen.has(path)),'missing-package-path');
  const sameSet = (a, b) => a.size === b.size && [...a].every(p => b.has(p));
  const antigravitySeen = new Set([...seen].filter(p => ANTIGRAVITY.has(p)));
  requireThat(
    antigravitySeen.size === 0 || sameSet(antigravitySeen, ANTIGRAVITY),
    'incomplete-antigravity-inventory'
  );
  const openaiSeen = new Set([...seen].filter(p => OPENAI.has(p)));
  requireThat(openaiSeen.size === 0 || sameSet(openaiSeen, OPENAI), 'incomplete-openai-inventory');
  return total;
}

const hook=(file,...args)=>({type:'command',command:'node',args:['${CLAUDE_PLUGIN_ROOT}/hooks/'+file,...args],timeout:5});
const entry=(matcher,h)=>({...(matcher?{matcher}:{}),hooks:[h]});
const expectedHooks={
  SessionStart:[entry('startup|resume|clear|fork',hook('session-context.mjs')),entry('compact',hook('session-context.mjs','compact'))],
  PreToolUse:[entry('Write|Edit|MultiEdit|NotebookEdit',hook('write-review.mjs')),entry('*',{...hook('native-pilot.mjs'),timeout:15})],
  PostToolUse:[entry('Bash|PowerShell|Write|Edit|MultiEdit|NotebookEdit',hook('execution-evidence.mjs','PostToolUse'))],
  PostToolUseFailure:[entry('Bash|PowerShell|Write|Edit|MultiEdit|NotebookEdit',hook('execution-evidence.mjs','PostToolUseFailure'))],
  TaskCompleted:[entry(null,hook('completion-review.mjs','TaskCompleted'))],
  SubagentStop:[entry(null,hook('completion-review.mjs','SubagentStop'))],
  Stop:[entry(null,hook('completion-review.mjs','Stop'))],
  PreCompact:[entry('manual|auto',hook('compaction-context.mjs'))]
};
const OPTIONS={write_review:['off','advisory','confirm'],execution_evidence:['off','on'],completion_review:['off','on'],compaction_continuity:['off','on']};
export function inspectConfig(read) {
  const m=JSON.parse(read('.claude-plugin/plugin.json'));
  const market=JSON.parse(read('.claude-plugin/marketplace.json'));
  const mcp=JSON.parse(read('.mcp.json'));
  const hooks=JSON.parse(read('hooks/hooks.json'));
  const fields=['name','displayName','version','description','author','homepage','license','keywords','icon','engines','network','userConfig','privacyPolicyUrl'];
  requireThat(same(Object.keys(m).sort(),fields.sort()),'unexpected-manifest-fields');
  requireThat(m.name==='qortara-logic'&&/^0\.3\.0(?:-alpha\.[1-9][0-9]*)?$/.test(m.version),'plugin-identity-version');
  requireThat(m.author?.name==='MythologIQ Labs, LLC'&&m.homepage==='https://qortara.com/logic/'&&m.license==='LicenseRef-Qortara-Logic-Plugin','publisher-identity');
  requireThat(m.icon==='./assets/qortara-logic.png'&&m.privacyPolicyUrl==='https://qortara.com/legal/logic-privacy','listing-links');
  requireThat(same(m.engines,{'claude-code':'>=2.1.323'}),'host-support-floor');
  requireThat(same(m.network,{hosts:['api.qortara.com','auth.qortara.com']}),'network-hosts');
  requireThat(same(Object.keys(m.userConfig??{}).sort(),Object.keys(OPTIONS).sort()),'unexpected-options');
  for(const [key,options] of Object.entries(OPTIONS)){
    const v=m.userConfig[key];
    requireThat(v.type==='string'&&v.default==='off'&&same(v.options,options),'unsafe-option-default');
  }
  requireThat(market.name==='qortara-logic-plugin'&&market.owner?.name===m.author.name&&market.plugins?.length===1,'marketplace-identity');
  const p=market.plugins[0];
  requireThat(p.name===m.name&&same(p.source,{source:'github',repo:'MythologIQ-Labs-LLC/qortara-logic-plugin'}),'marketplace-source');
  requireThat(same(mcp,{mcpServers:{'qortara-logic':{type:'http',url:'https://api.qortara.com/mcp'}}}),'mcp-contract');
  requireThat(same(hooks,{hooks:expectedHooks}),'hook-contract');
  return {version:m.version,skills:5,agents:3,commands:2,hook_events:8,hook_registrations:10,mcp_servers:1};
}
// Claude Code exits 0 with outcome "ok" even when it rejects --config, and one bad option discards all of them.
// Compare what was requested with the host's own result line and the settings it saved.
export function inspectInstalledOptions(result, settings, requested) {
  const id='qortara-logic@qortara-logic-plugin';
  const wanted=Object.entries(requested??{});
  requireThat(wanted.length>0,'requested-options-required');
  for(const [key,value] of wanted) requireThat(Object.hasOwn(OPTIONS,key)&&OPTIONS[key].includes(value),'unknown-option-or-value');
  requireThat(result?.command==='install'&&result.outcome==='ok'&&result.pluginId===id,'install-not-confirmed');
  requireThat(result.configApplied===true,'install-options-not-applied');
  const saved=settings?.pluginConfigs?.[id]?.options;
  for(const [key,value] of wanted) requireThat(saved?.[key]===value,'saved-option-mismatch');
  return {schema:'qortara.claude.install-options/v1',status:'requested-options-saved',options:Object.fromEntries(wanted),native_host_qualified:false};
}
function git(args,maxBuffer=MAX_FILE+65536) {
  const result=spawnSync('git',['--no-replace-objects',...args],{maxBuffer,timeout:15000,windowsHide:true});
  requireThat(!result.error&&result.status===0,'git-read-failed');
  return result.stdout;
}
export function audit(revision) {
  requireThat(typeof revision==='string'&&SHA.test(revision),'full-commit-required');
  const actual=git(['rev-parse','--verify',revision+'^{commit}']).toString('ascii').trim();
  requireThat(actual===revision,'commit-identity-mismatch');
  const tree=git(['rev-parse',revision+'^{tree}']).toString('ascii').trim();
  const rows=git(['ls-tree','-r','-l','-z','--full-tree',revision]).toString('utf8').split('\0').filter(Boolean);
  const entries=rows.map(row=>{
    const m=/^([0-7]{6}) (\w+) ([a-f0-9]{40}) +(\d+|-)\t([^\t\r\n]+)$/.exec(row);
    requireThat(m,'invalid-tree-entry');
    return {mode:m[1],type:m[2],sha:m[3],size:Number(m[4]),path:m[5]};
  });
  const total=inspectEntries(entries);
  const blobs=new Map();
  const files=entries.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0).map(e=>{
    const bytes=git(['cat-file','blob',e.sha]);
    requireThat(bytes.length===e.size,'blob-size-mismatch');
    const gitHash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
    requireThat(gitHash===e.sha,'blob-identity-mismatch');
    blobs.set(e.path,bytes);
    return {path:e.path,bytes:e.size,git_blob:e.sha,sha256:hash(bytes)};
  });
  const components=inspectConfig(p=>blobs.get(p).toString('utf8'));
  return {schema:'qortara.claude.release-audit/v1',status:'source-inventory-passed',commit:revision,tree,components,total_bytes:total,files,
    inventory_sha256:hash(Buffer.from(JSON.stringify(files))),native_host_qualified:false,portal_validated:false,publication_authorized:false};
}
// Recompute from the explicitly selected commit, never trust receipt claims alone.
export function reconcile(revision, receipts) {
  requireThat(Array.isArray(receipts)&&receipts.length===2,'two-platform-receipts-required');
  const expected=audit(revision);
  for(const [i,receipt] of receipts.entries()){
    requireThat(receipt?.commit===revision,'receipt-commit-mismatch-'+i);
    requireThat(receipt.tree===expected.tree,'receipt-tree-mismatch-'+i);
    requireThat(same(receipt,expected),'receipt-content-mismatch-'+i);
  }
  return {...expected,status:'source-inventory-reconciled',receipt_count:2};
}
function readJson(file) {
  const info=statSync(file);
  requireThat(info.isFile()&&info.size<=256*1024,'invalid-receipt-file');
  return JSON.parse(readFileSync(file,'utf8'));
}
function parseRequested(pairs) {
  const rows=pairs.map(pair=>{const at=pair.indexOf('=');requireThat(at>0,'option-must-be-key-value');return [pair.slice(0,at),pair.slice(at+1)];});
  requireThat(new Set(rows.map(([key])=>key)).size===rows.length,'duplicate-option');
  return Object.fromEntries(rows);
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const args=process.argv.slice(2);
    const result=args[0]==='--install-options'
      ? (requireThat(args.length>=4,'install-result-settings-and-options-required'),inspectInstalledOptions(readJson(args[1]),readJson(args[2]),parseRequested(args.slice(3))))
      : args[0]==='--reconcile' && args.length===4
      ? reconcile(args[1],args.slice(2).map(readJson))
      : (requireThat(args.length===1,'full-commit-required'),audit(args[0]));
    console.log(JSON.stringify(result,null,2));
  }
  catch(e){console.error('release-audit: '+(e instanceof SyntaxError?'invalid-json':e.message));process.exitCode=2;}
}
