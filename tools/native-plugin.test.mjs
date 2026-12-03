import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const read = rel => readFile(new URL('../'+rel, import.meta.url),'utf8');
test('native startup hook emits fixed advisory context without reflecting input', async () => {
  const config=JSON.parse(await read('hooks/hooks.json'));
  assert.deepEqual(Object.keys(config.hooks), ['SessionStart']);
  const hook=config.hooks.SessionStart[0].hooks[0];
  assert.equal(hook.command,'node "${CLAUDE_PLUGIN_ROOT}/hooks/session-context.mjs"');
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
