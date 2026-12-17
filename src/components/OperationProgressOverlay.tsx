import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Cpu, FileSpreadsheet, XCircle } from 'lucide-react';
import { useSuite } from '../context/SuiteContext';

/**
 * Global smooth progress card for 10,000+ record imports and complex civil batch computations.
 * Animates exclusively via compositor properties (transform / opacity) at <= 200ms.
 */
export const OperationProgressOverlay: React.FC = () => {
  const { operationProgress, cancelOperation } = useSuite();

  return (
    <AnimatePresence>
      {operationProgress && (
        <motion.div
          key={operationProgress.id}
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.98 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          role="status"
          aria-live="polite"
          className="fixed bottom-11 left-1/2 -translate-x-1/2 z-[58] w-[min(92vw,520px)] rounded-xl border border-sky-400/60 bg-[#082147]/95 backdrop-blur-md shadow-2xl px-4 py-3 text-white"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-blue-600/80 border border-sky-300/40 flex items-center justify-center shrink-0">
                {operationProgress.stage.toLowerCase().includes('pars') ||
                operationProgress.stage.toLowerCase().includes('read') ? (
                  <FileSpreadsheet className="w-4 h-4 text-emerald-300" />
                ) : (
                  <Cpu className="w-4 h-4 text-sky-200 animate-spin" style={{ animationDuration: '2.4s' }} />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-white truncate">{operationProgress.title}</div>
                <div className="text-[11px] text-sky-200 truncate">{operationProgress.stage}</div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <span className="font-mono text-sm font-extrabold text-emerald-300 tabular-nums">
                {operationProgress.pct}%
              </span>
              {operationProgress.cancellable && (
                <button
                  type="button"
                  onClick={cancelOperation}
                  className="px-2 py-1 rounded bg-red-600/85 hover:bg-red-500 text-[10px] font-bold text-white flex items-center gap-1 transition-colors"
                >
                  <XCircle className="w-3 h-3" /> Cancel
                </button>
              )}
            </div>
          </div>

          {/* GPU-composited scaleX progress bar with smooth shimmer */}
          <div className="mt-2.5 h-2 rounded-full bg-slate-900/90 border border-sky-500/30 overflow-hidden relative">
            <motion.div
              className="h-full w-full origin-left bg-gradient-to-r from-sky-400 via-blue-500 to-emerald-400"
              initial={{ scaleX: 0.04 }}
              animate={{ scaleX: Math.max(0.03, Math.min(1, operationProgress.pct / 100)) }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            />
            <div className="ess-progress-shimmer absolute inset-0 pointer-events-none" />
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] font-mono text-sky-200/90 tabular-nums">
            <span className="truncate">
              {operationProgress.totalRecords > 0
                ? `${operationProgress.processedRecords.toLocaleString()} / ${operationProgress.totalRecords.toLocaleString()} records`
                : operationProgress.sublabel || 'Processing dataset...'}
            </span>
            <span className="shrink-0">
              {operationProgress.ratePerSec > 0 ? `${operationProgress.ratePerSec.toLocaleString()} rec/s · ` : ''}
              {(operationProgress.elapsedMs / 1000).toFixed(1)}s
            </span>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
