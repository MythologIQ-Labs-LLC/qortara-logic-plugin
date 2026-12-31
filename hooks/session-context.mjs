// Local advisory context only. No event input, filesystem, network or subprocess access.
// Reads this plugin's own option values so an option the host did not save is visible; never echoes a raw value.
const options = [
  ['file change review','WRITE_REVIEW',['off','advisory','confirm'],'each native file change needs confirmation'],
  ['execution evidence','EXECUTION_EVIDENCE',['off','on'],'off'],
  ['completion review','COMPLETION_REVIEW',['off','on'],'off'],
  ['compaction continuity','COMPACTION_CONTINUITY',['off','on'],'off']
].map(([label,key,allowed,fallback]) => {
  const value = process.env['CLAUDE_PLUGIN_OPTION_'+key] || '';
  if (!value) return {label,state:'off (not set)'};
  return allowed.includes(value) ? {label,state:value} : {label,state:'setting not recognized ('+fallback+')',invalid:true};
});
const invalid = options.filter(o => o.invalid);
const additionalContext = [
  'Qortara Logic is available through the installed workflows; connection and entitlement are not yet verified.',
  'For software changes, establish the objective and scope, inspect applicable project instructions, and discover the hosted capabilities once per session before relying on a Qortara decision.',
  'Use the planning, implementation and evidence-review agents for bounded independent work when appropriate. Preserve user permissions and distinguish evidence from claims.',
  'This startup reminder is advisory only. It does not approve, deny, execute or meter any action.',
  'Optional checks in effect: '+options.map(o => o.label+' '+o.state).join('; ')+'.',
  'Claude Code can report a successful install without saving an option. If the user expects a check that is not in effect here, tell them, and point them to /plugin configure qortara-logic@qortara-logic-plugin.'
].join(' ');
const resume = process.argv[2] === 'compact' && process.env.CLAUDE_PLUGIN_OPTION_COMPACTION_CONTINUITY === 'on'
  ? ' After compaction, treat the summary as advisory. Reconcile the active initiative with its authorized records, verify actual HEAD and lane ownership, restore outstanding verification obligations and blockers, and do not redispatch uncertain work or infer approvals from memory.'
  : '';
const warning = invalid.length
  ? {systemMessage:'Qortara Logic: '+invalid.map(o => o.label+' '+o.state).join('; ')+'. Choose a listed value with /plugin configure qortara-logic@qortara-logic-plugin.'}
  : {};
console.log(JSON.stringify({...warning,hookSpecificOutput:{hookEventName:'SessionStart',additionalContext:additionalContext+resume}}));
