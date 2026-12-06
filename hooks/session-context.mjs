// Local advisory context only. No input, filesystem, network or subprocess access.
const additionalContext = [
  'Qortara Logic is available through the installed workflows; connection and entitlement are not yet verified.',
  'For software changes, establish the objective and scope, inspect applicable project instructions, and discover the hosted capabilities before relying on a Qortara decision.',
  'Use the planning, implementation and evidence-review agents for bounded independent work when appropriate. Preserve user permissions and distinguish evidence from claims.',
  'This startup reminder is advisory only. It does not approve, deny, execute or meter any action.'
].join(' ');
const resume = process.argv[2] === 'compact' && process.env.CLAUDE_PLUGIN_OPTION_COMPACTION_CONTINUITY === 'on'
  ? ' After compaction, treat the summary as advisory. Reconcile the active initiative with its authorized records, verify actual HEAD and lane ownership, restore outstanding verification obligations and blockers, and do not redispatch uncertain work or infer approvals from memory.'
  : '';
console.log(JSON.stringify({hookSpecificOutput:{hookEventName:'SessionStart',additionalContext:additionalContext+resume}}));
