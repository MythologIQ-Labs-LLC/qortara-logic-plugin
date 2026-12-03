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
} else if (mode === 'off' || mode === undefined || mode === '') {
  console.log('{}');
} else {
  console.log(JSON.stringify({systemMessage:'Qortara file-change review configuration is invalid; review is not active.'}));
}
