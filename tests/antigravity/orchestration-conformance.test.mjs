import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CONTRACT_VERSION,
  ADAPTER_VERSION,
  discoverHostCapabilities,
  classifyCapability
} from '../../antigravity/lib/capability-discovery.mjs';
import {
  planGovernedExecution,
  validateWritablePath,
  validateHandoff,
  createResumableCheckpoint
} from '../../antigravity/lib/orchestration-adapter.mjs';
import {
  evaluateResourceAllocation,
  STRATEGIES,
  POOL_IDS
} from '../../antigravity/lib/resource-policy.mjs';

const VALID_PROVENANCE = {
  source: 'git:HEAD',
  capturedAt: '2026-12-04T17:50:00Z'
};

test('capability discovery pins versions and classifies supported, advisory, unavailable, and not_established', () => {
  assert.ok(CONTRACT_VERSION);
  assert.ok(ADAPTER_VERSION);
  assert.equal(classifyCapability({ available: true, enforceable: true }), 'supported');
  assert.equal(classifyCapability({ available: true, enforceable: false }), 'advisory');
  assert.equal(classifyCapability({ available: true }), 'not_established');
  assert.equal(classifyCapability({ available: false }), 'unavailable');
  assert.equal(classifyCapability({}), 'not_established');

  const matrix = discoverHostCapabilities({
    hostVersion: 'antigravity-2.0',
    nativePrimitives: {
      subagents: { available: true, enforceable: true },
      worktreeShare: { available: true, enforceable: true },
      swarm: { available: true, enforceable: false },
      programmaticQuotaReadback: { available: false }
    },
    mcpCapabilities: {
      reachable: true,
      authenticated: true,
      tools: ['qortara_capabilities', 'qortara_policy_evaluate']
    }
  });

  assert.equal(matrix.contractVersion, CONTRACT_VERSION);
  assert.equal(matrix.adapterVersion, ADAPTER_VERSION);
  assert.equal(matrix.host.subagents, 'supported');
  assert.equal(matrix.host.swarm, 'advisory');
  assert.equal(matrix.host.programmaticQuotaReadback, 'unavailable');
  assert.equal(matrix.mcp.status, 'supported');
});

test('single-writer and multi-writer plans reject POSIX and Windows adversarial writable paths and symlink aliases', () => {
  const adversarialPaths = [
    '/etc/passwd',
    '//server/share/file.js',
    '\\\\server\\share\\file.js',
    'C:\\dev\\file.js',
    'C:relative.js',
    'c:/Users/test/file.js',
    '\\\\?\\C:\\foo',
    '~/secret.txt',
    '../outside.js',
    'antigravity/../../outside.js',
    '.',
    './',
    'antigravity/*',
    'antigravity/file?.mjs',
    'antigravity/CON',
    'antigravity/nul.txt',
    'antigravity/file.txt:ads',
    'antigravity/trailing-space ',
    'antigravity/trailing-dot.',
    'antigravity/\x00null.js',
    '  antigravity/untrimmed.js',
    ''
  ];

  for (const badPath of adversarialPaths) {
    assert.equal(validateWritablePath(badPath).valid, false, `Expected validateWritablePath to reject: ${JSON.stringify(badPath)}`);

    const singlePlan = planGovernedExecution({
      baseRevision: 'abc1234',
      tasks: [
        { id: 'single-w', role: 'implementer', mode: 'write', writablePaths: [badPath], dependsOn: [] }
      ],
      hostCapabilities: { subagents: 'supported' }
    });
    assert.equal(singlePlan.status, 'BLOCKED');
    assert.equal(singlePlan.reasonCode, 'INVALID_WRITABLE_SCOPE');

    const multiPlan = planGovernedExecution({
      baseRevision: 'abc1234',
      tasks: [
        { id: 'good-w', role: 'implementer', mode: 'write', writablePaths: ['antigravity/safe.mjs'], dependsOn: [] },
        { id: 'bad-w', role: 'implementer', mode: 'write', writablePaths: [badPath], dependsOn: [] }
      ],
      hostCapabilities: { subagents: 'supported' }
    });
    assert.equal(multiPlan.status, 'BLOCKED');
    assert.equal(multiPlan.reasonCode, 'INVALID_WRITABLE_SCOPE');
  }

  // Symlink / blocked alias must block exact, child, and enclosing parent paths
  for (const candidate of ['antigravity/linked-dir', 'antigravity/linked-dir/sub/secret.js', 'antigravity']) {
    const blocked = planGovernedExecution({
      baseRevision: 'abc1234',
      symlinkPaths: ['antigravity/linked-dir'],
      tasks: [
        { id: 'w', role: 'implementer', mode: 'write', writablePaths: [candidate], dependsOn: [] }
      ],
      hostCapabilities: { subagents: 'supported' }
    });
    assert.equal(blocked.status, 'BLOCKED');
    assert.equal(blocked.reasonCode, 'INVALID_WRITABLE_SCOPE');
    assert.equal(blocked.detail, 'UNSAFE_FILESYSTEM_ALIAS');
  }
});

