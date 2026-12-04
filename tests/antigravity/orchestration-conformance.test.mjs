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
  validateHandoff,
  createResumableCheckpoint
} from '../../antigravity/lib/orchestration-adapter.mjs';
import {
  evaluateResourceAllocation,
  STRATEGIES,
  POOL_IDS
} from '../../antigravity/lib/resource-policy.mjs';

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
  assert.equal(plan.executionMode, 'serial_fallback');
  assert.equal(plan.waves.length, 2);
});

test('orchestration adapter fans out read-only discovery, splits by maxConcurrency, and orders disjoint write lanes', () => {
  const plan = planGovernedExecution({
    baseRevision: 'abc1234',
    tasks: [
      { id: 'scan-1', role: 'architect', mode: 'read', writablePaths: [], dependsOn: [] },
      { id: 'scan-2', role: 'governor', mode: 'read', writablePaths: [], dependsOn: [] },
      { id: 'impl-a', role: 'implementer', mode: 'write', writablePaths: ['antigravity/a.mjs'], dependsOn: ['scan-1', 'scan-2'], actorId: 'impl-1' },
      { id: 'impl-b', role: 'implementer', mode: 'write', writablePaths: ['antigravity/b.mjs'], dependsOn: ['scan-1', 'scan-2'], actorId: 'impl-2' },
      { id: 'review', role: 'reviewer', mode: 'read', writablePaths: [], dependsOn: ['impl-a', 'impl-b'], actorId: 'reviewer-1' }
    ],
    hostCapabilities: { subagents: 'supported', worktreeShare: 'supported' },
    maxConcurrency: 1
  });

  assert.equal(plan.status, 'READY');
  assert.equal(plan.executionMode, 'bounded_parallel');
  assert.equal(plan.waves.length, 5);
});

