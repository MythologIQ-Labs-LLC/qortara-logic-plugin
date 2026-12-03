// Fixed instructions for Claude's own compaction summary; ignore event input.
if (process.env.CLAUDE_PLUGIN_OPTION_COMPACTION_CONTINUITY === 'on') {
  process.stdout.write([
    'For an active Qortara-governed delivery initiative, preserve the current objective, authorized scope and non-goals, controlling policy and authority references, exact base and candidate revisions, worktree and lane ownership, actual test and review receipt references, outstanding obligations and blockers, and next safe action.',
    'Keep partial, failed, stale, deferred, unknown and passed checks distinct. Preserve unresolved dependencies and approval requirements. Do not turn a plan, summary or agent claim into an execution receipt or authorization.',
    'Do not reproduce secrets, raw credentials, source code or tool payloads in the summary. Retain only necessary evidence references and reread authorized canonical records after compaction. If there is no active delivery initiative, summarize normally.'
  ].join('\n')+'\n');
}
