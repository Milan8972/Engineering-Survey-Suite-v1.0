/**
 * Shared chunked async computation & dual-stage progress reporting helpers.
 * Computes smoothed velocity (records/sec), peak velocity, chunk telemetry,
 * and estimated time remaining (ETR) for 10,000+ record imports and civil batch jobs.
 */

export type OperationStageStatus = 'pending' | 'active' | 'completed';
export type OperationPhaseState = 'running' | 'completing' | 'cancelling';

export interface OperationStageStep {
  id: string;
  label: string;
  status: OperationStageStatus;
  pct: number;
  detail?: string;
}

export interface OperationProgressSnapshot {
  id: string;
  title: string;
  /** Active substage / current step title */
  stage: string;
  /** Overall pipeline phase caption (e.g. "Stage 1 of 2 · Workbook Ingestion") */
  phaseLabel?: string;
  /** Overall composite completion (0..100) */
  pct: number;
  /** Active stage completion (0..100) */
  stagePct: number;
  /** 1-based active stage index */
  stageIndex: number;
  /** Total stages in this operation pipeline */
  stageCount: number;
  /** Ordered pipeline stage list for dual-stage status display */
  stages: OperationStageStep[];
  processedRecords: number;
  totalRecords: number;
  startedAtMs: number;
  elapsedMs: number;
  /** Estimated time remaining (ETR) in ms, or null until enough velocity data arrives */
  etaMs: number | null;
  /** Smoothed processing velocity in records/sec */
  ratePerSec: number;
  /** Instantaneous latest chunk velocity in records/sec */
  instantRatePerSec: number;
  /** Peak observed velocity in records/sec */
  peakRatePerSec: number;
  /** Internal sample tracking for sliding velocity calculation */
  lastSampleAtMs: number;
  lastSampleProcessed: number;
  chunkIndex?: number;
  chunkCount?: number;
  cancellable: boolean;
  sublabel?: string;
  /** Live computation status detail line */
  statusDetail?: string;
  phaseState: OperationPhaseState;
}

export interface ProgressMetrics {
  processed: number;
  total: number;
  stage: string;
  ratePerSec?: number;
  chunkIndex?: number;
  chunkCount?: number;
}

export type ProgressCallback = (pct: number, detail: string, metrics?: ProgressMetrics) => void;

