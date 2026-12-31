import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const read = rel => readFile(new URL('../'+rel, import.meta.url),'utf8');
test('native startup hook emits fixed advisory context without reflecting input', async () => {
  const config=JSON.parse(await read('hooks/hooks.json'));
  assert.deepEqual(Object.keys(config.hooks), ['SessionStart','PreToolUse','PostToolUse','PostToolUseFailure','TaskCompleted','SubagentStop','Stop','PreCompact']);
  const hook=config.hooks.SessionStart[0].hooks[0];
  assert.equal(hook.command,'node');
  assert.deepEqual(hook.args,['${CLAUDE_PLUGIN_ROOT}/hooks/session-context.mjs']);
  assert.equal(hook.timeout,5);
  const script=fileURLToPath(new URL('../hooks/session-context.mjs',import.meta.url));
  const run=input=>execFileSync(process.execPath,[script],{input,encoding:'utf8',timeout:4000});
  const a=run(''),b=run(JSON.stringify({cwd:'PRIVATE_CANARY',transcript_path:'SECRET_CANARY'}));
  assert.equal(a,b); const output=JSON.parse(a);
  assert.deepEqual(Object.keys(output),['hookSpecificOutput']);
  assert.equal(output.hookSpecificOutput.hookEventName,'SessionStart');
  assert.match(output.hookSpecificOutput.additionalContext,/advisory only/);
  assert.doesNotMatch(a,/PRIVATE_CANARY|SECRET_CANARY/);
});
test('native roles remain scoped and single connector unchanged',async()=>{
  assert.deepEqual((await readdir(new URL('../agents/',import.meta.url))).sort(),['delivery-implementer.md','delivery-planner.md','evidence-reviewer.md']);
  for(const name of ['delivery-planner','evidence-reviewer']){
    const s=(await read('agents/'+name+'.md')).replace(/\r\n/g,'\n');
    assert.match(s,/^---\nname: /); assert.match(s,/^tools: Read, Glob, Grep, ToolSearch, mcp__plugin_qortara-logic_qortara-logic__\*$/m);
    assert.doesNotMatch(s,/^permissionMode:/m);
  }
  const m=JSON.parse(await read('.mcp.json'));assert.deepEqual(m.mcpServers,{'qortara-logic':{type:'http',url:'https://api.qortara.com/mcp'}});
});

test('optional write review is scoped, never grants permission and does not reflect event data', async () => {
  const manifest=JSON.parse(await read('.claude-plugin/plugin.json'));
  const config=JSON.parse(await read('hooks/hooks.json'));
  assert.deepEqual(manifest.userConfig.write_review.options,['off','advisory','confirm']);
  assert.equal(manifest.userConfig.write_review.default,'off');
  const entry=config.hooks.PreToolUse[0];
  assert.equal(entry.matcher,'Write|Edit|MultiEdit|NotebookEdit');
  assert.deepEqual(entry.hooks,[{type:'command',command:'node',args:['${CLAUDE_PLUGIN_ROOT}/hooks/write-review.mjs'],timeout:5}]);
  const script=fileURLToPath(new URL('../hooks/write-review.mjs',import.meta.url));
  const run=(mode,input='')=>JSON.parse(execFileSync(process.execPath,[script],{env:optionEnv('WRITE_REVIEW',mode),input,encoding:'utf8',timeout:4000}));
  assert.deepEqual(run('off'),{});
  assert.deepEqual(run(''),{});
  const advisory=run('advisory').hookSpecificOutput;
  assert.equal(advisory.hookEventName,'PreToolUse');
  assert.equal(advisory.permissionDecision,undefined);
  const confirm=run('confirm').hookSpecificOutput;
  assert.equal(confirm.permissionDecision,'ask');
  assert.ok(confirm.permissionDecisionReason);
  assert.equal(confirm.updatedInput,undefined);
  assert.deepEqual(run('confirm',JSON.stringify({tool_input:{file_path:'SECRET_CANARY',content:'PRIVATE_CANARY'}})),run('confirm'));
  for(const mode of ['Confirm','advisori','VALUE_CANARY']){
    const unrecognized=run(mode);
    assert.equal(unrecognized.hookSpecificOutput.permissionDecision,'ask');
    assert.match(unrecognized.systemMessage,/not a recognized value/);
    assert.doesNotMatch(JSON.stringify(unrecognized),/CANARY|advisori/);
  }
});

