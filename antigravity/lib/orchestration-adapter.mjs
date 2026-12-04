import path from 'node:path';

function normalizeScope(p) {
  const raw = String(p || '').trim().replace(/\\/g, '/');
  if (!raw) return '';
  const normalized = path.posix.normalize(raw).replace(/^\.\//, '').replace(/\/+$/, '');
  return normalized.toLowerCase();
}

function isBroadOrTraversalScope(normalized) {
  return (
    normalized === '' ||
    normalized === '.' ||
    normalized === '..' ||
    normalized.startsWith('../') ||
    normalized === '/' ||
    normalized.includes('*')
  );
}

function scopesOverlap(a, b) {
  const na = normalizeScope(a);
  const nb = normalizeScope(b);
  if (isBroadOrTraversalScope(na) || isBroadOrTraversalScope(nb)) {
    return true;
  }
  return na === nb || na.startsWith(`${nb}/`) || nb.startsWith(`${na}/`);
}

function findOverlappingWriteScopes(tasks) {
  const writers = tasks.filter(t => t.mode === 'write');
  for (let i = 0; i < writers.length; i++) {
    const pathsA = writers[i].writablePaths;
    if (!Array.isArray(pathsA) || pathsA.length === 0) {
      return { taskA: writers[i].id, reason: 'EMPTY_WRITABLE_SCOPE' };
    }
    for (let j = i + 1; j < writers.length; j++) {
      const pathsB = writers[j].writablePaths;
      if (!Array.isArray(pathsB) || pathsB.length === 0) {
        return { taskB: writers[j].id, reason: 'EMPTY_WRITABLE_SCOPE' };
      }
      for (const pa of pathsA) {
        for (const pb of pathsB) {
          if (scopesOverlap(pa, pb)) {
            return { taskA: writers[i].id, taskB: writers[j].id, pathA: pa, pathB: pb };
          }
        }
      }
    }
  }
  return null;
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
      const deps = task.dependsOn || [];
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
 * Plans a bounded, governance-compliant execution schedule for Antigravity.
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
  depth = 0
} = {}) {
  if (typeof baseRevision !== 'string' || baseRevision.trim().length === 0) {
    return { status: 'BLOCKED', reasonCode: 'MISSING_BASE_REVISION' };
  }
  if (!Array.isArray(tasks)) {
    return { status: 'BLOCKED', reasonCode: 'INVALID_TASKS' };
  }
  if (!Number.isInteger(maxConcurrency) || maxConcurrency < 1) {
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

  const seenIds = new Set();
  for (const task of tasks) {
    if (!task || typeof task.id !== 'string' || task.id.trim().length === 0) {
      return { status: 'BLOCKED', reasonCode: 'INVALID_TASK_ID' };
    }
    if (seenIds.has(task.id)) {
      return { status: 'BLOCKED', reasonCode: 'DUPLICATE_TASK_ID', taskId: task.id };
    }
    seenIds.add(task.id);
  }

  const overlap = findOverlappingWriteScopes(tasks);
  if (overlap) {
    return { status: 'BLOCKED', reasonCode: 'OVERLAPPING_WRITE_SCOPE', overlap };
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

  if (writers.length > 0 && reviewers.length > 0) {
    const missingWriterActor = writers.some(w => typeof w.actorId !== 'string' || w.actorId.trim().length === 0);
    if (missingWriterActor) {
      return { status: 'BLOCKED', reasonCode: 'REVIEWER_NOT_INDEPENDENT', detail: 'Writer actorId required for review separation.' };
    }
    const writerActors = new Set(writers.map(w => w.actorId));
    for (const rev of reviewers) {
      if (rev.mode === 'write') {
        return { status: 'BLOCKED', reasonCode: 'REVIEWER_MUST_BE_READ_ONLY', reviewerId: rev.id };
      }
      if (!rev.actorId || writerActors.has(rev.actorId)) {
        return { status: 'BLOCKED', reasonCode: 'REVIEWER_NOT_INDEPENDENT', reviewerId: rev.id };
      }
      for (const w of writers) {
        if (!hasTransitiveDependency(byId, rev.id, w.id)) {
          return { status: 'BLOCKED', reasonCode: 'REVIEWER_NOT_ORDERED_AFTER_WRITER', reviewerId: rev.id, writerId: w.id };
        }
      }
    }
  }

  const subagentsSupported = hostCapabilities.subagents === 'supported';
  if (!subagentsSupported) {
    const serialWaves = dag.waves.flat().map(t => [t]);
    return {
      status: 'READY',
      executionMode: 'serial_fallback',
      baseRevision,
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
    executionMode: 'bounded_parallel',
    baseRevision,
    waves: boundedWaves
  };
}

/**
 * Validates a handoff payload against expected source revision and digest.
 */
export function validateHandoff({ expectedRevision, handoff, expectedDigest } = {}) {
  if (!handoff || typeof handoff.baseRevision !== 'string' || handoff.baseRevision.trim().length === 0) {
    return { valid: false, reasonCode: 'MISSING_HANDOFF_REVISION' };
  }
  if (handoff.baseRevision !== expectedRevision) {
    return { valid: false, reasonCode: 'STALE_REVISION' };
  }
  if (typeof expectedDigest === 'string' && expectedDigest.length > 0 && handoff.digest !== expectedDigest) {
    return { valid: false, reasonCode: 'DIGEST_MISMATCH' };
  }
  return { valid: true };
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