test('orchestration adapter rejects invalid task modes, read tasks with writablePaths, and untrimmed self-review actorId', () => {
  assert.equal(
    planGovernedExecution({
      baseRevision: 'abc1234',
      tasks: [{ id: 'w1', role: 'implementer', mode: 'WRITE', writablePaths: ['/etc/passwd'], dependsOn: [] }]
    }).reasonCode,
    'INVALID_TASK_MODE'
  );

  assert.equal(
    planGovernedExecution({
      baseRevision: 'abc1234',
      tasks: [{ id: 'r1', role: 'architect', mode: 'read', writablePaths: ['antigravity/a.mjs'], dependsOn: [] }]
    }).reasonCode,
    'READ_TASK_WITH_WRITABLE_PATHS'
  );

  assert.equal(
    planGovernedExecution({
      baseRevision: 'abc1234',
      riskLevel: 'high',
      tasks: [
        { id: 'impl', role: 'implementer', mode: 'write', writablePaths: ['antigravity/a.mjs'], dependsOn: [], actorId: 'agent-1' },
        { id: 'rev', role: 'reviewer', mode: 'read', writablePaths: [], dependsOn: ['impl'], actorId: ' agent-1 ' }
      ]
    }).reasonCode,
    'REVIEWER_NOT_INDEPENDENT'
  );
});

test('orchestration adapter falls back to serial execution when multi-agent is unavailable', () => {
  const plan = planGovernedExecution({
    baseRevision: 'abc1234',
    tasks: [
      { id: 't1', role: 'implementer', mode: 'write', writablePaths: ['antigravity/a.mjs'], dependsOn: [] },
      { id: 't2', role: 'implementer', mode: 'write', writablePaths: ['antigravity/b.mjs'], dependsOn: [] }
    ],
    hostCapabilities: { subagents: 'unavailable', swarm: 'unavailable' }
  });

  assert.equal(plan.status, 'READY');
  assert.equal(plan.advisoryOnly, true);
  assert.equal(plan.executionMode, 'serial_fallback');
  assert.equal(plan.waves.length, 2);
});

test('orchestration adapter distinguishes logical role separation from authenticated principal identity', () => {
  const plan = planGovernedExecution({
    baseRevision: 'abc1234',
    riskLevel: 'high',
    tasks: [
      { id: 'impl-a', role: 'implementer', mode: 'write', writablePaths: ['antigravity/a.mjs'], dependsOn: [], actorId: 'impl-1' },
      { id: 'review', role: 'reviewer', mode: 'read', writablePaths: [], dependsOn: ['impl-a'], actorId: 'reviewer-1' }
    ],
    hostCapabilities: { subagents: 'supported' }
  });

  assert.equal(plan.status, 'READY');
  assert.equal(plan.reviewSeparation.logicalRoleSeparation, 'satisfied');
  assert.equal(plan.reviewSeparation.principalIdentityStatus, 'AGENT_PRINCIPAL_NOT_ESTABLISHED');
  assert.equal(plan.reviewSeparation.governanceQualifiedIndependence, false);
  assert.equal(plan.reviewSeparation.separateSessionReviewHandoffRequired, true);
  assert.match(plan.scopeValidationLimitation, /Supplied-inventory path\/alias validation only/);
});

test('orchestration adapter refuses overlapping or case-colliding write scopes and duplicate dispatch', () => {
  const cases = [
    [
      { id: 'w1', role: 'implementer', mode: 'write', writablePaths: ['antigravity/lib/'], dependsOn: [] },
      { id: 'w2', role: 'implementer', mode: 'write', writablePaths: ['antigravity/lib/resource-policy.mjs'], dependsOn: [] }
    ],
    [
      { id: 'w1', role: 'implementer', mode: 'write', writablePaths: ['antigravity/lib/a.mjs'], dependsOn: [] },
      { id: 'w2', role: 'implementer', mode: 'write', writablePaths: ['Antigravity/lib/a.mjs'], dependsOn: [] }
    ]
  ];

  for (const tasks of cases) {
    const res = planGovernedExecution({
      baseRevision: 'abc1234',
      tasks,
      hostCapabilities: { subagents: 'supported' }
    });
    assert.equal(res.status, 'BLOCKED');
    assert.equal(res.reasonCode, 'OVERLAPPING_WRITE_SCOPE');
  }

  const duplicate = planGovernedExecution({
    baseRevision: 'abc1234',
    tasks: [
      { id: 'dup', role: 'verifier', mode: 'read', writablePaths: [], dependsOn: [] },
      { id: 'dup', role: 'verifier', mode: 'read', writablePaths: [], dependsOn: [] }
    ],
    hostCapabilities: { subagents: 'supported' }
  });
  assert.equal(duplicate.status, 'BLOCKED');
  assert.equal(duplicate.reasonCode, 'DUPLICATE_TASK_ID');
});

