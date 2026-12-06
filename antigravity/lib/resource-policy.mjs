export const STRATEGIES = ['speed-first', 'cost-first', 'balanced'];
export const POOL_IDS = ['antigravity_gemini', 'antigravity_claude_gpt', 'antigravity_claude', 'qortara_mcp'];

const POOL_LABELS = {
  antigravity_gemini: 'Gemini models',
  antigravity_claude_gpt: 'Claude and GPT models',
  antigravity_claude: 'Claude and GPT models',
  qortara_mcp: 'Qortara Logic MCP'
};

const VALID_FRESHNESS = new Set(['host_reported', 'user_supplied']);
const DEFAULT_MAX_TELEMETRY_AGE_MS = 15 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 60 * 1000;
const ISO_8601_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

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

function validateMetric(value, { isPercentage }) {
  if (value === undefined || value === null || value === 'unknown') {
    return { valid: true, value: 'unknown' };
  }
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { valid: false, reason: 'NON_FINITE_NUMERIC_METRIC' };
  }
  if (value < 0) {
    return { valid: false, reason: 'NEGATIVE_METRIC_OUT_OF_RANGE' };
  }
  if (isPercentage && value > 100) {
    return { valid: false, reason: 'PERCENTAGE_OUT_OF_RANGE' };
  }
  return { valid: true, value };
}

function resolveFreshness(entry, nowMs, maxTelemetryAgeMs) {
  let freshness = VALID_FRESHNESS.has(entry.freshness) ? entry.freshness : 'unknown';
  let observedAt = null;

  if (entry.observedAt !== undefined && entry.observedAt !== null) {
    if (typeof entry.observedAt !== 'string' || !ISO_8601_RE.test(entry.observedAt)) {
      return { valid: false, reason: 'INVALID_OBSERVED_AT_TIMESTAMP' };
    }
    const ts = Date.parse(entry.observedAt);
    if (Number.isNaN(ts)) {
      return { valid: false, reason: 'INVALID_OBSERVED_AT_TIMESTAMP' };
    }
    if (ts - nowMs > MAX_FUTURE_SKEW_MS) {
      return { valid: false, reason: 'FUTURE_TIMESTAMP_SKEW' };
    }
    observedAt = entry.observedAt;
    if (nowMs - ts > maxTelemetryAgeMs) {
      freshness = 'stale';
    }
  } else if (freshness !== 'unknown') {
    // Reported freshness without an observedAt timestamp cannot be verified as current.
    freshness = 'unknown';
  }

  return { valid: true, freshness, observedAt };
}

function normalizeHostPoolTelemetry(entry, nowMs, maxTelemetryAgeMs) {
  if (!entry) {
    return {
      valid: true,
      pool: {
        fiveHourRemainingPct: 'unknown',
        weeklyRemainingPct: 'unknown',
        freshness: 'unknown',
        observedAt: null
      }
    };
  }
  if (typeof entry !== 'object' || Array.isArray(entry)) {
    return { valid: false, reason: 'INVALID_TELEMETRY_ENTRY' };
  }

  const fiveHour = validateMetric(entry.fiveHourRemainingPct, { isPercentage: true });
  if (!fiveHour.valid) return fiveHour;
  const weekly = validateMetric(entry.weeklyRemainingPct, { isPercentage: true });
  if (!weekly.valid) return weekly;

  const fresh = resolveFreshness(entry, nowMs, maxTelemetryAgeMs);
  if (!fresh.valid) return fresh;

  if (fresh.freshness === 'unknown' || fresh.freshness === 'stale') {
    return {
      valid: true,
      pool: {
        fiveHourRemainingPct: 'unknown',
        weeklyRemainingPct: 'unknown',
        freshness: fresh.freshness,
        observedAt: fresh.observedAt
      }
    };
  }

  return {
    valid: true,
    pool: {
      fiveHourRemainingPct: fiveHour.value,
      weeklyRemainingPct: weekly.value,
      freshness: fresh.freshness,
      observedAt: fresh.observedAt
    }
  };
}