test('optional execution evidence is bounded and discloses only allowlisted host observations', async () => {
  const manifest=JSON.parse(await read('.claude-plugin/plugin.json'));
  const config=JSON.parse(await read('hooks/hooks.json'));
  assert.equal(manifest.userConfig.execution_evidence.default,'off');
  const script=fileURLToPath(new URL('../hooks/execution-evidence.mjs',import.meta.url));
  const run=(event,mode,input)=>JSON.parse(execFileSync(process.execPath,[script,event],{env:optionEnv('EXECUTION_EVIDENCE',mode),input,encoding:'utf8',timeout:4000}));
  for(const event of ['PostToolUse','PostToolUseFailure']){
    assert.deepEqual(config.hooks[event],[{matcher:'Bash|PowerShell|Write|Edit|MultiEdit|NotebookEdit',hooks:[{type:'command',command:'node',args:['${CLAUDE_PLUGIN_ROOT}/hooks/execution-evidence.mjs',event],timeout:5}]}]);
    const data={hook_event_name:event,tool_name:'Bash',duration_ms:17,session_id:'SESSION_CANARY',cwd:'PATH_CANARY',tool_input:{command:'COMMAND_CANARY'},tool_response:'OUTPUT_CANARY',error:'ERROR_CANARY'};
    assert.deepEqual(run(event,'off',JSON.stringify(data)),{});
    const observation=run(event,'on',JSON.stringify(data));
    assert.equal(observation.hookSpecificOutput.hookEventName,event);
    assert.match(observation.hookSpecificOutput.additionalContext,/duration_ms=17/);
    assert.match(observation.hookSpecificOutput.additionalContext,event==='PostToolUse'?/reported completion/:/reported failure/);
    assert.doesNotMatch(JSON.stringify(observation),/CANARY/);
    assert.deepEqual(Object.keys(observation.hookSpecificOutput),['hookEventName','additionalContext']);
    assert.match(run(event,'on','bad').hookSpecificOutput.additionalContext,/malformed/);
    assert.match(run(event,'on',JSON.stringify({...data,tool_name:'INJECT_CANARY'})).hookSpecificOutput.additionalContext,/unsupported/);
    assert.match(run(event,'on',JSON.stringify({...data,hook_event_name:'Wrong'})).hookSpecificOutput.additionalContext,/unsupported/);
    assert.match(run(event,'on',JSON.stringify({...data,tool_response:'x'.repeat(270000)})).hookSpecificOutput.additionalContext,/oversized/);
  }
  const interrupted=run('PostToolUseFailure','on',JSON.stringify({hook_event_name:'PostToolUseFailure',tool_name:'Edit',is_interrupt:true,duration_ms:-1}));
  assert.match(interrupted.hookSpecificOutput.additionalContext,/reported interruption/);
  assert.doesNotMatch(interrupted.hookSpecificOutput.additionalContext,/duration_ms/);
  assert.deepEqual(run('Stop','on','{}'),{});
});

test('completion review is opt-in, scoped, structural and bounded against repeat continuation', async () => {
  const manifest=JSON.parse(await read('.claude-plugin/plugin.json'));
  const config=JSON.parse(await read('hooks/hooks.json'));
  assert.equal(manifest.userConfig.completion_review.default,'off');
  const script=fileURLToPath(new URL('../hooks/completion-review.mjs',import.meta.url));
  const run=(event,mode,data)=>JSON.parse(execFileSync(process.execPath,[script,event],{env:optionEnv('COMPLETION_REVIEW',mode),input:typeof data==='string'?data:JSON.stringify(data),encoding:'utf8',timeout:4000}));
  const complete='QORTARA DELIVERY: COMPLETE\nRevision: abc123\nAcceptance: criteria reported\nVerification: test receipt reported\nReview: reviewer report\nBlockers: none';
  for(const event of ['Stop','SubagentStop']){
    const payload={hook_event_name:event,stop_hook_active:false,last_assistant_message:'QORTARA DELIVERY: COMPLETE\nRevision: abc123\nPRIVATE_CANARY',cwd:'SECRET_CANARY'};
    assert.deepEqual(run(event,'off',payload),{});
    assert.deepEqual(run(event,'on',{...payload,last_assistant_message:'Normal reply'}),{});
    assert.deepEqual(run(event,'on',{...payload,last_assistant_message:'QORTARA DELIVERY: BLOCKED'}),{});
    const blocked=run(event,'on',payload);
    assert.equal(blocked.decision,'block');
    assert.match(blocked.reason,/Acceptance, Verification, Review, Blockers/);
    assert.doesNotMatch(JSON.stringify(blocked),/CANARY/);
    assert.deepEqual(Object.keys(run(event,'on',{...payload,stop_hook_active:true})),['systemMessage']);
    assert.deepEqual(Object.keys(run(event,'on',{...payload,stop_hook_active:undefined})),['systemMessage']);
    assert.deepEqual(run(event,'on',{...payload,last_assistant_message:complete}),{});
    assert.equal(run(event,'on',{...payload,last_assistant_message:complete.replace('Blockers: none','Blockers: CI failed')}).decision,'block');
    assert.equal(run(event,'on',{...payload,last_assistant_message:complete.replace('Verification: test receipt reported','Verification: not run')}).decision,'block');
    assert.equal(run(event,'on',{...payload,last_assistant_message:complete+'\nReview: duplicate'}).decision,'block');
    assert.match(run(event,'on','x'.repeat(270000)).systemMessage,/oversized/);
    assert.match(run(event,'on','{').systemMessage,/malformed/);
  }
  assert.deepEqual(run('TaskCompleted','on',{hook_event_name:'TaskCompleted',task_subject:'unrelated'}),{});
  assert.match(run('TaskCompleted','on',{hook_event_name:'TaskCompleted',task_subject:'[QORTARA] PRIVATE_CANARY'}).systemMessage,/host-reported only/);
  assert.doesNotMatch(JSON.stringify(run('TaskCompleted','on',{hook_event_name:'TaskCompleted',task_subject:'[QORTARA] PRIVATE_CANARY'})),/CANARY/);
  for(const event of ['Stop','SubagentStop','TaskCompleted']){
    assert.equal(config.hooks[event].length,1);
    assert.equal(config.hooks[event][0].hooks[0].args[1],event);
    assert.equal(config.hooks[event][0].hooks[0].args.length,2);
  }
});