test('validateHandoff requires trusted revision, digest, strict ISO provenance, and returns explicit limitations', () => {
  assert.equal(validateHandoff().reasonCode, 'MISSING_EXPECTED_REVISION');
  assert.equal(validateHandoff({ expectedRevision: 'rev-2' }).reasonCode, 'MISSING_EXPECTED_DIGEST');
  assert.equal(
    validateHandoff({ expectedRevision: 'rev-2', expectedDigest: 'sha256:abc', handoff: 'bad' }).reasonCode,
    'INVALID_HANDOFF'
  );
  assert.equal(
    validateHandoff({
      expectedRevision: 'rev-2',
      expectedDigest: 'sha256:abc',
      handoff: { taskId: 't1', baseRevision: 'rev-2', digest: 'sha256:abc', provenance: { source: 'git', capturedAt: 'hello 2026' } }
    }).reasonCode,
    'MISSING_OR_INVALID_PROVENANCE'
  );
  assert.equal(
    validateHandoff({
      expectedRevision: 'rev-2',
      expectedDigest: 'sha256:abc',
      handoff: { taskId: 't1', baseRevision: 'rev-1', digest: 'sha256:abc', provenance: VALID_PROVENANCE }
    }).reasonCode,
    'STALE_REVISION'
  );
  assert.equal(
    validateHandoff({
      expectedRevision: 'rev-2',
      expectedDigest: 'sha256:abc',
      handoff: { taskId: 't1', baseRevision: 'rev-2', digest: 'sha256:bad', provenance: VALID_PROVENANCE }
    }).reasonCode,
    'DIGEST_MISMATCH'
  );

  const valid = validateHandoff({
    expectedRevision: 'rev-2',
    expectedDigest: 'sha256:abc',
    handoff: { taskId: 't1', baseRevision: 'rev-2', digest: 'sha256:abc', provenance: VALID_PROVENANCE }
  });
  assert.equal(valid.valid, true);
  assert.ok(Array.isArray(valid.evidenceLimitations) && valid.evidenceLimitations.length >= 2);
});

test('resumable checkpoint preserves source-bound state on cancellation or failure', () => {
  const checkpoint = createResumableCheckpoint({
    taskId: 'impl-a',
    baseRevision: 'abc1234',
    reason: 'USER_CANCELED',
    completedSteps: ['orient', 'govern'],
    pendingSteps: ['deliver', 'assure'],
    evidenceRefs: ['tests/antigravity/plugin-manifest.test.mjs']
  });
  assert.equal(checkpoint.status, 'SUSPENDED');
  assert.equal(checkpoint.requiresRevalidationOnResume, true);
  assert.equal(checkpoint.baseRevision, 'abc1234');
});