function normalizeMcpPoolTelemetry(entry, nowMs, maxTelemetryAgeMs) {
  if (!entry) {
    return {
      valid: true,
      pool: {
        freeTierRemaining: 'unknown',
        prepaidCreditsRemaining: 'unknown',
        mcpAvailable: 'unknown',
        freshness: 'unknown',
        observedAt: null
      }
    };
  }
  if (typeof entry !== 'object' || Array.isArray(entry)) {
    return { valid: false, reason: 'INVALID_TELEMETRY_ENTRY' };
  }

  const freeTier = validateMetric(entry.freeTierRemaining, { isPercentage: false });
  if (!freeTier.valid) return freeTier;
  const prepaid = validateMetric(entry.prepaidCreditsRemaining ?? entry.creditsRemaining, { isPercentage: false });
  if (!prepaid.valid) return prepaid;
  if (entry.mcpAvailable !== undefined && typeof entry.mcpAvailable !== 'boolean') {
    return { valid: false, reason: 'INVALID_MCP_AVAILABLE_FLAG' };
  }

  const fresh = resolveFreshness(entry, nowMs, maxTelemetryAgeMs);
  if (!fresh.valid) return fresh;

  if (fresh.freshness === 'unknown' || fresh.freshness === 'stale') {
    return {
      valid: true,
      pool: {
        freeTierRemaining: 'unknown',
        prepaidCreditsRemaining: 'unknown',
        mcpAvailable: 'unknown',
        freshness: fresh.freshness,
        observedAt: fresh.observedAt
      }
    };
  }

  return {
    valid: true,
    pool: {
      freeTierRemaining: freeTier.value,
      prepaidCreditsRemaining: prepaid.value,
      mcpAvailable: entry.mcpAvailable ?? 'unknown',
      freshness: fresh.freshness,
      observedAt: fresh.observedAt
    }
  };
}

function classifyMcpQuotaState(mcpPool) {
  if (mcpPool.mcpAvailable === false) {
    return 'unavailable';
  }
  const free = mcpPool.freeTierRemaining;
  const paid = mcpPool.prepaidCreditsRemaining;
  if (free === 0 && paid === 0) {
    return 'exhausted';
  }
  if (typeof paid === 'number' && paid > 0) {
    if (typeof free === 'number' && free > 0) {
      return 'free_and_paid_available';
    }
    return free === 0 ? 'paid_credits_only' : 'paid_credits_available_free_unknown';
  }
  if (paid === 0 && typeof free === 'number' && free > 0) {
    return 'free_tier_only';
  }
  if (typeof free === 'number' && free > 0 && paid === 'unknown') {
    return 'free_tier_available_paid_unknown';
  }
  return 'unknown';
}

function isHostPoolExhausted(pool) {
  return pool.fiveHourRemainingPct === 0 || pool.weeklyRemainingPct === 0;
}

/**
 * Advisory resource allocation evaluator across independent Antigravity and Qortara pools.
 * Preserves mandatory gate requirements but cannot attest their execution.
 */
