// Optional host-native file-write review; does not consume or forward hook input.
const mode = process.env.CLAUDE_PLUGIN_OPTION_WRITE_REVIEW ?? 'off';
const context = 'Qortara file-change review: verify the authorized scope and applicable repository rules before editing. This is a local reminder, not a canonical policy verdict.';
if (mode === 'advisory' || mode === 'confirm') {
  const output = {hookEventName:'PreToolUse',additionalContext:context};
  if (mode === 'confirm') {
    output.permissionDecision = 'ask';
    output.permissionDecisionReason = 'Qortara file-change review is enabled. Confirm this action is within the authorized scope.';
  }
  console.log(JSON.stringify({hookSpecificOutput:output}));
} else if (mode === 'off' || mode === '') {
  console.log('{}');
} else {
  // Someone chose a value, so an unrecognized one asks rather than silently leaving review off.
  const reason='The Qortara file-change review setting is not a recognized value, so confirmation is requested. Choose off, advisory or confirm with /plugin configure qortara-logic@qortara-logic-plugin.';
  console.log(JSON.stringify({systemMessage:reason,hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'ask',permissionDecisionReason:reason}}));
}