test('resource policy validates telemetry, distinguishes free vs paid MCP credits, and never claims gate attestation', () => {
  assert.deepEqual(STRATEGIES, ['speed-first', 'cost-first', 'balanced']);
  assert.ok(POOL_IDS.includes('antigravity_gemini'));
  assert.ok(POOL_IDS.includes('antigravity_claude_gpt'));
  assert.ok(POOL_IDS.includes('antigravity_claude'));
  assert.ok(POOL_IDS.includes('qortara_mcp'));

  const nowMs = Date.parse('2026-12-04T17:50:00Z');

  for (const badVal of [101, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(
      evaluateResourceAllocation({
        nowMs,
        telemetry: { antigravity_gemini: { fiveHourRemainingPct: badVal, freshness: 'host_reported', observedAt: '2026-12-04T17:48:00Z' } }
      }).reasonCode,
      'INVALID_TELEMETRY'
    );
  }

  assert.equal(
    evaluateResourceAllocation({ nowMs: 'not-a-ms', telemetry: {} }).reasonCode,
    'INVALID_TELEMETRY'
  );
  assert.equal(
    evaluateResourceAllocation({
      nowMs,
      telemetry: { antigravity_gemini: { fiveHourRemainingPct: 50, freshness: 'host_reported', observedAt: '2026-12-04T18:00:00Z' } }
    }).reasonCode,
    'INVALID_TELEMETRY'
  );

  // Omitted observedAt downgrades freshness to unknown
  const omittedObservedAt = evaluateResourceAllocation({
    nowMs,
    telemetry: {
      antigravity_gemini: { fiveHourRemainingPct: 80, freshness: 'host_reported' },
      qortara_mcp: { freeTierRemaining: 10, prepaidCreditsRemaining: 10, freshness: 'host_reported', observedAt: '2026-12-04T17:48:00Z' }
    }
  });
  assert.equal(omittedObservedAt.status, 'PROCEED_WITH_UNKNOWN_QUOTA');
  assert.equal(omittedObservedAt.observedPools.antigravity_gemini.freshness, 'unknown');

  // Zero prepaid credits with positive free tier stays READY (free_tier_only)
  const freeTierOnly = evaluateResourceAllocation({
    strategy: 'balanced',
    preferredPool: 'antigravity_gemini',
    nowMs,
    telemetry: {
      antigravity_gemini: { fiveHourRemainingPct: 80, weeklyRemainingPct: 90, freshness: 'host_reported', observedAt: '2026-12-04T17:48:00Z' },
      qortara_mcp: { freeTierRemaining: 25, prepaidCreditsRemaining: 0, freshness: 'host_reported', observedAt: '2026-12-04T17:48:00Z' }
    }
  });
  assert.equal(freeTierOnly.status, 'READY');
  assert.equal(freeTierOnly.mcpQuotaState, 'free_tier_only');
  assert.equal(freeTierOnly.mandatoryGatesEnforced, undefined);
  assert.equal(freeTierOnly.mandatoryGateRequirementsPreserved, true);
  assert.equal(freeTierOnly.gateExecutionAttested, false);

  // Positive prepaid credits with unknown free tier -> paid_credits_available_free_unknown + PROCEED_WITH_UNKNOWN_QUOTA
  const paidPositiveFreeUnknown = evaluateResourceAllocation({
    strategy: 'balanced',
    preferredPool: 'antigravity_gemini',
    nowMs,
    telemetry: {
      antigravity_gemini: { fiveHourRemainingPct: 80, weeklyRemainingPct: 90, freshness: 'host_reported', observedAt: '2026-12-04T17:48:00Z' },
      qortara_mcp: { prepaidCreditsRemaining: 50, freshness: 'host_reported', observedAt: '2026-12-04T17:48:00Z' }
    }
  });
  assert.equal(paidPositiveFreeUnknown.status, 'PROCEED_WITH_UNKNOWN_QUOTA');
  assert.equal(paidPositiveFreeUnknown.mcpQuotaState, 'paid_credits_available_free_unknown');

  // Both freeTierRemaining === 0 AND prepaidCreditsRemaining === 0 -> EXHAUSTED_PAUSE
  const bothZero = evaluateResourceAllocation({
    strategy: 'balanced',
    preferredPool: 'antigravity_gemini',
    nowMs,
    telemetry: {
      antigravity_gemini: { fiveHourRemainingPct: 80, freshness: 'host_reported', observedAt: '2026-12-04T17:48:00Z' },
      qortara_mcp: { freeTierRemaining: 0, prepaidCreditsRemaining: 0, freshness: 'host_reported', observedAt: '2026-12-04T17:48:00Z' }
    }
  });
  assert.equal(bothZero.status, 'EXHAUSTED_PAUSE');
  assert.equal(bothZero.mcpQuotaState, 'exhausted');

  // Single unknown host window (5h known, weekly unknown) must NOT return READY
  const singleUnknownWindow = evaluateResourceAllocation({
    strategy: 'balanced',
    preferredPool: 'antigravity_claude_gpt',
    nowMs,
    telemetry: {
      antigravity_claude_gpt: { fiveHourRemainingPct: 80, freshness: 'host_reported', observedAt: '2026-12-04T17:48:00Z' },
      qortara_mcp: { freeTierRemaining: 10, prepaidCreditsRemaining: 10, freshness: 'host_reported', observedAt: '2026-12-04T17:48:00Z' }
    }
  });
  assert.equal(singleUnknownWindow.status, 'PROCEED_WITH_UNKNOWN_QUOTA');
  assert.equal(singleUnknownWindow.poolLabel, 'Claude and GPT models');
  assert.equal(singleUnknownWindow.modelSelectionSemantics.selectableDoesNotImplyDelegatable, true);
});