function optionEnv(key,mode) {
  const name='CLAUDE_PLUGIN_OPTION_'+key;
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>k.toUpperCase()!==name));
  if(mode!==undefined)env[name]=mode;
  return env;
}

test('fresh install: optional hooks do not interpolate unset settings and default to off', async()=>{
  const cfg=JSON.parse(await read('hooks/hooks.json'));
  assert.doesNotMatch(JSON.stringify(cfg),/\$\{user_config\./);
  for(const [key,event,file,input] of [
    ['WRITE_REVIEW',null,'write-review.mjs',{}],
    ['EXECUTION_EVIDENCE','PostToolUse','execution-evidence.mjs',{hook_event_name:'PostToolUse',tool_name:'Bash'}],
    ['EXECUTION_EVIDENCE','PostToolUseFailure','execution-evidence.mjs',{hook_event_name:'PostToolUseFailure',tool_name:'Bash'}],
    ['COMPLETION_REVIEW','Stop','completion-review.mjs',{hook_event_name:'Stop',stop_hook_active:false,last_assistant_message:'QORTARA DELIVERY: COMPLETE'}],
    ['COMPLETION_REVIEW','SubagentStop','completion-review.mjs',{hook_event_name:'SubagentStop',stop_hook_active:false,last_assistant_message:'QORTARA DELIVERY: COMPLETE'}],
    ['COMPLETION_REVIEW','TaskCompleted','completion-review.mjs',{hook_event_name:'TaskCompleted',task_subject:'[QORTARA] task'}]
  ]){
    const script=fileURLToPath(new URL('../hooks/'+file,import.meta.url));
    const args=event?[script,event]:[script];
    const out=execFileSync(process.execPath,args,{env:optionEnv(key,undefined),input:JSON.stringify(input),encoding:'utf8',timeout:4000});
    assert.deepEqual(JSON.parse(out),{});
  }
});

test('compaction continuity is opt-in, fixed, non-blocking and does not reflect event data',async()=>{
  const m=JSON.parse(await read('.claude-plugin/plugin.json'));
  const cfg=JSON.parse(await read('hooks/hooks.json'));
  assert.equal(m.userConfig.compaction_continuity.default,'off');
  assert.deepEqual(cfg.hooks.PreCompact,[{matcher:'manual|auto',hooks:[{type:'command',command:'node',args:['${CLAUDE_PLUGIN_ROOT}/hooks/compaction-context.mjs'],timeout:5}]}]);
  assert.equal(cfg.hooks.SessionStart[0].matcher,'startup|resume|clear|fork');
  assert.equal(cfg.hooks.SessionStart[1].matcher,'compact');
  const pre=fileURLToPath(new URL('../hooks/compaction-context.mjs',import.meta.url));
  const post=fileURLToPath(new URL('../hooks/session-context.mjs',import.meta.url));
  const run=(script,args,mode,input='')=>execFileSync(process.execPath,[script,...args],{env:optionEnv('COMPACTION_CONTINUITY',mode),input,encoding:'utf8',timeout:4000});
  for(const mode of [undefined,'off','invalid'])assert.equal(run(pre,[],mode),'');
  const on=run(pre,[],'on');
  assert.match(on,/outstanding obligations and blockers/);
  assert.match(on,/summarize normally/);
  assert.ok(on.length<10000);
  assert.equal(run(pre,[],'on',JSON.stringify({custom_instructions:'SECRET_CANARY',transcript_path:'PRIVATE_CANARY'})),on);
  const context=(args,mode,input)=>JSON.parse(run(post,args,mode,input)).hookSpecificOutput.additionalContext;
  assert.equal(context(['compact'],undefined),context([],undefined));
  // Outside compaction the setting changes only its own entry in the list of optional checks.
  assert.equal(context([],'on').replace('compaction continuity on.','compaction continuity off (not set).'),context([],undefined));
  const resumed=context(['compact'],'on',JSON.stringify({compact_summary:'SECRET_CANARY'}));
  assert.match(resumed,/verify actual HEAD/);
  assert.match(resumed,/do not redispatch uncertain work/);
  assert.doesNotMatch(resumed,/CANARY/);
});

test('native pilot is dormant by default and refusal-only when armed',async()=>{
 const {evaluate}=await import('../hooks/native-pilot.mjs');
 const {resolve}=await import('node:path');
 const root=resolve('fixture-root');
 const env={QORTARA_NATIVE_PILOT_ARMED:'1',...Object.fromEntries(['ROOT','GRANT','PYTHON','SRC'].map(k=>['QORTARA_NATIVE_PILOT_'+k,resolve(root,k)])),QORTARA_NATIVE_PILOT_PIN:'a'.repeat(64)};
 const raw=Buffer.from(JSON.stringify({hook_event_name:'PreToolUse',session_id:'fixture',cwd:root,tool_name:'Bash',tool_input:{command:'SECRET_CANARY'}}));
 const success={status:0,stdout:Buffer.alloc(0),stderr:Buffer.alloc(0)};
 const refused=x=>assert.equal(x.hookSpecificOutput.permissionDecision,'deny');
 const never=()=>{throw Error('unexpected spawn')};
 assert.deepEqual(evaluate(raw,{},never),{});
 refused(evaluate(raw,{QORTARA_NATIVE_PILOT_ROOT:root},never));
 refused(evaluate(Buffer.from('{'),env,never));
 refused(evaluate(raw,{...env,QORTARA_NATIVE_PILOT_PIN:resolve(root,'pin.txt')},never));
 refused(evaluate(Buffer.alloc(65537),env,never));
 assert.deepEqual(evaluate(raw,env,(exe,args,options)=>{
   assert.equal(exe,env.QORTARA_NATIVE_PILOT_PYTHON);
   assert.ok(args.includes('claude'));assert.equal(args[args.indexOf('--pilot-pin')+1],env.QORTARA_NATIVE_PILOT_PIN);
   assert.equal(options.shell,false);assert.equal(options.input,raw);
   return success;
 }),{});
 for(const result of [{...success,status:2},{...success,error:Error('timeout')},{...success,stdout:Buffer.from('{}')},{...success,stdout:Buffer.from('{"hookSpecificOutput":{"permissionDecision":"allow"}}')},{...success,stderr:Buffer.from('SECRET_CANARY')}]) {
   const out=evaluate(raw,env,()=>result);refused(out);assert.doesNotMatch(JSON.stringify(out),/SECRET_CANARY/);
 }
 for(const change of [{QORTARA_NATIVE_PILOT_ARMED:'0'},{QORTARA_NATIVE_PILOT_PYTHON:'python3'},{QORTARA_NATIVE_PILOT_SRC:''},{QORTARA_NATIVE_PILOT_PIN:'A'.repeat(64)}])refused(evaluate(raw,{...env,...change},never));
 for(const change of [{hook_event_name:'PostToolUse'},{session_id:''},{cwd:undefined},{tool_name:7}])refused(evaluate(Buffer.from(JSON.stringify({...JSON.parse(raw),...change})),env,never));
 refused(evaluate(raw,{QORTARA_NATIVE_PILOT_ARMED:'1'},never));
 refused(evaluate(Buffer.from([0xff,0xfe]),env,never));
 const cfg=JSON.parse(await read('hooks/hooks.json'));
 assert.deepEqual(cfg.hooks.PreToolUse[1],{matcher:'*',hooks:[{type:'command',command:'node',args:['${CLAUDE_PLUGIN_ROOT}/hooks/native-pilot.mjs'],timeout:15}]});
});

test('session start shows which optional checks are in effect, including ones the host did not save',()=>{
  const script=fileURLToPath(new URL('../hooks/session-context.mjs',import.meta.url));
  const keys=['WRITE_REVIEW','EXECUTION_EVIDENCE','COMPLETION_REVIEW','COMPACTION_CONTINUITY'];
  const clean=Object.fromEntries(Object.entries(process.env).filter(([k])=>!k.toUpperCase().startsWith('CLAUDE_PLUGIN_OPTION_')));
  const run=options=>JSON.parse(execFileSync(process.execPath,[script],{env:{...clean,...Object.fromEntries(Object.entries(options).map(([k,v])=>['CLAUDE_PLUGIN_OPTION_'+k,v]))},input:'',encoding:'utf8',timeout:4000}));
  const unset=run({});
  assert.deepEqual(Object.keys(unset),['hookSpecificOutput']);
  assert.match(unset.hookSpecificOutput.additionalContext,/file change review off \(not set\); execution evidence off \(not set\); completion review off \(not set\); compaction continuity off \(not set\)\./);
  assert.match(unset.hookSpecificOutput.additionalContext,/without saving an option/);
  const set=run({WRITE_REVIEW:'confirm',EXECUTION_EVIDENCE:'on',COMPLETION_REVIEW:'off'});
  assert.equal(set.systemMessage,undefined);
  assert.match(set.hookSpecificOutput.additionalContext,/file change review confirm; execution evidence on; completion review off; compaction continuity off \(not set\)\./);
  const bad=run(Object.fromEntries(keys.map(k=>[k,'VALUE_CANARY'])));
  assert.match(bad.systemMessage,/file change review setting not recognized \(each native file change needs confirmation\); execution evidence setting not recognized \(off\); completion review setting not recognized \(off\); compaction continuity setting not recognized \(off\)/);
  assert.doesNotMatch(JSON.stringify(bad),/CANARY/);
});

test('armed pilot passes the engine a short fixed environment and SECURITY.md names all of it',async()=>{
  const {evaluate}=await import('../hooks/native-pilot.mjs');
  const {resolve}=await import('node:path');
  const root=resolve('fixture-root');
  const pilot={QORTARA_NATIVE_PILOT_ARMED:'1',...Object.fromEntries(['ROOT','GRANT','PYTHON','SRC'].map(k=>['QORTARA_NATIVE_PILOT_'+k,resolve(root,k)])),QORTARA_NATIVE_PILOT_PIN:'a'.repeat(64)};
  const kept={Path:'bin',PATHEXT:'.EXE',SystemRoot:'windows',SystemDrive:'C:',windir:'windows',ComSpec:'cmd',TEMP:'t',TMP:'t',TMPDIR:'t',LANG:'C.UTF-8',LC_ALL:'C.UTF-8'};
  const dropped=Object.fromEntries(['ANTHROPIC_API_KEY','AWS_SECRET_ACCESS_KEY','GITHUB_TOKEN','SSH_AUTH_SOCK','HTTPS_PROXY','HOME','GIT_DIR','GIT_SSH_COMMAND','PYTHONHOME','PYTHONSTARTUP','PYTHONPATH','LD_PRELOAD','DYLD_INSERT_LIBRARIES','NODE_OPTIONS','CLAUDE_PROJECT_DIR','CLAUDE_PLUGIN_OPTION_WRITE_REVIEW'].map(k=>[k,'ENV_CANARY']));
  const raw=Buffer.from(JSON.stringify({hook_event_name:'PreToolUse',session_id:'fixture',cwd:root,tool_name:'Bash'}));
  let seen;
  assert.deepEqual(evaluate(raw,{...pilot,...kept,...dropped},(exe,args,options)=>{seen=options;return {status:0,stdout:Buffer.alloc(0),stderr:Buffer.alloc(0)};}),{});
  assert.deepEqual(seen.env,{...kept,PYTHONPATH:pilot.QORTARA_NATIVE_PILOT_SRC,PYTHONSAFEPATH:'1'});
  assert.equal(seen.cwd,pilot.QORTARA_NATIVE_PILOT_ROOT);
  assert.equal(seen.timeout,10000);
  assert.equal(seen.killSignal,'SIGKILL');
  const security=(await read('SECURITY.md')).replace(/\r\n/g,'\n');
  const section=security.slice(security.indexOf('### Claude native pilot'));
  // Windows only: libuv adds these to every child even with an explicit environment.
  for(const name of [...Object.keys(seen.env),'HOMEDRIVE','HOMEPATH','LOGONSERVER','USERDOMAIN','USERNAME','USERPROFILE'])assert.ok(section.includes('`'+name.toUpperCase()+'`'),name);
  assert.match(section,/complete raw host event/);
  assert.match(section,/continues without this check/);
});