export interface OperationProgressPatch {
  stage?: string;
  phaseLabel?: string;
  pct?: number;
  stagePct?: number;
  stageIndex?: number;
  stages?: Array<{ id: string; label: string }>;
  processedRecords?: number;
  totalRecords?: number;
  ratePerSec?: number;
  chunkIndex?: number;
  chunkCount?: number;
  sublabel?: string;
  statusDetail?: string;
  phaseState?: OperationPhaseState;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0.0s';
  if (ms >= 60000) {
    const mins = Math.floor(ms / 60000);
    const secs = Math.round((ms % 60000) / 1000);
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${(ms / 1000).toFixed(1)}s`;
}

export function formatEtrLabel(
  etaMs: number | null,
  phaseState: OperationPhaseState,
  pct: number
): string {
  if (phaseState === 'completing' || pct >= 100) return '0.0s';
  if (etaMs === null || !Number.isFinite(etaMs) || etaMs < 0) return 'Calculating...';
  if (etaMs < 150) return '< 0.2s';
  return formatDurationMs(etaMs);
}

/**
 * Computes normalized dual-stage snapshots, smoothed & peak velocity (records/sec),
 * accurate ETR (estimated time remaining), and synchronized pipeline stage statuses.
 */
export function computeOperationTelemetry(
  prev: OperationProgressSnapshot,
  patch: OperationProgressPatch,
  nowMs: number = Date.now()
): OperationProgressSnapshot {
  const elapsedMs = Math.max(0, nowMs - prev.startedAtMs);
  const processed = Math.max(0, patch.processedRecords ?? prev.processedRecords);
  const totalRecords = Math.max(0, patch.totalRecords ?? prev.totalRecords);
  const nextPct = patch.pct !== undefined ? clampPct(patch.pct) : prev.pct;

  const baseStages =
    patch.stages && patch.stages.length > 0
      ? patch.stages.map((s) => ({ id: s.id, label: s.label, status: 'pending' as OperationStageStatus, pct: 0 }))
      : prev.stages;

  const stageCount = Math.max(1, baseStages.length);
  const stageIndex = Math.max(1, Math.min(stageCount, patch.stageIndex ?? prev.stageIndex));
  const stagePct =
    patch.stagePct !== undefined
      ? clampPct(patch.stagePct)
      : stageCount === 1
        ? nextPct
        : prev.stagePct;

  const nextStageLabel = patch.stage ?? baseStages[stageIndex - 1]?.label ?? prev.stage;
  const nextStatusDetail = patch.statusDetail ?? prev.statusDetail;
  const nextPhaseState = patch.phaseState ?? prev.phaseState;

  // Detect whether stage changed or records reset for accurate window sampling
  const stageSwitched = stageIndex !== prev.stageIndex || processed < prev.lastSampleProcessed;
  const deltaProcessed = stageSwitched ? processed : Math.max(0, processed - prev.lastSampleProcessed);
  const deltaMs = Math.max(0, nowMs - (stageSwitched ? prev.startedAtMs : prev.lastSampleAtMs));

  let instantRatePerSec = prev.instantRatePerSec;
  if (patch.ratePerSec !== undefined && Number.isFinite(patch.ratePerSec) && patch.ratePerSec >= 0) {
    instantRatePerSec = Math.round(patch.ratePerSec);
  } else if (deltaProcessed > 0 && deltaMs >= 25) {
    instantRatePerSec = Math.round((deltaProcessed / deltaMs) * 1000);
  } else if (processed > 0 && elapsedMs >= 50) {
    instantRatePerSec = Math.round((processed / elapsedMs) * 1000);
  }

  const cumulativeRate =
    processed > 0 && elapsedMs >= 40 ? Math.round((processed / elapsedMs) * 1000) : prev.ratePerSec;

  // Blend instantaneous chunk velocity (65%) + cumulative velocity (35%) to stabilize ETR
  let smoothedRatePerSec = prev.ratePerSec;
  if (instantRatePerSec > 0 && cumulativeRate > 0) {
    smoothedRatePerSec = Math.round(instantRatePerSec * 0.65 + cumulativeRate * 0.35);
  } else if (instantRatePerSec > 0) {
    smoothedRatePerSec = instantRatePerSec;
  } else if (cumulativeRate > 0) {
    smoothedRatePerSec = cumulativeRate;
  }

  const peakRatePerSec = Math.max(prev.peakRatePerSec, instantRatePerSec, smoothedRatePerSec);
  const lastSampleAtMs = processed !== prev.lastSampleProcessed || stageSwitched ? nowMs : prev.lastSampleAtMs;
  const lastSampleProcessed = processed;

  // Estimate remaining time (ETR) from smoothed velocity when record counts exist, else elapsed % slope
  let etaMs: number | null = null;
  if (nextPhaseState === 'completing' || nextPct >= 100) {
    etaMs = 0;
  } else if (totalRecords > 0 && processed > 0 && processed < totalRecords && smoothedRatePerSec > 0) {
    const remainingRecords = totalRecords - processed;
    const recordEta = Math.round((remainingRecords / smoothedRatePerSec) * 1000);
    // Account for remaining subsequent stage fraction if we're in an earlier stage
    if (stageCount > 1 && stageIndex < stageCount && nextPct > 8) {
      const slopeEta = Math.round((elapsedMs * (100 - nextPct)) / nextPct);
      etaMs = Math.max(recordEta, slopeEta);
    } else {
      etaMs = recordEta;
    }
  } else if (nextPct >= 6 && nextPct < 100 && elapsedMs >= 120) {
    etaMs = Math.round((elapsedMs * (100 - nextPct)) / nextPct);
  }

  const stages: OperationStageStep[] = baseStages.map((step, idx) => {
    const stepNum = idx + 1;
    if (nextPhaseState === 'completing' || stepNum < stageIndex) {
      return {
        ...step,
        status: 'completed',
        pct: 100,
      };
    }
    if (stepNum === stageIndex) {
      return {
        ...step,
        label: nextStageLabel || step.label,
        status: 'active',
        pct: stagePct,
        detail: nextStatusDetail,
      };
    }
    return {
      ...step,
      status: 'pending',
      pct: 0,
    };
  });

  return {
    ...prev,
    stage: nextStageLabel,
    phaseLabel: patch.phaseLabel ?? prev.phaseLabel,
    pct: nextPct,
    stagePct,
    stageIndex,
    stageCount,
    stages,
    processedRecords: processed,
    totalRecords,
    elapsedMs,
    etaMs,
    ratePerSec: smoothedRatePerSec,
    instantRatePerSec,
    peakRatePerSec,
    lastSampleAtMs,
    lastSampleProcessed,
    chunkIndex: patch.chunkIndex ?? prev.chunkIndex,
    chunkCount: patch.chunkCount ?? prev.chunkCount,
    sublabel: patch.sublabel ?? prev.sublabel,
    statusDetail: nextStatusDetail,
    phaseState: nextPhaseState,
  };
}

export function yieldToMainThread(): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Operation cancelled by user.', 'AbortError');
  }
}

/**
 * Process an arbitrary array in responsive main-thread chunks so 10,000+
 * record transformations, coordinate projections, and validations stream
 * real percentages, chunk counters, and records/sec velocity without freezing animations.
 */
export async function processInChunks<T, R>(
  items: readonly T[],
  options: {
    chunkSize?: number;
    stageLabel?: string;
    signal?: AbortSignal;
    onProgress?: ProgressCallback;
  },
  workerFn: (item: T, index: number) => R
): Promise<R[]> {
  const total = items.length;
  if (total === 0) {
    options.onProgress?.(100, options.stageLabel || 'Completed (0 records)', {
      processed: 0,
      total: 0,
      stage: options.stageLabel || 'Completed',
      ratePerSec: 0,
      chunkIndex: 1,
      chunkCount: 1,
    });
    return [];
  }

  const chunkSize = Math.max(250, options.chunkSize ?? 2500);
  const chunkCount = Math.max(1, Math.ceil(total / chunkSize));
  const stage = options.stageLabel || 'Processing records';
  const results = new Array<R>(total);
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  for (let start = 0, chunkIdx = 1; start < total; start += chunkSize, chunkIdx++) {
    throwIfAborted(options.signal);
    const end = Math.min(total, start + chunkSize);

    for (let i = start; i < end; i++) {
      results[i] = workerFn(items[i], i);
    }

    const elapsedSec = Math.max(0.001, ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) / 1000);
    const ratePerSec = Math.round(end / elapsedSec);
    const pct = Math.min(100, Math.round((end / total) * 100));

    options.onProgress?.(pct, `${stage}: ${end.toLocaleString()} / ${total.toLocaleString()} records`, {
      processed: end,
      total,
      stage,
      ratePerSec,
      chunkIndex: chunkIdx,
      chunkCount,
    });

    if (end < total) {
      await yieldToMainThread();
    }
  }

  return results;
}
