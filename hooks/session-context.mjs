// Local advisory context only. No input, filesystem, network or subprocess access.
const additionalContext = [
  'Qortara Logic is available through the installed workflows; connection and entitlement are not yet verified.',
  'For software changes, establish the objective and scope, inspect applicable project instructions, and discover the hosted capabilities before relying on a Qortara decision.',
  'Use the planning, implementation and evidence-review agents for bounded independent work when appropriate. Preserve user permissions and distinguish evidence from claims.',
  'This startup reminder is advisory only. It does not approve, deny, execute or meter any action.'
].join(' ');
console.log(JSON.stringify({hookSpecificOutput:{hookEventName:'SessionStart',additionalContext}}));
