/**
 * Shared chunked async computation & progress reporting helpers
 * Ensures 10,000+ record coordinate imports and heavy civil engineering
 * batch transformations keep the UI responsive and stream real metrics.
 */

export interface OperationProgressSnapshot {
  id: string;
  title: string;
  stage: string;
  pct: number;
  processedRecords: number;
  totalRecords: number;
  startedAtMs: number;
  elapsedMs: number;
  ratePerSec: number;
  cancellable: boolean;
  sublabel?: string;
}

export interface ProgressMetrics {
  processed: number;
  total: number;
  stage: string;
  ratePerSec?: number;
}

export type ProgressCallback = (pct: number, detail: string, metrics?: ProgressMetrics) => void;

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
 * real percentages and records/sec throughput without freezing animations.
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
    });
    return [];
  }

  const chunkSize = Math.max(250, options.chunkSize ?? 2500);
  const stage = options.stageLabel || 'Processing records';
  const results = new Array<R>(total);
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  for (let start = 0; start < total; start += chunkSize) {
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
    });

    if (end < total) {
      await yieldToMainThread();
    }
  }

  return results;
}
