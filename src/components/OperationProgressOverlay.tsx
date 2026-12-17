import React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, CheckCircle2, Cpu, FileSpreadsheet, Layers, XCircle } from 'lucide-react';
import { useSuite } from '../context/SuiteContext';
import { formatDurationMs, formatEtrLabel } from '../services/progressUtils';

/**
 * Global dual-stage computation progress overlay for 10,000+ record coordinate imports
 * and multi-stage civil engineering batch computations.
 * Surfaces live computation status, velocity (records/sec), and ETR counters using
 * strictly compositor-only animations (transform / opacity) and tabular figures.
 */
export const OperationProgressOverlay: React.FC = () => {
  const { operationProgress, cancelOperation } = useSuite();
  const prefersReducedMotion = useReducedMotion();

  if (!operationProgress && !prefersReducedMotion) {
    return <AnimatePresence />;
  }

  const isCompleting = operationProgress?.phaseState === 'completing';
  const stageText = operationProgress?.stage.toLowerCase() ?? '';
  const isFilePhase =
    stageText.includes('pars') ||
    stageText.includes('read') ||
    stageText.includes('decode') ||
    stageText.includes('workbook');

  const activeStep = operationProgress
    ? operationProgress.stages[operationProgress.stageIndex - 1]
    : undefined;
  const activeStepLabel = activeStep?.label || operationProgress?.stage || '';

  const remainingRecords = operationProgress && operationProgress.totalRecords > 0
    ? Math.max(0, operationProgress.totalRecords - operationProgress.processedRecords)
    : 0;

  return (
    <AnimatePresence>
      {operationProgress && (
        <motion.div
          key={operationProgress.id}
          initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.985 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          role="status"
          aria-live="polite"
          aria-label={operationProgress.title}
          className="fixed bottom-12 left-1/2 -translate-x-1/2 z-[58] w-[min(94vw,620px)] rounded-md border border-[var(--cad-border)] bg-[var(--cad-sidebar)]/98 backdrop-blur-md shadow-2xl px-4 py-3.5 text-[var(--cad-text)]"
        >
          {/* Header Row: Operation Identity + Overall Percentage + Cancel Control */}
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-9 h-9 rounded border flex items-center justify-center shrink-0 transition-colors ${
                  isCompleting
                    ? 'bg-emerald-600/20 border-emerald-500/50'
                    : 'bg-blue-600/20 border-blue-500/45'
                }`}
              >
                {isCompleting ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                ) : isFilePhase ? (
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Cpu
                    className={`w-4 h-4 text-blue-400 ${prefersReducedMotion ? '' : 'animate-spin'}`}
                    style={prefersReducedMotion ? undefined : { animationDuration: '2.4s' }}
                  />
                )}
              </div>

              <div className="min-w-0">
                <div className="text-[13px] font-bold text-[var(--cad-text)] tracking-tight truncate">
                  {operationProgress.title}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[var(--cad-text-secondary)] truncate">
                  <span className="font-mono tabular-nums font-semibold text-blue-400 shrink-0">
                    Stage {operationProgress.stageIndex}/{operationProgress.stageCount}
                  </span>
                  <span aria-hidden="true" className="text-[var(--cad-text-muted)]">·</span>
                  <span className="truncate">
                    {operationProgress.phaseLabel || activeStepLabel}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <div className="text-right leading-none">
                <div className="font-mono text-base font-extrabold text-emerald-400 tabular-nums">
                  {operationProgress.pct}%
                </div>
                <div className="mt-0.5 text-[10px] font-mono text-[var(--cad-text-muted)]">
                  Overall
                </div>
              </div>

              {operationProgress.cancellable && !isCompleting && (
                <button
                  type="button"
                  onClick={cancelOperation}
                  className="min-h-[34px] px-3 py-1 rounded bg-red-600 hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 text-[11px] font-semibold text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>
              )}
            </div>
          </div>

          {/* Dual-Stage Pipeline Sequence Strip */}
          {operationProgress.stages.length > 1 && (
            <div
              className="mt-3 pt-2.5 border-t border-[var(--cad-border-subtle)] grid gap-2"
              style={{ gridTemplateColumns: `repeat(${operationProgress.stages.length}, minmax(0, 1fr))` }}
            >
              {operationProgress.stages.map((step, idx) => {
                const isDone = step.status === 'completed';
                const isActive = step.status === 'active';
                return (
                  <div
                    key={step.id}
                    className={`rounded px-2.5 py-1.5 border transition-colors ${
                      isDone
                        ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400'
                        : isActive
                          ? 'bg-blue-500/15 border-blue-500/50 text-[var(--cad-text)]'
                          : 'bg-[var(--cad-card-alt)] border-[var(--cad-border-subtle)] text-[var(--cad-text-muted)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {isDone ? (
                          <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                        ) : isActive ? (
                          <ArrowRight className="w-3 h-3 text-blue-400 shrink-0" />
                        ) : (
                          <Layers className="w-3 h-3 text-[var(--cad-text-muted)] shrink-0" />
                        )}
                        <span className="text-[11px] font-semibold truncate">
                          {String(idx + 1).padStart(2, '0')}. {step.label}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] font-bold tabular-nums shrink-0">
                        {isDone ? '100%' : isActive ? `${step.pct}%` : 'Pending'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Dual Progress Bars (Track 1: Overall Pipeline · Track 2: Active Stage) */}
          <div className="mt-3 space-y-2">
            {/* Bar 1: Overall Pipeline Progress */}
            <div>
              <div className="flex items-center justify-between text-[10px] text-[var(--cad-text-secondary)] mb-1">
                <span className="font-medium truncate">Overall Pipeline Progress</span>
                <span className="font-mono tabular-nums font-semibold text-emerald-400 shrink-0">
                  {operationProgress.pct}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-[var(--cad-bg)] border border-[var(--cad-border)] overflow-hidden relative">
                <motion.div
                  className="h-full w-full origin-left bg-gradient-to-r from-blue-500 to-emerald-500"
                  initial={{ scaleX: 0.04 }}
                  animate={{ scaleX: Math.max(0.03, Math.min(1, operationProgress.pct / 100)) }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.16, ease: [0.16, 1, 0.3, 1] }}
                />
                {!isCompleting && <div className="ess-progress-shimmer absolute inset-0 pointer-events-none" />}
              </div>
            </div>

            {/* Bar 2: Active Substage Progress */}
            <div>
              <div className="flex items-center justify-between text-[10px] text-[var(--cad-text-secondary)] mb-1 gap-2">
                <span className="truncate">
                  Active Stage: <span className="font-semibold text-[var(--cad-text)]">{operationProgress.stage}</span>
                  {operationProgress.chunkCount && operationProgress.chunkCount > 1 && operationProgress.chunkIndex
                    ? ` · Batch ${operationProgress.chunkIndex} of ${operationProgress.chunkCount}`
                    : ''}
                </span>
                <span className="font-mono tabular-nums font-semibold text-blue-400 shrink-0">
                  {operationProgress.stagePct}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[var(--cad-bg)] border border-[var(--cad-border-subtle)] overflow-hidden relative">
                <motion.div
                  className="h-full w-full origin-left bg-blue-400"
                  initial={{ scaleX: 0.04 }}
                  animate={{ scaleX: Math.max(0.03, Math.min(1, operationProgress.stagePct / 100)) }}
                  transition={{ duration: prefersReducedMotion ? 0 : 0.15, ease: [0.16, 1, 0.3, 1] }}
                />
              </div>
            </div>
          </div>

          {/* Live Computation Status Description */}
          <div className="mt-2.5 pt-2 border-t border-[var(--cad-border-subtle)] flex items-center justify-between gap-3 text-[11px] text-[var(--cad-text)]">
            <span className="truncate font-medium">
              {operationProgress.statusDetail ||
                operationProgress.sublabel ||
                'Executing computation stage...'}
            </span>
            <span className="font-mono text-[10px] text-[var(--cad-text-muted)] tabular-nums shrink-0">
              {isCompleting ? 'Finalized' : 'Live Computation'}
            </span>
          </div>

          {/* 3-Column Tabular Telemetry Grid: Volume · Velocity (records/sec) · ETR / Elapsed */}
          <div className="mt-2 pt-2 border-t border-[var(--cad-border-subtle)] grid grid-cols-3 divide-x divide-[var(--cad-border-subtle)] text-[10px]">
            <div className="pr-2 min-w-0">
              <div className="text-[var(--cad-text-muted)] font-medium">Processed Records</div>
              <div className="mt-0.5 font-mono font-bold text-[var(--cad-text)] tabular-nums truncate">
                {operationProgress.totalRecords > 0
                  ? `${operationProgress.processedRecords.toLocaleString()} / ${operationProgress.totalRecords.toLocaleString()}`
                  : operationProgress.processedRecords > 0
                    ? operationProgress.processedRecords.toLocaleString()
                    : 'Preparing'}
              </div>
              <div className="font-mono text-[10px] text-[var(--cad-text-secondary)] tabular-nums truncate">
                {operationProgress.totalRecords > 0
                  ? `${remainingRecords.toLocaleString()} remaining`
                  : 'Scanning dataset'}
              </div>
            </div>

            <div className="px-2.5 min-w-0">
              <div className="text-[var(--cad-text-muted)] font-medium">Velocity</div>
              <div className="mt-0.5 font-mono font-bold text-emerald-400 tabular-nums truncate">
                {operationProgress.ratePerSec > 0
                  ? `${operationProgress.ratePerSec.toLocaleString()} records/sec`
                  : 'Sampling...'}
              </div>
              <div className="font-mono text-[10px] text-[var(--cad-text-secondary)] tabular-nums truncate">
                {operationProgress.peakRatePerSec > 0
                  ? `Peak ${operationProgress.peakRatePerSec.toLocaleString()} rec/s`
                  : 'Initializing stream'}
              </div>
            </div>

            <div className="pl-2.5 min-w-0 text-right">
              <div className="text-[var(--cad-text-muted)] font-medium">ETR (Remaining)</div>
              <div className="mt-0.5 font-mono font-bold text-blue-400 tabular-nums truncate">
                {formatEtrLabel(operationProgress.etaMs, operationProgress.phaseState, operationProgress.pct)}
              </div>
              <div className="font-mono text-[10px] text-[var(--cad-text-secondary)] tabular-nums truncate">
                Elapsed {formatDurationMs(operationProgress.elapsedMs)}
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
