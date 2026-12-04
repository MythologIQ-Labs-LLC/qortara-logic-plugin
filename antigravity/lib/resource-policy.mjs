export const STRATEGIES = ['speed-first', 'cost-first', 'balanced'];
export const POOL_IDS = ['antigravity_gemini', 'antigravity_claude', 'qortara_mcp'];

const VALID_FRESHNESS = new Set(['host_reported', 'user_supplied']);

const MODEL_PROFILES = {
  'speed-first': {
    architect: 'pro',
    governor: 'pro',
    implementer: 'flash',
    reviewer: 'pro',
    verifier: 'flash',
    reconciler: 'flash',
    maxConcurrency: 4
  },
  'cost-first': {
    architect: 'inherit',
    governor: 'inherit',
    implementer: 'flash',
    reviewer: 'pro',
    verifier: 'flash',
    reconciler: 'flash',
    maxConcurrency: 1
  },
  balanced: {
    architect: 'pro',
    governor: 'pro',
    implementer: 'inherit',
    reviewer: 'pro',
    verifier: 'flash',
    reconciler: 'flash',
    maxConcurrency: 2
  }
};

function normalizePoolTelemetry(entry) {
  if (!entry || !VALID_FRESHNESS.has(entry.freshness)) {
    return {
      fiveHourRemainingPct: 'unknown',
      weeklyRemainingPct: 'unknown',
      creditsRemaining: 'unknown',
      freshness: 'unknown'
    };
  }
  return {
    fiveHourRemainingPct: entry.fiveHourRemainingPct ?? 'unknown',
    weeklyRemainingPct: entry.weeklyRemainingPct ?? 'unknown',
    creditsRemaining: entry.creditsRemaining ?? 'unknown',
    freshness: entry.freshness
  };
}

function isPoolExhausted(pool) {
  return (
    (typeof pool.fiveHourRemainingPct === 'number' && pool.fiveHourRemainingPct <= 0) ||
    (typeof pool.weeklyRemainingPct === 'number' && pool.weeklyRemainingPct <= 0) ||
    (typeof pool.creditsRemaining === 'number' && pool.creditsRemaining <= 0)
  );
}

function hasPoolUnknownMetric(pool, isMcp) {
  if (pool.freshness === 'unknown') return true;
  if (isMcp) return pool.creditsRemaining === 'unknown';
  return pool.fiveHourRemainingPct === 'unknown' && pool.weeklyRemainingPct === 'unknown';
}

/**
 * Evaluates resource allocation across independent Antigravity and Qortara pools.
 * Never relaxes mandatory gates or substitutes providers without authorization.
 */
export function evaluateResourceAllocation({
  strategy = 'balanced',
  preferredPool = 'antigravity_gemini',
  riskLevel = 'medium',
  telemetry = {}
} = {}) {
  if (!STRATEGIES.includes(strategy)) {
    return { status: 'BLOCKED', reasonCode: 'INVALID_STRATEGY', mandatoryGatesEnforced: true };
  }
  if (!POOL_IDS.includes(preferredPool)) {
    return { status: 'BLOCKED', reasonCode: 'INVALID_POOL', mandatoryGatesEnforced: true };
  }

  const observedPools = {};
  for (const poolId of POOL_IDS) {
    observedPools[poolId] = normalizePoolTelemetry(telemetry[poolId]);
  }

  const selectedPool = observedPools[preferredPool];
  const mcpPool = observedPools.qortara_mcp;
  const profile = { ...MODEL_PROFILES[strategy] };

  // High-risk work always keeps pro-tier reasoning for architecture, governance, and review
  if (riskLevel === 'high') {
    profile.architect = 'pro';
    profile.governor = 'pro';
    profile.reviewer = 'pro';
  }

  if (isPoolExhausted(selectedPool) || isPoolExhausted(mcpPool)) {
    return {
      status: 'EXHAUSTED_PAUSE',
      strategy,
      preferredPool,
      observedPools,
      autoSubstitutedProvider: false,
      mandatoryGatesEnforced: true,
      recommendedModels: profile
    };
  }

  const hasUnknown =
    hasPoolUnknownMetric(selectedPool, preferredPool === 'qortara_mcp') ||
    hasPoolUnknownMetric(mcpPool, true);

  return {
    status: hasUnknown ? 'PROCEED_WITH_UNKNOWN_QUOTA' : 'READY',
    strategy,
    preferredPool,
    observedPools,
    autoSubstitutedProvider: false,
    mandatoryGatesEnforced: true,
    recommendedModels: profile
  };
}
