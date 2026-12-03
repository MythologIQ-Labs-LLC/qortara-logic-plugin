import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const read = rel => readFile(new URL('../'+rel, import.meta.url),'utf8');
test('native startup hook emits fixed advisory context without reflecting input', async () => {
  const config=JSON.parse(await read('hooks/hooks.json'));
  assert.deepEqual(Object.keys(config.hooks), ['SessionStart','PreToolUse','PostToolUse','PostToolUseFailure']);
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
  assert.deepEqual(entry.hooks,[{type:'command',command:'node',args:['${CLAUDE_PLUGIN_ROOT}/hooks/write-review.mjs','${user_config.write_review}'],timeout:5}]);
  const script=fileURLToPath(new URL('../hooks/write-review.mjs',import.meta.url));
  const run=(mode,input='')=>JSON.parse(execFileSync(process.execPath,[script,mode],{input,encoding:'utf8',timeout:4000}));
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
  assert.deepEqual(Object.keys(run('invalid')),['systemMessage']);
  assert.doesNotMatch(JSON.stringify(run('invalid')),/invalid.*invalid/);
});

test('optional execution evidence is bounded and discloses only allowlisted host observations', async () => {
  const manifest=JSON.parse(await read('.claude-plugin/plugin.json'));
  const config=JSON.parse(await read('hooks/hooks.json'));
  assert.equal(manifest.userConfig.execution_evidence.default,'off');
  const script=fileURLToPath(new URL('../hooks/execution-evidence.mjs',import.meta.url));
  const run=(event,mode,input)=>JSON.parse(execFileSync(process.execPath,[script,event,mode],{input,encoding:'utf8',timeout:4000}));
  for(const event of ['PostToolUse','PostToolUseFailure']){
    assert.deepEqual(config.hooks[event],[{matcher:'Bash|PowerShell|Write|Edit|MultiEdit|NotebookEdit',hooks:[{type:'command',command:'node',args:['${CLAUDE_PLUGIN_ROOT}/hooks/execution-evidence.mjs',event,'${user_config.execution_evidence}'],timeout:5}]}]);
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