test('orchestration adapter refuses overlapping, traversal, case-colliding, or empty write scopes and duplicate dispatch', () => {
  const cases = [
    [
      { id: 'w1', role: 'implementer', mode: 'write', writablePaths: ['antigravity/lib/'], dependsOn: [] },
      { id: 'w2', role: 'implementer', mode: 'write', writablePaths: ['antigravity/lib/resource-policy.mjs'], dependsOn: [] }
    ],
    [
      { id: 'w1', role: 'implementer', mode: 'write', writablePaths: ['antigravity/lib/../lib/a.mjs'], dependsOn: [] },
      { id: 'w2', role: 'implementer', mode: 'write', writablePaths: ['Antigravity/lib/a.mjs'], dependsOn: [] }
    ],
    [
      { id: 'w1', role: 'implementer', mode: 'write', writablePaths: ['.'], dependsOn: [] },
      { id: 'w2', role: 'implementer', mode: 'write', writablePaths: ['antigravity/a.mjs'], dependsOn: [] }
    ],
    [
      { id: 'w1', role: 'implementer', mode: 'write', writablePaths: [], dependsOn: [] },
      { id: 'w2', role: 'implementer', mode: 'write', writablePaths: ['antigravity/a.mjs'], dependsOn: [] }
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

test('orchestration adapter enforces independent read-only ordered reviewer at all risk levels', () => {
  const selfReviewLow = planGovernedExecution({
    baseRevision: 'abc1234',
    riskLevel: 'low',
    tasks: [
      { id: 'impl', role: 'implementer', mode: 'write', writablePaths: ['antigravity/x.mjs'], dependsOn: [], actorId: 'agent-1' },
      { id: 'rev', role: 'reviewer', mode: 'read', writablePaths: [], dependsOn: ['impl'], actorId: 'agent-1' }
    ],
    hostCapabilities: { subagents: 'supported' }
  });
  assert.equal(selfReviewLow.status, 'BLOCKED');
  assert.equal(selfReviewLow.reasonCode, 'REVIEWER_NOT_INDEPENDENT');

  const missingWriterActor = planGovernedExecution({
    baseRevision: 'abc1234',
    riskLevel: 'high',
    tasks: [
      { id: 'impl', role: 'implementer', mode: 'write', writablePaths: ['antigravity/x.mjs'], dependsOn: [] },
      { id: 'rev', role: 'reviewer', mode: 'read', writablePaths: [], dependsOn: ['impl'], actorId: 'rev-1' }
    ],
    hostCapabilities: { subagents: 'supported' }
  });
  assert.equal(missingWriterActor.status, 'BLOCKED');
  assert.equal(missingWriterActor.reasonCode, 'REVIEWER_NOT_INDEPENDENT');

  const unorderedReviewer = planGovernedExecution({
    baseRevision: 'abc1234',
    riskLevel: 'high',
    tasks: [
      { id: 'impl', role: 'implementer', mode: 'write', writablePaths: ['antigravity/x.mjs'], dependsOn: [], actorId: 'impl-1' },
      { id: 'rev', role: 'reviewer', mode: 'read', writablePaths: [], dependsOn: [], actorId: 'rev-1' }
    ],
    hostCapabilities: { subagents: 'supported' }
  });
  assert.equal(unorderedReviewer.status, 'BLOCKED');
  assert.equal(unorderedReviewer.reasonCode, 'REVIEWER_NOT_ORDERED_AFTER_WRITER');

  const plannerExecutorOnly = planGovernedExecution({
    baseRevision: 'abc1234',
    riskLevel: 'critical',
    tasks: [
      { id: 'impl', role: 'implementer', mode: 'write', writablePaths: ['antigravity/x.mjs'], dependsOn: [], actorId: 'executor-1' }
    ],
    hostCapabilities: { subagents: 'supported' }
  });
  assert.equal(plannerExecutorOnly.status, 'BLOCKED');
  assert.equal(plannerExecutorOnly.reasonCode, 'MISSING_INDEPENDENT_REVIEW');
});

test('orchestration adapter rejects cycles, missing deps, invalid bounds, stale/forged handoffs, and bounds fan-out/depth/retries', () => {
  assert.equal(
    planGovernedExecution({ baseRevision: '', tasks: [] }).reasonCode,
    'MISSING_BASE_REVISION'
  );
  assert.equal(
    planGovernedExecution({ baseRevision: 'rev-2', tasks: [], maxConcurrency: 0 }).reasonCode,
    'INVALID_CONCURRENCY_BOUND'
  );
  assert.equal(
    planGovernedExecution({ baseRevision: 'rev-2', tasks: [], depth: 4, maxDepth: 3 }).reasonCode,
    'MAX_DEPTH_EXCEEDED'
  );
  assert.equal(
    planGovernedExecution({ baseRevision: 'rev-2', tasks: [], retriesUsed: 3, maxRetries: 2 }).reasonCode,
    'RETRY_BUDGET_EXCEEDED'
  );
  assert.equal(
    planGovernedExecution({
      baseRevision: 'rev-2',
      tasks: [{ id: 'a', role: 'verifier', mode: 'read', dependsOn: ['missing'] }]
    }).reasonCode,
    'MISSING_DEPENDENCY'
  );
  assert.equal(
    planGovernedExecution({
      baseRevision: 'rev-2',
      tasks: [
        { id: 'a', role: 'verifier', mode: 'read', dependsOn: ['b'] },
        { id: 'b', role: 'verifier', mode: 'read', dependsOn: ['a'] }
      ]
    }).reasonCode,
    'DEPENDENCY_CYCLE'
  );

  assert.equal(validateHandoff().reasonCode, 'MISSING_HANDOFF_REVISION');
  assert.equal(
    validateHandoff({
      expectedRevision: 'rev-2',
      handoff: { taskId: 't1', baseRevision: 'rev-1', digest: 'sha256:abc' },
      expectedDigest: 'sha256:abc'
    }).reasonCode,
    'STALE_REVISION'
  );
  assert.equal(
    validateHandoff({
      expectedRevision: 'rev-2',
      handoff: { taskId: 't1', baseRevision: 'rev-2', digest: 'sha256:tampered' },
      expectedDigest: 'sha256:abc'
    }).reasonCode,
    'DIGEST_MISMATCH'
  );

  const overFanout = planGovernedExecution({
    baseRevision: 'rev-2',
    tasks: Array.from({ length: 10 }, (_, i) => ({
      id: `t${i}`, role: 'verifier', mode: 'read', writablePaths: [], dependsOn: []
    })),
    hostCapabilities: { subagents: 'supported' },
    maxFanOut: 4
  });
  assert.equal(overFanout.status, 'BLOCKED');
  assert.equal(overFanout.reasonCode, 'FAN_OUT_EXCEEDED');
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

test('resource policy separates Gemini, Claude, and Qortara MCP pools, handles stale/negative telemetry, and never relaxes gates', () => {
  assert.deepEqual(STRATEGIES, ['speed-first', 'cost-first', 'balanced']);
  assert.ok(POOL_IDS.includes('antigravity_gemini'));
  assert.ok(POOL_IDS.includes('antigravity_claude'));
  assert.ok(POOL_IDS.includes('qortara_mcp'));

  assert.equal(evaluateResourceAllocation({ strategy: 'yolo' }).reasonCode, 'INVALID_STRATEGY');
  assert.equal(evaluateResourceAllocation({ preferredPool: 'unknown_pool' }).reasonCode, 'INVALID_POOL');

  const claudeExhausted = evaluateResourceAllocation({
    strategy: 'speed-first',
    preferredPool: 'antigravity_claude',
    riskLevel: 'high',
    telemetry: {
      antigravity_claude: { fiveHourRemainingPct: 0, weeklyRemainingPct: 40, freshness: 'host_reported' },
      antigravity_gemini: { fiveHourRemainingPct: 80, weeklyRemainingPct: 90, freshness: 'host_reported' },
      qortara_mcp: { creditsRemaining: 100, freshness: 'host_reported' }
    }
  });
  assert.equal(claudeExhausted.status, 'EXHAUSTED_PAUSE');
  assert.equal(claudeExhausted.autoSubstitutedProvider, false);
  assert.equal(claudeExhausted.mandatoryGatesEnforced, true);

  const negativeMcp = evaluateResourceAllocation({
    strategy: 'balanced',
    preferredPool: 'antigravity_gemini',
    telemetry: {
      antigravity_gemini: { fiveHourRemainingPct: 50, freshness: 'host_reported' },
      qortara_mcp: { creditsRemaining: -1, freshness: 'host_reported' }
    }
  });
  assert.equal(negativeMcp.status, 'EXHAUSTED_PAUSE');

  const staleTelemetry = evaluateResourceAllocation({
    strategy: 'cost-first',
    preferredPool: 'antigravity_gemini',
    riskLevel: 'high',
    telemetry: {
      antigravity_gemini: { fiveHourRemainingPct: 80, freshness: 'stale' },
      qortara_mcp: { creditsRemaining: 50, freshness: 'host_reported' }
    }
  });
  assert.equal(staleTelemetry.status, 'PROCEED_WITH_UNKNOWN_QUOTA');
  assert.equal(staleTelemetry.observedPools.antigravity_gemini.fiveHourRemainingPct, 'unknown');
  assert.equal(staleTelemetry.mandatoryGatesEnforced, true);
  assert.equal(staleTelemetry.recommendedModels.reviewer, 'pro');
});
