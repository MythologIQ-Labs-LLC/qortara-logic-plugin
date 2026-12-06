import path from 'node:path';

const WINDOWS_RESERVED_NAMES = new Set([
  'con', 'prn', 'aux', 'nul',
  'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9'
]);

const CONTROL_CHARS_RE = /[\x00-\x1f\x7f]/;
const DRIVE_PREFIX_RE = /^[a-zA-Z]:/;
const GLOB_CHARS_RE = /[*?[\]{}]/;
const ISO_8601_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function isValidIsoTimestamp(value) {
  return typeof value === 'string' && ISO_8601_RE.test(value) && !Number.isNaN(Date.parse(value));
}

/**
 * Validates a single writable path for a task (POSIX + Windows adversarial checks).
 * @param {unknown} rawPath
 * @param {Set<string>} blockedAliasSet
 * @returns {{ valid: true, normalized: string } | { valid: false, reason: string, path: unknown }}
 */
export function validateWritablePath(rawPath, blockedAliasSet = new Set()) {
  if (typeof rawPath !== 'string') {
    return { valid: false, reason: 'NON_STRING_PATH', path: rawPath };
  }
  const trimmed = rawPath.trim();
  if (!trimmed || trimmed !== rawPath) {
    return { valid: false, reason: 'BLANK_OR_UNTRIMMED_PATH', path: rawPath };
  }
  if (CONTROL_CHARS_RE.test(rawPath)) {
    return { valid: false, reason: 'CONTROL_CHARACTER_IN_PATH', path: rawPath };
  }
  if (rawPath.startsWith('/') || rawPath.startsWith('\\')) {
    return { valid: false, reason: 'ABSOLUTE_OR_UNC_PATH_FORBIDDEN', path: rawPath };
  }
  if (DRIVE_PREFIX_RE.test(rawPath)) {
    return { valid: false, reason: 'WINDOWS_DRIVE_PATH_FORBIDDEN', path: rawPath };
  }
  if (rawPath.startsWith('~')) {
    return { valid: false, reason: 'HOME_ALIAS_FORBIDDEN', path: rawPath };
  }
  if (GLOB_CHARS_RE.test(rawPath)) {
    return { valid: false, reason: 'GLOB_WILDCARD_FORBIDDEN', path: rawPath };
  }
  if (rawPath.includes(':')) {
    return { valid: false, reason: 'COLON_OR_ADS_FORBIDDEN', path: rawPath };
  }

  const slashNormalized = rawPath.replace(/\\/g, '/');
  const rawSegments = slashNormalized.split('/');
  for (const seg of rawSegments) {
    if (seg === '..') {
      return { valid: false, reason: 'PATH_TRAVERSAL_FORBIDDEN', path: rawPath };
    }
    if (seg.endsWith(' ') || (seg.endsWith('.') && seg !== '.')) {
      return { valid: false, reason: 'WINDOWS_TRAILING_DOT_OR_SPACE_FORBIDDEN', path: rawPath };
    }
    const baseName = seg.split('.')[0].toLowerCase();
    if (WINDOWS_RESERVED_NAMES.has(baseName)) {
      return { valid: false, reason: 'WINDOWS_RESERVED_DEVICE_NAME', path: rawPath };
    }
  }

  const normalized = path.posix.normalize(slashNormalized).replace(/^\.\//, '').replace(/\/+$/, '');
  if (!normalized || normalized === '.' || normalized === '..' || normalized.startsWith('../')) {
    return { valid: false, reason: 'BROAD_ROOT_OR_TRAVERSAL_FORBIDDEN', path: rawPath };
  }

  const lowered = normalized.toLowerCase();
  for (const alias of blockedAliasSet) {
    if (lowered === alias || lowered.startsWith(`${alias}/`) || alias.startsWith(`${lowered}/`)) {
      return { valid: false, reason: 'UNSAFE_FILESYSTEM_ALIAS', path: rawPath };
    }
  }

  return { valid: true, normalized: lowered };
}

function validateAllWriteTasks(tasks, blockedAliasSet) {
  const writers = tasks.filter(t => t.mode === 'write');
  const normalizedByTask = new Map();

  for (const writer of writers) {
    if (!Array.isArray(writer.writablePaths) || writer.writablePaths.length === 0) {
      return {
        error: {
          status: 'BLOCKED',
          reasonCode: 'INVALID_WRITABLE_SCOPE',
          detail: `Write task ${writer.id} must declare a non-empty writablePaths array.`
        }
      };
    }

    const normList = [];
    for (const p of writer.writablePaths) {
      const check = validateWritablePath(p, blockedAliasSet);
      if (!check.valid) {
        return {
          error: {
            status: 'BLOCKED',
            reasonCode: 'INVALID_WRITABLE_SCOPE',
            taskId: writer.id,
            detail: check.reason,
            path: check.path
          }
        };
      }
      normList.push(check.normalized);
    }
    normalizedByTask.set(writer.id, normList);
  }

  for (let i = 0; i < writers.length; i++) {
    for (let j = i + 1; j < writers.length; j++) {
      const pathsA = normalizedByTask.get(writers[i].id);
      const pathsB = normalizedByTask.get(writers[j].id);
      for (const pa of pathsA) {
        for (const pb of pathsB) {
          if (pa === pb || pa.startsWith(`${pb}/`) || pb.startsWith(`${pa}/`)) {
            return {
              error: {
                status: 'BLOCKED',
                reasonCode: 'OVERLAPPING_WRITE_SCOPE',
                overlap: { taskA: writers[i].id, taskB: writers[j].id, pathA: pa, pathB: pb }
              }
            };
          }
        }
      }
    }
  }

  return { ok: true };
}

function buildWaves(tasks) {
  const byId = new Map(tasks.map(t => [t.id, t]));
  const remaining = new Set(tasks.map(t => t.id));
  const completed = new Set();
  const waves = [];

  while (remaining.size > 0) {
    const ready = [];
    for (const id of remaining) {
      const task = byId.get(id);
      const deps = task.dependsOn;
      for (const dep of deps) {
        if (!byId.has(dep)) {
          return { error: { reasonCode: 'MISSING_DEPENDENCY', detail: `Unknown dependency: ${dep}` } };
        }
      }
      if (deps.every(dep => completed.has(dep))) {
        ready.push(task);
      }
    }

    if (ready.length === 0) {
      return { error: { reasonCode: 'DEPENDENCY_CYCLE', detail: 'Task dependency graph contains a cycle.' } };
    }

    waves.push(ready);
    for (const task of ready) {
      remaining.delete(task.id);
      completed.add(task.id);
    }
  }

  return { waves };
}

function hasTransitiveDependency(byId, startId, targetId, visited = new Set()) {
  if (visited.has(startId)) return false;
  visited.add(startId);
  const task = byId.get(startId);
  if (!task || !Array.isArray(task.dependsOn)) return false;
  if (task.dependsOn.includes(targetId)) return true;
  return task.dependsOn.some(dep => hasTransitiveDependency(byId, dep, targetId, visited));
}

/**
 * Advisory planner for bounded, governance-aligned execution scheduling in Antigravity.
 * Note: Caller-supplied actorIds check logical role separation only; they do not establish
 * authenticated agent principal identity (AGENT_PRINCIPAL_NOT_ESTABLISHED).
 * @param {object} params
 */
export function planGovernedExecution({
  baseRevision,
  tasks = [],
  hostCapabilities = {},
  riskLevel = 'medium',
  maxConcurrency = 4,
  maxFanOut = 6,
  maxDepth = 3,
  maxRetries = 2,
  retriesUsed = 0,
  depth = 0,
  symlinkPaths = [],
  blockedAliases = []
} = {}) {
  if (typeof baseRevision !== 'string' || baseRevision.trim().length === 0) {
    return { status: 'BLOCKED', reasonCode: 'MISSING_BASE_REVISION' };
  }
  if (!Array.isArray(tasks)) {
    return { status: 'BLOCKED', reasonCode: 'INVALID_TASKS' };
  }
  if (
    !Number.isInteger(maxConcurrency) || maxConcurrency < 1 ||
    !Number.isInteger(maxFanOut) || maxFanOut < 0 ||
    !Number.isInteger(maxDepth) || maxDepth < 0 ||
    !Number.isInteger(maxRetries) || maxRetries < 0 ||
    !Number.isInteger(depth) || depth < 0 ||
    !Number.isInteger(retriesUsed) || retriesUsed < 0
  ) {
    return { status: 'BLOCKED', reasonCode: 'INVALID_CONCURRENCY_BOUND' };
  }
  if (depth > maxDepth) {
    return { status: 'BLOCKED', reasonCode: 'MAX_DEPTH_EXCEEDED' };
  }
  if (retriesUsed > maxRetries) {
    return { status: 'BLOCKED', reasonCode: 'RETRY_BUDGET_EXCEEDED' };
  }
  if (tasks.length > maxFanOut) {
    return { status: 'BLOCKED', reasonCode: 'FAN_OUT_EXCEEDED' };
  }
  if (!Array.isArray(symlinkPaths) || !Array.isArray(blockedAliases)) {
    return { status: 'BLOCKED', reasonCode: 'INVALID_ALIAS_LIST' };
  }

  const seenIds = new Set();
  for (const task of tasks) {
    if (!task || typeof task !== 'object' || Array.isArray(task)) {
      return { status: 'BLOCKED', reasonCode: 'INVALID_TASK_OBJECT' };
    }
    if (typeof task.id !== 'string' || task.id.trim().length === 0) {
      return { status: 'BLOCKED', reasonCode: 'INVALID_TASK_ID' };
    }
    if (seenIds.has(task.id)) {
      return { status: 'BLOCKED', reasonCode: 'DUPLICATE_TASK_ID', taskId: task.id };
    }
    seenIds.add(task.id);
    if (task.mode !== 'read' && task.mode !== 'write') {
      return { status: 'BLOCKED', reasonCode: 'INVALID_TASK_MODE', taskId: task.id };
    }
    if (task.mode === 'read' && Array.isArray(task.writablePaths) && task.writablePaths.length > 0) {
      return { status: 'BLOCKED', reasonCode: 'READ_TASK_WITH_WRITABLE_PATHS', taskId: task.id };
    }
    if (!Array.isArray(task.dependsOn)) {
      return { status: 'BLOCKED', reasonCode: 'INVALID_DEPENDS_ON', taskId: task.id };
    }
  }

  const blockedAliasSet = new Set(
    [...symlinkPaths, ...blockedAliases]
      .filter(p => typeof p === 'string' && p.trim().length > 0)
      .map(p => path.posix.normalize(p.trim().replace(/\\/g, '/')).replace(/^\.\//, '').replace(/\/+$/, '').toLowerCase())
      .filter(p => p.length > 0 && p !== '.')
  );

  const writeCheck = validateAllWriteTasks(tasks, blockedAliasSet);
  if (writeCheck.error) {
    return writeCheck.error;
  }

  const dag = buildWaves(tasks);
  if (dag.error) {
    return { status: 'BLOCKED', ...dag.error };
  }

  const byId = new Map(tasks.map(t => [t.id, t]));
  const writers = tasks.filter(t => t.mode === 'write');
  const reviewers = tasks.filter(t => t.role === 'reviewer');
  const elevatedRisk = riskLevel !== 'low' && riskLevel !== 'medium';

  if (elevatedRisk && writers.length > 0 && reviewers.length === 0) {
    return { status: 'BLOCKED', reasonCode: 'MISSING_INDEPENDENT_REVIEW' };
  }

  let logicalRoleSeparation = 'not_applicable';
  if (writers.length > 0 && reviewers.length > 0) {
    const missingWriterActor = writers.some(w => typeof w.actorId !== 'string' || w.actorId.trim().length === 0);
    if (missingWriterActor) {
      return { status: 'BLOCKED', reasonCode: 'REVIEWER_NOT_INDEPENDENT', detail: 'Writer actorId required for logical role separation.' };
    }
    const writerActors = new Set(writers.map(w => w.actorId.trim()));
    for (const rev of reviewers) {
      if (rev.mode === 'write') {
        return { status: 'BLOCKED', reasonCode: 'REVIEWER_MUST_BE_READ_ONLY', reviewerId: rev.id };
      }
      const revActor = typeof rev.actorId === 'string' ? rev.actorId.trim() : '';
      if (!revActor || writerActors.has(revActor)) {
        return { status: 'BLOCKED', reasonCode: 'REVIEWER_NOT_INDEPENDENT', reviewerId: rev.id };
      }
      for (const w of writers) {
        if (!hasTransitiveDependency(byId, rev.id, w.id)) {
          return { status: 'BLOCKED', reasonCode: 'REVIEWER_NOT_ORDERED_AFTER_WRITER', reviewerId: rev.id, writerId: w.id };
        }
      }
    }
    logicalRoleSeparation = 'satisfied';
  }

  const reviewSeparation = {
    logicalRoleSeparation,
    principalIdentityStatus: 'AGENT_PRINCIPAL_NOT_ESTABLISHED',
    governanceQualifiedIndependence: false,
    separateSessionReviewHandoffRequired: true,
    note: 'Caller-supplied actorId checks logical role separation only; authenticated principal identity requires verified host/owner binding and separate-session review handoff.'
  };

  const scopeValidationLimitation =
    'Supplied-inventory path/alias validation only; does not inspect live OS filesystem symlinks, mount points, or repository custody.';

  const subagentsSupported = hostCapabilities.subagents === 'supported';
  if (!subagentsSupported) {
    const serialWaves = dag.waves.flat().map(t => [t]);
    return {
      status: 'READY',
      advisoryOnly: true,
      executionMode: 'serial_fallback',
      baseRevision,
      reviewSeparation,
      scopeValidationLimitation,
      waves: serialWaves
    };
  }

  const boundedWaves = [];
  for (const wave of dag.waves) {
    for (let i = 0; i < wave.length; i += maxConcurrency) {
      boundedWaves.push(wave.slice(i, i + maxConcurrency));
    }
  }

  return {
    status: 'READY',
    advisoryOnly: true,
    executionMode: 'bounded_parallel',
    baseRevision,
    reviewSeparation,
    scopeValidationLimitation,
    waves: boundedWaves
  };
}

/**
 * Validates a handoff payload against required trusted revision, digest, and provenance expectations.
 */
export function validateHandoff({ expectedRevision, handoff, expectedDigest } = {}) {
  if (typeof expectedRevision !== 'string' || expectedRevision.trim().length === 0) {
    return { valid: false, reasonCode: 'MISSING_EXPECTED_REVISION' };
  }
  if (typeof expectedDigest !== 'string' || expectedDigest.trim().length === 0) {
    return { valid: false, reasonCode: 'MISSING_EXPECTED_DIGEST' };
  }
  if (!handoff || typeof handoff !== 'object' || Array.isArray(handoff)) {
    return { valid: false, reasonCode: 'INVALID_HANDOFF' };
  }
  if (typeof handoff.taskId !== 'string' || handoff.taskId.trim().length === 0) {
    return { valid: false, reasonCode: 'MISSING_TASK_ID' };
  }
  if (typeof handoff.baseRevision !== 'string' || handoff.baseRevision.trim().length === 0) {
    return { valid: false, reasonCode: 'MISSING_HANDOFF_REVISION' };
  }
  if (typeof handoff.digest !== 'string' || handoff.digest.trim().length === 0) {
    return { valid: false, reasonCode: 'MISSING_HANDOFF_DIGEST' };
  }

  const prov = handoff.provenance;
  if (
    !prov ||
    typeof prov !== 'object' ||
    Array.isArray(prov) ||
    typeof prov.source !== 'string' ||
    prov.source.trim().length === 0 ||
    !isValidIsoTimestamp(prov.capturedAt)
  ) {
    return { valid: false, reasonCode: 'MISSING_OR_INVALID_PROVENANCE' };
  }

  if (handoff.baseRevision !== expectedRevision) {
    return { valid: false, reasonCode: 'STALE_REVISION' };
  }
  if (handoff.digest !== expectedDigest) {
    return { valid: false, reasonCode: 'DIGEST_MISMATCH' };
  }

  return {
    valid: true,
    evidenceLimitations: [
      'Structural revision, digest, and provenance format match only.',
      'Does not verify cryptographic signatures, Git repository custody, or authenticated agent principal identity.'
    ]
  };
}

/**
 * Creates a source-bound resumable checkpoint on cancellation, failure, or quota exhaustion.
 */
export function createResumableCheckpoint({
  taskId,
  baseRevision,
  reason,
  completedSteps = [],
  pendingSteps = [],
  evidenceRefs = []
} = {}) {
  return {
    status: 'SUSPENDED',
    taskId,
    baseRevision,
    reason,
    completedSteps: [...completedSteps],
    pendingSteps: [...pendingSteps],
    evidenceRefs: [...evidenceRefs],
    requiresRevalidationOnResume: true,
    capturedAt: new Date().toISOString()
  };
}