export function evaluateResourceAllocation({
  strategy = 'balanced',
  preferredPool = 'antigravity_gemini',
  riskLevel = 'medium',
  telemetry = {},
  nowMs = Date.now(),
  maxTelemetryAgeMs = DEFAULT_MAX_TELEMETRY_AGE_MS
} = {}) {
  const gateMetadata = {
    advisoryOnly: true,
    mandatoryGateRequirementsPreserved: true,
    gateExecutionAttested: false,
    gateAttestationLimitation:
      'Resource allocation preserves mandatory gate requirements in the plan but does not execute or attest governance/review gates.'
  };

  if (!STRATEGIES.includes(strategy)) {
    return { status: 'BLOCKED', reasonCode: 'INVALID_STRATEGY', ...gateMetadata };
  }
  if (!POOL_IDS.includes(preferredPool)) {
    return { status: 'BLOCKED', reasonCode: 'INVALID_POOL', ...gateMetadata };
  }
  if (!Number.isFinite(nowMs) || !Number.isFinite(maxTelemetryAgeMs) || maxTelemetryAgeMs < 0) {
    return { status: 'BLOCKED', reasonCode: 'INVALID_TELEMETRY', detail: 'INVALID_TIME_BOUNDS', ...gateMetadata };
  }
  if (!telemetry || typeof telemetry !== 'object' || Array.isArray(telemetry)) {
    return { status: 'BLOCKED', reasonCode: 'INVALID_TELEMETRY', detail: 'INVALID_TELEMETRY_OBJECT', ...gateMetadata };
  }

  const geminiNorm = normalizeHostPoolTelemetry(telemetry.antigravity_gemini, nowMs, maxTelemetryAgeMs);
  if (!geminiNorm.valid) {
    return { status: 'BLOCKED', reasonCode: 'INVALID_TELEMETRY', detail: geminiNorm.reason, pool: 'antigravity_gemini', ...gateMetadata };
  }
  const claudeGptInput = telemetry.antigravity_claude_gpt ?? telemetry.antigravity_claude;
  const claudeGptNorm = normalizeHostPoolTelemetry(claudeGptInput, nowMs, maxTelemetryAgeMs);
  if (!claudeGptNorm.valid) {
    return {
      status: 'BLOCKED',
      reasonCode: 'INVALID_TELEMETRY',
      detail: claudeGptNorm.reason,
      pool: telemetry.antigravity_claude_gpt !== undefined ? 'antigravity_claude_gpt' : 'antigravity_claude',
      ...gateMetadata
    };
  }
  const mcpNorm = normalizeMcpPoolTelemetry(telemetry.qortara_mcp, nowMs, maxTelemetryAgeMs);
  if (!mcpNorm.valid) {
    return { status: 'BLOCKED', reasonCode: 'INVALID_TELEMETRY', detail: mcpNorm.reason, pool: 'qortara_mcp', ...gateMetadata };
  }

  const observedPools = {
    antigravity_gemini: geminiNorm.pool,
    antigravity_claude_gpt: claudeGptNorm.pool,
    antigravity_claude: claudeGptNorm.pool,
    qortara_mcp: mcpNorm.pool
  };

  const modelSelectionSemantics = {
    selectableDoesNotImplyDelegatable: true,
    note: 'Model selection in host UI does not establish orchestrator delegation support.'
  };

  const profile = { ...MODEL_PROFILES[strategy] };
  if (riskLevel !== 'low' && riskLevel !== 'medium') {
    profile.architect = 'pro';
    profile.governor = 'pro';
    profile.reviewer = 'pro';
  }

  const mcpQuotaState = classifyMcpQuotaState(observedPools.qortara_mcp);
  const selectedHostExhausted =
    preferredPool !== 'qortara_mcp' && isHostPoolExhausted(observedPools[preferredPool]);
  const mcpExhaustedOrDown = mcpQuotaState === 'exhausted' || mcpQuotaState === 'unavailable';

  if (selectedHostExhausted || mcpExhaustedOrDown) {
    return {
      status: 'EXHAUSTED_PAUSE',
      strategy,
      preferredPool,
      poolLabel: POOL_LABELS[preferredPool],
      observedPools,
      mcpQuotaState,
      autoSubstitutedProvider: false,
      recommendedModels: profile,
      modelSelectionSemantics,
      ...gateMetadata
    };
  }

  const selectedUnknown =
    preferredPool !== 'qortara_mcp' &&
    (observedPools[preferredPool].freshness === 'unknown' ||
      observedPools[preferredPool].freshness === 'stale' ||
      observedPools[preferredPool].fiveHourRemainingPct === 'unknown' ||
      observedPools[preferredPool].weeklyRemainingPct === 'unknown');

  const mcpUnknown =
    mcpQuotaState === 'unknown' ||
    mcpQuotaState === 'free_tier_available_paid_unknown' ||
    mcpQuotaState === 'paid_credits_available_free_unknown';

  return {
    status: selectedUnknown || mcpUnknown ? 'PROCEED_WITH_UNKNOWN_QUOTA' : 'READY',
    strategy,
    preferredPool,
    poolLabel: POOL_LABELS[preferredPool],
    observedPools,
    mcpQuotaState,
    autoSubstitutedProvider: false,
    recommendedModels: profile,
    modelSelectionSemantics,
    ...gateMetadata
  };
}
