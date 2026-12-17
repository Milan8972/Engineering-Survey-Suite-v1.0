import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Database,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderInput,
  FolderOpen,
  Layers,
  ListChecks,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { useSuite } from '../context/SuiteContext';
import { BANNER_HIGHWAY_IMG, TOOLS_CATALOG } from '../data/toolsCatalog';
import {
  buildCombinedBatchArtifact,
  BulkJob,
  BulkOutputArtifact,
  BulkToolSettings,
  createDefaultBulkSettings,
  createSampleBatchFilesForTool,
  downloadOutputFolderZip,
  exportBatchExcelReport,
  getToolInputSpec,
  processSingleBulkJob,
} from '../services/bulkProcessingService';
import { AdjustmentMethod, DistanceInputMode, ToleranceStandard } from '../services/autoLevelService';
import { CustomPatternType } from '../services/coordinateMath';
import { triggerFileDownload } from '../services/excelService';
import { CAD_COLOR_MAP, CadColorName, ToolId } from '../types/survey';

const ALL_PATTERNS: CustomPatternType[] = [
  'Zigzag',
  'Circle Markers',
  'Square Markers',
  'GAS Text',
  'HV Text',
  'Perpendicular Ticks',
];

function formatDuration(ms: number): string {
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = (totalSec % 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${secs}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const BulkProcessingView: React.FC = () => {
  const { settings, goBack, addReport, notify, requestConfirm, setCodeModal } = useSuite();

  const filePickerRef = useRef<HTMLInputElement | null>(null);
  const folderPickerRef = useRef<HTMLInputElement | null>(null);
  const listImportRef = useRef<HTMLInputElement | null>(null);

  const [selectedTool, setSelectedTool] = useState<ToolId>('tool-01');
  const [bulkCfg, setBulkCfg] = useState<BulkToolSettings>(() =>
    createDefaultBulkSettings(settings.defaultPrecision, settings.defaultUtmZone, settings.defaultHemisphere)
  );
  const [includeCorruptSample, setIncludeCorruptSample] = useState<boolean>(false);

  const [jobs, setJobs] = useState<BulkJob[]>([]);
  const [selectedJobIds, setSelectedJobIds] = useState<string[]>([]);
  const [combinedOutputs, setCombinedOutputs] = useState<BulkOutputArtifact[]>([]);
  const [isDragActive, setIsDragActive] = useState<boolean>(false);
  const [outputModalOpen, setOutputModalOpen] = useState<boolean>(false);

  // Batch runner execution state & refs for cooperative Pause / Resume / Cancel
  const [runnerState, setRunnerState] = useState<'idle' | 'running' | 'paused' | 'cancelled' | 'finished'>('idle');
  const [elapsedMs, setElapsedMs] = useState<number>(0);

  const jobSeqRef = useRef<number>(0);
  const pausedRef = useRef<boolean>(false);
  const cancelledRef = useRef<boolean>(false);
  const runningRef = useRef<boolean>(false);
  const batchStartRef = useRef<number>(0);

  // Live timer while running
  useEffect(() => {
    if (runnerState !== 'running') return;
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - batchStartRef.current);
    }, 150);
    return () => window.clearInterval(timer);
  }, [runnerState]);

  const inputSpec = useMemo(
    () => getToolInputSpec(selectedTool, bulkCfg.t05Mode),
    [selectedTool, bulkCfg.t05Mode]
  );

  // Derived real queue metrics
  const metrics = useMemo(() => {
    const total = jobs.length;
    const completed = jobs.filter((j) => j.status === 'Completed').length;
    const failed = jobs.filter((j) => j.status === 'Failed').length;
    const running = jobs.filter((j) => j.status === 'Running').length;
    const pending = jobs.filter((j) => j.status === 'Pending').length;
    const cancelled = jobs.filter((j) => j.status === 'Cancelled' || j.status === 'Skipped').length;
    const remaining = pending + running;
    const overallPct =
      total === 0 ? 0 : Math.round(jobs.reduce((acc, j) => acc + j.progress, 0) / total);
    const allOutputs = [...jobs.flatMap((j) => j.outputs), ...combinedOutputs];

    let batchLabel = 'Idle — Add files to begin';
    if (runnerState === 'running') batchLabel = `Processing (${running} active)`;
    else if (runnerState === 'paused') batchLabel = 'Paused — Resume or Cancel';
    else if (total > 0 && remaining > 0 && runnerState === 'cancelled') batchLabel = 'Cancelled (Unfinished Jobs Remain)';
    else if (total > 0 && cancelled > 0) batchLabel = `Cancelled (${cancelled} Unfinished)`;
    else if (total > 0 && remaining > 0) batchLabel = `Ready (${pending} Pending)`;
    else if (total > 0 && failed > 0) batchLabel = `Finished With ${failed} Failure(s)`;
    else if (total > 0 && completed === total) batchLabel = 'All Jobs Completed';

    return {
      total,
      completed,
      failed,
      running,
      pending,
      cancelled,
      remaining,
      overallPct,
      allOutputs,
      batchLabel,
    };
  }, [jobs, combinedOutputs, runnerState]);

  const enqueueFiles = (fileList: File[], toolOverride?: ToolId) => {
    if (fileList.length === 0) return;
    const targetTool = toolOverride ?? selectedTool;
    const newJobs: BulkJob[] = fileList.map((file) => {
      jobSeqRef.current += 1;
      return {
        jobId: `JOB-${String(jobSeqRef.current).padStart(4, '0')}`,
        file,
        fileName: file.name,
        fileSize: file.size,
        toolId: targetTool,
        status: 'Pending',
        progress: 0,
        outputs: [],
        recordCount: 0,
        durationMs: 0,
      };
    });
    setJobs((prev) => [...prev, ...newJobs]);
    notify('success', 'Files Queued', `Added ${newJobs.length} file(s) to queue for Tool ${targetTool.slice(-2)}.`);
  };

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    enqueueFiles(files);
  };

  const handleImportFileList = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('#') && !/^filename/i.test(l));
      if (lines.length === 0) {
        notify('warning', 'Empty File List', 'No file entries were found in the imported list.');
        return;
      }

      // Generate sample-backed queue entries matching the manifest filenames so imported lists are immediately runnable or clearly flagged if invalid
      const sampleTemplates = await createSampleBatchFilesForTool(selectedTool, false);
      const manifestFiles: File[] = await Promise.all(
        lines.map(async (rawName, idx) => {
          const cleanName = rawName.split(',')[0].replace(/^["']|["']$/g, '').trim();
          const tpl = sampleTemplates[idx % sampleTemplates.length];
          const content = await tpl.arrayBuffer();
          return new File([content], cleanName, { type: tpl.type || 'text/plain' });
        })
      );
      enqueueFiles(manifestFiles);
      notify(
        'info',
        'File List Imported',
        `Queued ${manifestFiles.length} file entry(s) from "${file.name}" for batch processing.`
      );
    } catch (err) {
      notify('error', 'Import File List Error', err instanceof Error ? err.message : 'Unable to read file list.');
    }
  };

  const handleLoadSampleBatch = async () => {
    const sampleFiles = await createSampleBatchFilesForTool(selectedTool, includeCorruptSample);
    enqueueFiles(sampleFiles);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragActive(false);
    const dropped = Array.from(e.dataTransfer.files || []);
    if (dropped.length > 0) {
      enqueueFiles(dropped);
    }
  };

  const waitWhilePaused = async () => {
    while (pausedRef.current && !cancelledRef.current) {
      await new Promise((r) => setTimeout(r, 120));
    }
  };

  const executeBatchJobs = async (targetJobIds: string[]) => {
    if (runningRef.current) return;
    if (targetJobIds.length === 0) {
      notify('warning', 'No Pending Jobs', 'Add files or click Retry Failed to start processing.');
      return;
    }

    runningRef.current = true;
    pausedRef.current = false;
    cancelledRef.current = false;
    setRunnerState('running');
    batchStartRef.current = Date.now();
    setElapsedMs(0);

    // Track already allocated output filenames to prevent duplicate collisions
    const usedNames = new Set<string>(
      metrics.allOutputs.map((o) => o.fileName.toLowerCase())
    );

    const queueSnapshot = [...jobs];
    const targetSet = new Set(targetJobIds);
    const toProcess = queueSnapshot.filter((j) => targetSet.has(j.jobId));

    // Determine effective concurrency (respect AutoCAD serialization for CAD drawing tools!)
    const hasCadJobs = toProcess.some((j) => getToolInputSpec(j.toolId).isCadDrawingTool);
    const effectiveWorkers =
      hasCadJobs && bulkCfg.serializeCadOps
        ? 1
        : Math.max(1, Math.min(4, bulkCfg.workerLimit));

    let nextIdx = 0;
    const finishedThisRun: BulkJob[] = [];

    const worker = async () => {
      while (true) {
        await waitWhilePaused();
        if (cancelledRef.current) return;

        const currentIdx = nextIdx++;
        if (currentIdx >= toProcess.length) return;

        const job = toProcess[currentIdx];
        const startedAt = new Date().toLocaleTimeString();
        const t0 = performance.now();

        setJobs((prev) =>
          prev.map((item) =>
            item.jobId === job.jobId
              ? { ...item, status: 'Running', progress: 5, error: undefined, warning: undefined, startedAt }
              : item
          )
        );

        try {
          const result = await processSingleBulkJob(job, bulkCfg, usedNames, (pct, meta) => {
            setJobs((prev) =>
              prev.map((item) =>
                item.jobId === job.jobId
                  ? {
                      ...item,
                      progress: pct,
                      stageLabel: meta?.stage ?? item.stageLabel,
                      processedRecords: meta?.processedRecords ?? item.processedRecords,
                      totalRecords: meta?.totalRecords ?? item.totalRecords,
                    }
                  : item
              )
            );
          });

          const durationMs = Math.round(performance.now() - t0);
          const completedAt = new Date().toLocaleTimeString();

          if (cancelledRef.current) {
            setJobs((prev) =>
              prev.map((item) =>
                item.jobId === job.jobId
                  ? {
                      ...item,
                      status: 'Cancelled',
                      error: 'Cancelled before finalization.',
                      durationMs,
                      completedAt,
                    }
                  : item
              )
            );
            return;
          }

          const updatedJob: BulkJob = {
            ...job,
            status: 'Completed',
            progress: 100,
            outputs: result.outputs,
            recordCount: result.recordCount,
            warning: result.warning,
            combinedHeaders: result.combinedHeaders,
            combinedRows: result.combinedRows,
            layerSummaryRows: result.layerSummaryRows,
            durationMs,
            startedAt,
            completedAt,
          };
          finishedThisRun.push(updatedJob);

          setJobs((prev) => prev.map((item) => (item.jobId === job.jobId ? updatedJob : item)));
        } catch (err) {
          const durationMs = Math.round(performance.now() - t0);
          const completedAt = new Date().toLocaleTimeString();
          const errMsg = err instanceof Error ? err.message : 'Unexpected processing error.';

          setJobs((prev) =>
            prev.map((item) =>
              item.jobId === job.jobId
                ? {
                    ...item,
                    status: 'Failed',
                    progress: 0,
                    error: errMsg,
                    durationMs,
                    completedAt,
                  }
                : item
            )
          );
        }
      }
    };

    const workers = Array.from({ length: Math.min(effectiveWorkers, toProcess.length) }, () => worker());
    await Promise.all(workers);

    const totalElapsed = Date.now() - batchStartRef.current;
    setElapsedMs(totalElapsed);
    runningRef.current = false;

    if (cancelledRef.current) {
      // Mark any still-Pending jobs from this batch as Cancelled so unfinished state is crystal clear
      setJobs((prev) =>
        prev.map((item) =>
          targetSet.has(item.jobId) && item.status === 'Pending'
            ? { ...item, status: 'Cancelled', error: 'Cancelled by user.' }
            : item
        )
      );
      setRunnerState('cancelled');
      notify('warning', 'Batch Cancelled', 'Processing stopped safely. Unfinished jobs are marked Cancelled.');
      return;
    }

    // Build combined multi-file Excel artifacts for Tools 03, 04, 08, 10
    const toolsProcessed = Array.from(new Set(finishedThisRun.map((j) => j.toolId)));
    const newCombined: BulkOutputArtifact[] = [];
    for (const tid of toolsProcessed) {
      const subCompleted = finishedThisRun.filter((j) => j.toolId === tid);
      const combo = buildCombinedBatchArtifact(tid, subCompleted, bulkCfg, usedNames);
      if (combo) newCombined.push(combo);
    }
    if (newCombined.length > 0) {
      setCombinedOutputs((prev) => [...prev, ...newCombined]);
    }

    setRunnerState('finished');

    const failCount = toProcess.length - finishedThisRun.length;
    const statusLabel = failCount > 0 ? 'Warning' : 'Success';
    addReport({
      toolId: toolsProcessed.length === 1 ? toolsProcessed[0] : 'suite',
      toolName: 'Global Bulk Processing Engine',
      title: `Bulk Batch Run: ${finishedThisRun.length}/${toProcess.length} Completed (${bulkCfg.outputFolder})`,
      summary: `Completed: ${finishedThisRun.length}, Failed: ${failCount}, Duration: ${formatDuration(totalElapsed)}, Workers: ${effectiveWorkers}.`,
      recordCount: finishedThisRun.reduce((a, b) => a + b.recordCount, 0),
      status: statusLabel,
      details: [
        `Output Folder: ${bulkCfg.outputFolder}`,
        `Generated Output Files: ${finishedThisRun.reduce((a, b) => a + b.outputs.length, 0) + newCombined.length}`,
        ...(failCount > 0 ? [`${failCount} file(s) failed validation or parsing — see Batch Report Error Details.`] : []),
      ],
      outputFile: `${bulkCfg.outputFolder}.zip`,
    });

    if (failCount > 0) {
      notify(
        'warning',
        'Batch Finished With Errors',
        `${finishedThisRun.length} succeeded, ${failCount} failed. Use Retry Failed or Export Batch Report for details.`
      );
    } else {
      notify(
        'success',
        'Batch Completed',
        `All ${finishedThisRun.length} job(s) processed into "${bulkCfg.outputFolder}".`
      );
    }
  };

  const handleStartAll = () => {
    const pendingIds = jobs.filter((j) => j.status === 'Pending').map((j) => j.jobId);
    executeBatchJobs(pendingIds);
  };

  const handlePauseAll = () => {
    if (!runningRef.current) return;
    pausedRef.current = true;
    setRunnerState('paused');
    notify('info', 'Batch Paused', 'Active workers paused cleanly after current step.');
  };

  const handleResumeAll = () => {
    if (!runningRef.current || !pausedRef.current) return;
    pausedRef.current = false;
    setRunnerState('running');
    notify('info', 'Batch Resumed', 'Resumed processing remaining queue jobs.');
  };

  const handleCancelAll = () => {
    if (!runningRef.current) return;
    cancelledRef.current = true;
    pausedRef.current = false;
  };

  const handleRetryFailed = () => {
    if (runningRef.current) return;
    const retryIds = jobs
      .filter((j) => j.status === 'Failed' || j.status === 'Cancelled')
      .map((j) => j.jobId);
    if (retryIds.length === 0) {
      notify('info', 'No Failed Jobs', 'There are no failed or cancelled jobs to retry.');
      return;
    }
    setJobs((prev) =>
      prev.map((j) =>
        retryIds.includes(j.jobId)
          ? { ...j, status: 'Pending', progress: 0, error: undefined, outputs: [] }
          : j
      )
    );
    setTimeout(() => executeBatchJobs(retryIds), 40);
  };

  const handleRemoveSelected = () => {
    if (selectedJobIds.length === 0 || runningRef.current) return;
    setJobs((prev) => prev.filter((j) => !selectedJobIds.includes(j.jobId)));
    setSelectedJobIds([]);
  };

  const handleClearQueue = () => {
    if (runningRef.current) {
      notify('warning', 'Batch Running', 'Cancel the active batch before clearing the queue.');
      return;
    }
    requestConfirm({
      title: 'Clear Batch Queue & Generated Outputs?',
      message: `Remove all ${jobs.length} queued job(s) and ${metrics.allOutputs.length} generated output artifact(s)?`,
      confirmLabel: 'Clear Queue',
      variant: 'danger',
      onConfirm: () => {
        setJobs([]);
        setSelectedJobIds([]);
        setCombinedOutputs([]);
        setElapsedMs(0);
        setRunnerState('idle');
        notify('info', 'Queue Cleared', 'Batch queue has been cleared.');
      },
    });
  };

  const handleExportBatchReport = () => {
    if (jobs.length === 0) {
      notify('warning', 'Empty Queue', 'Add and process jobs before exporting a Batch Report.');
      return;
    }
    const name = exportBatchExcelReport(jobs, metrics.allOutputs, bulkCfg.outputFolder, elapsedMs);
    notify('success', 'Batch Report Exported', `Downloaded 8-sheet Excel report "${name}".`);
  };

  const handleDownloadZip = async () => {
    if (metrics.allOutputs.length === 0) {
      notify('warning', 'No Outputs Yet', 'Run a batch first to generate output files.');
      return;
    }
    const zipName = await downloadOutputFolderZip(bulkCfg.outputFolder, metrics.allOutputs);
    notify('success', 'Output Folder Downloaded', `Packaged ${metrics.allOutputs.length} files into "${zipName}".`);
  };

  const toggleSelectAll = () => {
    if (selectedJobIds.length === jobs.length) {
      setSelectedJobIds([]);
    } else {
      setSelectedJobIds(jobs.map((j) => j.jobId));
    }
  };

  const toggleSelectJob = (id: string) => {
    setSelectedJobIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const renderToolSpecificSettings = () => {
    switch (selectedTool) {
      case 'tool-01':
        return (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Layer</label>
              <input
                type="text"
                value={bulkCfg.t01Layer}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t01Layer: e.target.value })}
                className="ess-input w-full font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Color</label>
              <select
                value={bulkCfg.t01Color}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t01Color: e.target.value as CadColorName })}
                className="ess-input w-full text-xs"
              >
                {(Object.keys(CAD_COLOR_MAP) as CadColorName[]).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Text Height</label>
              <input
                type="number"
                step="0.25"
                value={bulkCfg.t01TextHeight}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t01TextHeight: parseFloat(e.target.value) || 2.5 })}
                className="ess-input w-full font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Rotation (°)</label>
              <input
                type="number"
                step="5"
                value={bulkCfg.t01Rotation}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t01Rotation: parseFloat(e.target.value) || 0 })}
                className="ess-input w-full font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Label Prefix</label>
              <input
                type="text"
                value={bulkCfg.t01Prefix}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t01Prefix: e.target.value })}
                placeholder="Optional"
                className="ess-input w-full font-mono text-xs"
              />
            </div>
            <label className="flex items-center gap-1.5 self-end pb-1 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkCfg.t01PlotElevation}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t01PlotElevation: e.target.checked })}
              />
              Plot Elevation (Z)
            </label>
          </div>
        );

      case 'tool-02':
        return (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Polyline Type</label>
              <select
                value={bulkCfg.t02PolyType}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t02PolyType: e.target.value as '2D' | '3D' })}
                className="ess-input w-full text-xs"
              >
                <option value="2D">2D Polyline</option>
                <option value="3D">3D Polyline</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Layer</label>
              <input
                type="text"
                value={bulkCfg.t02Layer}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t02Layer: e.target.value })}
                className="ess-input w-full font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Color</label>
              <select
                value={bulkCfg.t02Color}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t02Color: e.target.value as CadColorName })}
                className="ess-input w-full text-xs"
              >
                {(Object.keys(CAD_COLOR_MAP) as CadColorName[]).map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-1.5 self-end pb-1 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkCfg.t02Closed}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t02Closed: e.target.checked })}
              />
              Closed Polyline
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkCfg.t02CreateVertexPoints}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t02CreateVertexPoints: e.target.checked })}
              />
              Vertex Points
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkCfg.t02AddPointText}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t02AddPointText: e.target.checked })}
              />
              Add Point ID Text
            </label>
          </div>
        );

      case 'tool-03':
        return (
          <div className="space-y-2 text-xs">
            <div className="p-2 rounded bg-blue-50 border border-blue-200 text-[11px] text-blue-950 font-mono">
              Horizontal Distance Only: D = √(ΔE² + ΔN²)
            </div>
            <div className="flex items-center justify-between gap-2">
              <label className="font-semibold text-slate-700">Decimal Places:</label>
              <select
                value={bulkCfg.t03Decimals}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t03Decimals: parseInt(e.target.value, 10) })}
                className="ess-input w-24 font-mono text-xs"
              >
                {[1, 2, 3, 4, 5, 6].map((d) => (
                  <option key={d} value={d}>{d} dec</option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkCfg.exportCombinedWorkbook}
                onChange={(e) => setBulkCfg({ ...bulkCfg, exportCombinedWorkbook: e.target.checked })}
              />
              Also generate Combined Distances Excel workbook
            </label>
          </div>
        );

      case 'tool-04':
        return (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700">Conversion Direction (WGS84)</label>
              <select
                value={bulkCfg.t04Direction}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t04Direction: e.target.value as 'UTM_TO_GEO' | 'GEO_TO_UTM' })}
                className="ess-input w-full text-xs"
              >
                <option value="UTM_TO_GEO">UTM → Latitude / Longitude</option>
                <option value="GEO_TO_UTM">Latitude / Longitude → UTM</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">UTM Zone (1–60)</label>
              <select
                value={bulkCfg.t04Zone}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t04Zone: parseInt(e.target.value, 10) })}
                className="ess-input w-full font-mono text-xs"
              >
                {Array.from({ length: 60 }, (_, i) => i + 1).map((z) => (
                  <option key={z} value={z}>Zone {z}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Hemisphere</label>
              <select
                value={bulkCfg.t04Hemisphere}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t04Hemisphere: e.target.value as 'N' | 'S' })}
                className="ess-input w-full text-xs"
              >
                <option value="N">Northern (N)</option>
                <option value="S">Southern (S)</option>
              </select>
            </div>
            <div className="col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700">Export Mode</label>
              <select
                value={bulkCfg.t04ExportMode}
                onChange={(e) =>
                  setBulkCfg({ ...bulkCfg, t04ExportMode: e.target.value as 'individual' | 'combined' | 'both' })
                }
                className="ess-input w-full text-xs"
              >
                <option value="both">Individual Files + Combined Workbook</option>
                <option value="individual">Individual Converted Files Only</option>
                <option value="combined">Combined Excel Workbook Only</option>
              </select>
            </div>
          </div>
        );

      case 'tool-05':
        return (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700">Batch GIS Mode</label>
              <select
                value={bulkCfg.t05Mode}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t05Mode: e.target.value as BulkToolSettings['t05Mode'] })}
                className="ess-input w-full text-xs"
              >
                <option value="coords-to-kml">Excel/CSV Coordinates → KML/KMZ</option>
                <option value="kml-to-kmz">Batch Convert KML → KMZ</option>
                <option value="kmz-to-kml">Batch Extract KMZ → KML</option>
                <option value="kml-to-excel">Batch Extract KML/KMZ → Excel</option>
              </select>
            </div>
            {bulkCfg.t05Mode === 'coords-to-kml' && (
              <>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700">Output Format</label>
                  <select
                    value={bulkCfg.t05OutputFormat}
                    onChange={(e) => setBulkCfg({ ...bulkCfg, t05OutputFormat: e.target.value as 'KML' | 'KMZ' })}
                    className="ess-input w-full text-xs"
                  >
                    <option value="KMZ">KMZ (Compressed)</option>
                    <option value="KML">KML (XML)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700">Input CRS</label>
                  <select
                    value={bulkCfg.t05InputCrs}
                    onChange={(e) =>
                      setBulkCfg({ ...bulkCfg, t05InputCrs: e.target.value as 'WGS84_UTM' | 'WGS84_GEO' })
                    }
                    className="ess-input w-full text-xs"
                  >
                    <option value="WGS84_UTM">WGS84 UTM</option>
                    <option value="WGS84_GEO">WGS84 Lat/Lon</option>
                  </select>
                </div>
                {bulkCfg.t05InputCrs === 'WGS84_UTM' && (
                  <>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">UTM Zone</label>
                      <select
                        value={bulkCfg.t05UtmZone}
                        onChange={(e) => setBulkCfg({ ...bulkCfg, t05UtmZone: parseInt(e.target.value, 10) })}
                        className="ess-input w-full font-mono text-xs"
                      >
                        {Array.from({ length: 60 }, (_, i) => i + 1).map((z) => (
                          <option key={z} value={z}>Zone {z}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">Hemisphere</label>
                      <select
                        value={bulkCfg.t05Hemisphere}
                        onChange={(e) => setBulkCfg({ ...bulkCfg, t05Hemisphere: e.target.value as 'N' | 'S' })}
                        className="ess-input w-full text-xs"
                      >
                        <option value="N">North (N)</option>
                        <option value="S">South (S)</option>
                      </select>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        );

      case 'tool-06':
        return (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Start Chainage</label>
              <input
                type="text"
                value={bulkCfg.t06StartChainage}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t06StartChainage: e.target.value })}
                className="ess-input w-full font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Interval (m)</label>
              <input
                type="number"
                min="1"
                value={bulkCfg.t06Interval}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t06Interval: parseFloat(e.target.value) || 50 })}
                className="ess-input w-full font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Tick Length (m)</label>
              <input
                type="number"
                step="1"
                value={bulkCfg.t06TickLength}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t06TickLength: parseFloat(e.target.value) || 5 })}
                className="ess-input w-full font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Layer</label>
              <input
                type="text"
                value={bulkCfg.t06Layer}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t06Layer: e.target.value })}
                className="ess-input w-full font-mono text-xs"
              />
            </div>
          </div>
        );

      case 'tool-07':
        return (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="col-span-2 p-2 rounded bg-amber-50 border border-amber-300 text-[11px] text-amber-950">
              Straight LINE entities only. Saves dimensioned outputs separately — originals are never overwritten.
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Offset (m)</label>
              <input
                type="number"
                step="0.5"
                value={bulkCfg.t07OffsetDistance}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t07OffsetDistance: parseFloat(e.target.value) || 4 })}
                className="ess-input w-full font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Dim Layer</label>
              <input
                type="text"
                value={bulkCfg.t07Layer}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t07Layer: e.target.value })}
                className="ess-input w-full font-mono text-xs"
              />
            </div>
          </div>
        );

      case 'tool-08':
        return (
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-slate-700">Precision:</label>
              <select
                value={bulkCfg.t08Precision}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t08Precision: parseInt(e.target.value, 10) })}
                className="ess-input w-24 font-mono text-xs"
              >
                {[1, 2, 3, 4, 5, 6].map((d) => (
                  <option key={d} value={d}>{d} dec</option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkCfg.t08IncludeSegmentLengths}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t08IncludeSegmentLengths: e.target.checked })}
              />
              Include Segment Lengths
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkCfg.t08SeparateSheetPerPolyline}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t08SeparateSheetPerPolyline: e.target.checked })}
              />
              Separate Sheet Per Polyline
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkCfg.exportCombinedWorkbook}
                onChange={(e) => setBulkCfg({ ...bulkCfg, exportCombinedWorkbook: e.target.checked })}
              />
              Generate Combined Excel Across Drawings
            </label>
          </div>
        );

      case 'tool-09':
        return (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700">Pattern Type</label>
              <select
                value={bulkCfg.t09PatternType}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t09PatternType: e.target.value as CustomPatternType })}
                className="ess-input w-full text-xs"
              >
                {ALL_PATTERNS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Spacing (m)</label>
              <input
                type="number"
                min="2"
                value={bulkCfg.t09Spacing}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t09Spacing: parseFloat(e.target.value) || 30 })}
                className="ess-input w-full font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Size (m)</label>
              <input
                type="number"
                min="1"
                value={bulkCfg.t09Size}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t09Size: parseFloat(e.target.value) || 10 })}
                className="ess-input w-full font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Offset (m)</label>
              <input
                type="number"
                value={bulkCfg.t09LateralOffset}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t09LateralOffset: parseFloat(e.target.value) || 0 })}
                className="ess-input w-full font-mono text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Layer</label>
              <input
                type="text"
                value={bulkCfg.t09Layer}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t09Layer: e.target.value })}
                className="ess-input w-full font-mono text-xs"
              />
            </div>
          </div>
        );

      case 'tool-10':
        return (
          <div className="space-y-2 text-xs">
            <div className="p-2 rounded bg-blue-50 border border-blue-200 text-[11px] text-blue-950">
              Generates a separate layer-wise Excel workbook per drawing + a Combined Multi-Drawing Summary Report.
            </div>
            <div className="flex items-center justify-between">
              <label className="font-semibold text-slate-700">Precision:</label>
              <select
                value={bulkCfg.t10Precision}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t10Precision: parseInt(e.target.value, 10) })}
                className="ess-input w-24 font-mono text-xs"
              >
                {[1, 2, 3, 4, 5, 6].map((d) => (
                  <option key={d} value={d}>{d} dec</option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkCfg.t10SeparateSheetPerLayer}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t10SeparateSheetPerLayer: e.target.checked })}
              />
              Separate Sheet Per Layer
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkCfg.t10IncludeElevation}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t10IncludeElevation: e.target.checked })}
              />
              Include Elevation (Z)
            </label>
          </div>
        );

      case 'tool-11':
        return (
          <div className="space-y-2 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700">Distance Mode</label>
                <select
                  value={bulkCfg.t11DistanceMode}
                  onChange={(e) => setBulkCfg({ ...bulkCfg, t11DistanceMode: e.target.value as DistanceInputMode })}
                  className="ess-input w-full text-xs"
                >
                  <option value="INCREMENTAL">Incremental</option>
                  <option value="CUMULATIVE">Cumulative</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700">Tolerance</label>
                <select
                  value={bulkCfg.t11ToleranceStandard}
                  onChange={(e) => setBulkCfg({ ...bulkCfg, t11ToleranceStandard: e.target.value as ToleranceStandard })}
                  className="ess-input w-full text-xs"
                >
                  <option value="12_SQRT_K">±12√K mm</option>
                  <option value="20_SQRT_K">±20√K mm</option>
                  <option value="CUSTOM_SQRT_K">Custom ±C√K</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700">Adjustment Method</label>
              <select
                value={bulkCfg.t11AdjustmentMethod}
                onChange={(e) => setBulkCfg({ ...bulkCfg, t11AdjustmentMethod: e.target.value as AdjustmentMethod })}
                className="ess-input w-full text-xs"
              >
                <option value="EQUAL_PER_SETUP">Equal per Setup</option>
                <option value="PROPORTIONAL_DISTANCE">Proportional to Distance</option>
                <option value="PROPORTIONAL_SETUPS">Proportional to Setups</option>
              </select>
            </div>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={bulkCfg.exportCombinedWorkbook}
                onChange={(e) => setBulkCfg({ ...bulkCfg, exportCombinedWorkbook: e.target.checked })}
              />
              Export Combined Closure Summary Excel
            </label>
          </div>
        );
    }
  };

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      {/* Header Banner */}
      <div className="relative ess-tool-header overflow-hidden px-4 py-2.5 flex items-center justify-between gap-4 shrink-0">
        <img
          src={BANNER_HIGHWAY_IMG}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute right-0 top-0 h-full w-[42%] object-cover opacity-50 pointer-events-none select-none"
        />
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'linear-gradient(90deg, #082352 0%, #0d3a80 56%, rgba(13, 58, 128, 0.72) 76%, rgba(8, 35, 82, 0.25) 100%)',
          }}
        />
        <div className="relative z-10 flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={goBack}
            title="Back"
            className="p-1.5 rounded-md bg-white/10 hover:bg-white/20 border border-white/20 text-white shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="w-10 h-10 rounded-lg bg-gradient-to-b from-amber-500 to-orange-600 text-white flex items-center justify-center shadow-md border border-white/25 shrink-0">
            <Layers className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-extrabold text-white tracking-tight truncate">
              <span className="text-amber-300">Global Bulk Processing :</span> Multi-File Batch Engine (Tools 01 – 11)
            </h1>
            <p className="text-xs text-sky-100/90 truncate">
              Asynchronous queue manager reusing core survey, levelling, CAD DXF/SCR, KML/KMZ, and Excel services with error isolation &amp; 8-sheet batch reporting
            </p>
          </div>
        </div>
        <div className="relative z-10 hidden md:flex items-center gap-2 shrink-0 text-xs font-mono text-emerald-200 bg-[#071d42]/85 border border-emerald-400/40 px-3 py-1.5 rounded-md">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          Safe Mode: Originals Preserved
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5">
          {/* LEFT 4 COLS: Tool Selector, File Intake, Shared Settings, Output Folder */}
          <div className="xl:col-span-4 flex flex-col gap-2.5">
            {/* 1. Select Tool & Add Files */}
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">
                1. Select Tool (01–11) &amp; Queue Files
              </div>
              <div className="p-3 space-y-2.5 text-xs">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">Target Engineering Tool:</label>
                  <select
                    value={selectedTool}
                    onChange={(e) => setSelectedTool(e.target.value as ToolId)}
                    className="ess-input w-full font-semibold text-xs"
                  >
                    {TOOLS_CATALOG.filter((t) => t.id !== 'tool-12' && t.id !== 'tool-13').map((t) => (
                      <option key={t.id} value={t.id}>
                        Tool {t.number} — {t.name}
                      </option>
                    ))}
                  </select>
                  <div className="mt-1 text-[11px] text-slate-600">
                    Accepted: <span className="font-mono font-semibold text-blue-900">{inputSpec.label}</span>
                  </div>
                </div>

                {/* Hidden File Inputs */}
                <input
                  ref={filePickerRef}
                  type="file"
                  multiple
                  accept={inputSpec.accept}
                  onChange={handleFileInput}
                  className="hidden"
                />
                <input
                  ref={folderPickerRef}
                  type="file"
                  multiple
                  webkitdirectory=""
                  onChange={handleFileInput}
                  className="hidden"
                />
                <input
                  ref={listImportRef}
                  type="file"
                  accept=".txt,.csv"
                  onChange={handleImportFileList}
                  className="hidden"
                />

                {/* Drag & Drop Zone */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragActive(true);
                  }}
                  onDragLeave={() => setIsDragActive(false)}
                  onDrop={handleDrop}
                  onClick={() => filePickerRef.current?.click()}
                  className={`rounded-lg border-2 border-dashed p-3 text-center cursor-pointer transition-colors ${
                    isDragActive
                      ? 'border-blue-600 bg-blue-100/80 text-blue-900'
                      : 'border-blue-300 bg-white hover:bg-blue-50/70 text-slate-700'
                  }`}
                >
                  <Upload className="w-5 h-5 mx-auto mb-1 text-blue-700" />
                  <div className="font-bold text-xs">Drag &amp; Drop Multiple Files Here</div>
                  <div className="text-[11px] text-slate-500">or click to browse local engineering files</div>
                </div>

                {/* Intake Action Buttons */}
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => filePickerRef.current?.click()}
                    className="ess-btn-blue px-2 py-1.5 rounded text-[11px] font-bold flex items-center justify-center gap-1"
                  >
                    <FolderOpen className="w-3.5 h-3.5 shrink-0" /> Add Files
                  </button>
                  <button
                    type="button"
                    onClick={() => folderPickerRef.current?.click()}
                    className="ess-btn-blue px-2 py-1.5 rounded text-[11px] font-bold flex items-center justify-center gap-1"
                  >
                    <FolderInput className="w-3.5 h-3.5 shrink-0" /> Add Folder
                  </button>
                  <button
                    type="button"
                    onClick={() => listImportRef.current?.click()}
                    className="ess-btn-white px-2 py-1.5 rounded text-[11px] font-bold flex items-center justify-center gap-1"
                  >
                    <ListChecks className="w-3.5 h-3.5 shrink-0 text-blue-700" /> Import List
                  </button>
                </div>

                {/* Sample Batch Loader for Instant Testing */}
                <div className="pt-2 border-t border-blue-200 flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeCorruptSample}
                      onChange={(e) => setIncludeCorruptSample(e.target.checked)}
                    />
                    Include 1 corrupt test file
                  </label>
                  <button
                    type="button"
                    onClick={handleLoadSampleBatch}
                    className="ess-btn-purple px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1 shrink-0"
                  >
                    <Database className="w-3.5 h-3.5" /> Load Sample Batch
                  </button>
                </div>
              </div>
            </div>

            {/* 2. Configure Processing Settings */}
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">
                2. Configure Processing Settings (Tool {selectedTool.slice(-2)})
              </div>
              <div className="p-3">{renderToolSpecificSettings()}</div>
            </div>

            {/* 3. Output Folder & Concurrency Safety */}
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">
                3. Output Folder &amp; Execution Controls
              </div>
              <div className="p-3 space-y-2 text-xs">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                    Separate Output Folder Name:
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={bulkCfg.outputFolder}
                      onChange={(e) => setBulkCfg({ ...bulkCfg, outputFolder: e.target.value })}
                      className="ess-input flex-1 font-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setOutputModalOpen(true)}
                      className="ess-btn-white px-2.5 py-1 rounded text-xs font-bold shrink-0"
                    >
                      Open ({metrics.allOutputs.length})
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">Worker Limit:</label>
                    <select
                      value={bulkCfg.workerLimit}
                      onChange={(e) => setBulkCfg({ ...bulkCfg, workerLimit: parseInt(e.target.value, 10) })}
                      className="ess-input w-full font-mono text-xs"
                    >
                      <option value={1}>1 Worker (Serial)</option>
                      <option value={2}>2 Workers (Balanced)</option>
                      <option value={3}>3 Workers</option>
                      <option value={4}>4 Workers (Max)</option>
                    </select>
                  </div>
                  <div className="flex flex-col justify-end">
                    <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={bulkCfg.includeDxfWithScr}
                        onChange={(e) => setBulkCfg({ ...bulkCfg, includeDxfWithScr: e.target.checked })}
                      />
                      Include DXF + SCR
                    </label>
                  </div>
                </div>

                <label className="flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer pt-0.5">
                  <input
                    type="checkbox"
                    checked={bulkCfg.serializeCadOps}
                    onChange={(e) => setBulkCfg({ ...bulkCfg, serializeCadOps: e.target.checked })}
                  />
                  Serialize CAD drawing jobs (1 worker for Tools 07–10 safety)
                </label>
              </div>
            </div>
          </div>

          {/* RIGHT 8 COLS: Batch Telemetry, Progress, Controls & Queue Table */}
          <div className="xl:col-span-8 flex flex-col gap-2.5">
            {/* Overall Progress & Metrics */}
            <div className="ess-panel p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-blue-950">
                  <span>Batch Status:</span>
                  <span
                    className={`font-mono ${
                      metrics.failed > 0
                        ? 'text-red-700'
                        : runnerState === 'cancelled'
                        ? 'text-amber-700'
                        : metrics.total > 0 && metrics.completed === metrics.total
                        ? 'text-emerald-700'
                        : 'text-blue-700'
                    }`}
                  >
                    {metrics.batchLabel}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-xs font-mono text-slate-700">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-blue-700" />
                    Time: <strong>{formatDuration(elapsedMs)}</strong>
                  </span>
                  <span>
                    Overall: <strong>{metrics.overallPct}%</strong>
                  </span>
                </div>
              </div>

              {/* Overall Progress Bar (GPU-composited scaleX + active shimmer) */}
              <div className="w-full h-3 rounded-full bg-blue-100 border border-blue-200 overflow-hidden relative">
                <motion.div
                  className={`h-full w-full origin-left ${
                    metrics.failed > 0 && metrics.remaining === 0
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500'
                      : runnerState === 'cancelled'
                      ? 'bg-red-500'
                      : 'bg-gradient-to-r from-blue-600 to-emerald-500'
                  }`}
                  initial={false}
                  animate={{ scaleX: Math.max(0, Math.min(1, metrics.overallPct / 100)) }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                />
                {runnerState === 'running' && (
                  <div className="ess-progress-shimmer absolute inset-0 pointer-events-none" />
                )}
              </div>

              {/* 5 Clean Numeric KPI Counters */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <div className="bg-white border border-blue-200 rounded-md px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-slate-600">Completed</span>
                  <span className="font-mono font-extrabold text-emerald-700">{metrics.completed}</span>
                </div>
                <div className="bg-white border border-blue-200 rounded-md px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-slate-600">Failed</span>
                  <span className="font-mono font-extrabold text-red-700">{metrics.failed}</span>
                </div>
                <div className="bg-white border border-blue-200 rounded-md px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-slate-600">Pending</span>
                  <span className="font-mono font-extrabold text-blue-800">{metrics.pending}</span>
                </div>
                <div className="bg-white border border-blue-200 rounded-md px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-slate-600">Remaining</span>
                  <span className="font-mono font-extrabold text-slate-900">{metrics.remaining}</span>
                </div>
                <div className="bg-white border border-blue-200 rounded-md px-2.5 py-1.5 flex items-center justify-between">
                  <span className="text-slate-600">Outputs</span>
                  <span className="font-mono font-extrabold text-purple-800">{metrics.allOutputs.length}</span>
                </div>
              </div>
            </div>

            {/* Batch Processing Controls Bar */}
            <div className="ess-panel px-3 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleStartAll}
                  disabled={runnerState === 'running' || runnerState === 'paused' || metrics.pending === 0}
                  className="ess-btn-green px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1 disabled:opacity-45"
                >
                  <Play className="w-3.5 h-3.5 fill-white" /> Start All
                </button>
                <button
                  type="button"
                  onClick={handlePauseAll}
                  disabled={runnerState !== 'running'}
                  className="ess-btn-blue px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1 disabled:opacity-45"
                >
                  <Pause className="w-3.5 h-3.5" /> Pause All
                </button>
                <button
                  type="button"
                  onClick={handleResumeAll}
                  disabled={runnerState !== 'paused'}
                  className="ess-btn-green px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1 disabled:opacity-45"
                >
                  <Play className="w-3.5 h-3.5" /> Resume All
                </button>
                <button
                  type="button"
                  onClick={handleCancelAll}
                  disabled={runnerState !== 'running' && runnerState !== 'paused'}
                  className="ess-btn-red px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1 disabled:opacity-45"
                >
                  <Square className="w-3.5 h-3.5 fill-white" /> Cancel All
                </button>
                <button
                  type="button"
                  onClick={handleRetryFailed}
                  disabled={
                    runnerState === 'running' ||
                    runnerState === 'paused' ||
                    (metrics.failed === 0 && metrics.cancelled === 0)
                  }
                  className="ess-btn-blue px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1 disabled:opacity-45"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Retry Failed
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRemoveSelected}
                  disabled={selectedJobIds.length === 0 || runnerState === 'running'}
                  className="ess-btn-white px-2.5 py-1.5 rounded text-xs font-semibold flex items-center gap-1 disabled:opacity-45"
                >
                  <Trash2 className="w-3.5 h-3.5 text-red-600" /> Remove Selected
                </button>
                <button
                  type="button"
                  onClick={handleClearQueue}
                  disabled={jobs.length === 0 || runnerState === 'running'}
                  className="ess-btn-red px-2.5 py-1.5 rounded text-xs font-semibold disabled:opacity-45"
                >
                  Clear Queue
                </button>
              </div>
            </div>

            {/* Batch Queue Manager DataGrid */}
            <div className="ess-panel flex-1 flex flex-col overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between">
                <span className="text-xs font-bold">
                  Batch Queue Manager ({jobs.length} Job{jobs.length === 1 ? '' : 's'})
                </span>
                <span className="text-[11px] font-mono text-sky-200">
                  Output Dir: /{bulkCfg.outputFolder}/
                </span>
              </div>

              <div className="overflow-auto h-[340px]">
                <table className="ess-grid">
                  <thead>
                    <tr>
                      <th className="w-8 text-center">
                        <input
                          type="checkbox"
                          checked={jobs.length > 0 && selectedJobIds.length === jobs.length}
                          onChange={toggleSelectAll}
                        />
                      </th>
                      <th className="w-24">Job ID</th>
                      <th>File Name</th>
                      <th className="w-36">Tool</th>
                      <th className="w-28">Status</th>
                      <th className="w-32">Progress</th>
                      <th>Output</th>
                      <th>Error / Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {jobs.map((job) => {
                      const toolDef = TOOLS_CATALOG.find((t) => t.id === job.toolId)!;
                      const isSel = selectedJobIds.includes(job.jobId);
                      return (
                        <tr key={job.jobId} className={isSel ? 'bg-blue-50' : ''}>
                          <td className="text-center">
                            <input
                              type="checkbox"
                              checked={isSel}
                              onChange={() => toggleSelectJob(job.jobId)}
                            />
                          </td>
                          <td className="font-mono text-[11px] font-bold text-blue-950">{job.jobId}</td>
                          <td>
                            <div className="font-semibold text-slate-900 truncate max-w-[190px]" title={job.fileName}>
                              {job.fileName}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500">{formatBytes(job.fileSize)}</div>
                          </td>
                          <td>
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold">
                              <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold text-white ${toolDef.badgeBg}`}>
                                {toolDef.number}
                              </span>
                              <span className="truncate max-w-[105px]">{toolDef.shortName}</span>
                            </span>
                          </td>
                          <td>
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                                job.status === 'Completed'
                                  ? 'text-emerald-700'
                                  : job.status === 'Failed'
                                  ? 'text-red-700'
                                  : job.status === 'Running'
                                  ? 'text-blue-700'
                                  : job.status === 'Cancelled'
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                              }`}
                            >
                              {job.status === 'Completed' && <CheckCircle2 className="w-3.5 h-3.5" />}
                              {job.status === 'Failed' && <XCircle className="w-3.5 h-3.5" />}
                              {job.status === 'Cancelled' && <AlertTriangle className="w-3.5 h-3.5" />}
                              {job.status}
                            </span>
                          </td>
                          <td>
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden relative">
                                  <motion.div
                                    className={`h-full w-full origin-left ${
                                      job.status === 'Failed'
                                        ? 'bg-red-500'
                                        : job.status === 'Completed'
                                        ? 'bg-emerald-600'
                                        : 'bg-blue-600'
                                    }`}
                                    initial={false}
                                    animate={{ scaleX: Math.max(0, Math.min(1, job.progress / 100)) }}
                                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                                  />
                                  {job.status === 'Running' && (
                                    <div className="ess-progress-shimmer absolute inset-0 pointer-events-none" />
                                  )}
                                </div>
                                <span className="font-mono text-[10px] w-8 text-right tabular-nums">
                                  {job.progress}%
                                </span>
                              </div>
                              {job.status === 'Running' && job.stageLabel && (
                                <div className="text-[10px] font-mono text-blue-800 truncate max-w-[140px]">
                                  {job.stageLabel}
                                  {job.totalRecords
                                    ? ` (${(job.processedRecords ?? 0).toLocaleString()}/${job.totalRecords.toLocaleString()})`
                                    : ''}
                                </div>
                              )}
                            </div>
                          </td>
                          <td>
                            {job.outputs.length > 0 ? (
                              <div className="flex flex-col gap-0.5">
                                {job.outputs.map((art) => (
                                  <button
                                    key={art.id}
                                    type="button"
                                    onClick={() => triggerFileDownload(art.blob, art.fileName)}
                                    title={`Download ${art.fileName} (${art.summary})`}
                                    className="text-left text-[11px] font-mono text-blue-700 hover:underline flex items-center gap-1 truncate max-w-[180px]"
                                  >
                                    <Download className="w-3 h-3 shrink-0" />
                                    <span className="truncate">{art.fileName}</span>
                                  </button>
                                ))}
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">—</span>
                            )}
                          </td>
                          <td className="max-w-[200px]">
                            {job.error ? (
                              <span className="text-[11px] text-red-700 font-semibold leading-tight block">
                                {job.error}
                              </span>
                            ) : job.warning ? (
                              <span className="text-[11px] text-amber-800 leading-tight block">
                                Warning: {job.warning}
                              </span>
                            ) : job.status === 'Completed' ? (
                              <span className="text-[11px] text-emerald-700 font-mono">
                                {job.recordCount} recs · {job.durationMs} ms
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {jobs.length === 0 && (
                      <tr>
                        <td colSpan={8} className="text-center py-12 text-slate-500 text-xs">
                          No files in batch queue. Select a tool (01–10), drag &amp; drop files, add a folder, or click <strong>Load Sample Batch</strong>.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Output & Reporting Action Bar */}
      <div className="ess-panel px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOutputModalOpen(true)}
            className="ess-btn-purple px-3.5 py-2 rounded-md text-xs font-bold flex items-center gap-1.5"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Open Output Folder ({metrics.allOutputs.length})
          </button>
          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={metrics.allOutputs.length === 0}
            className="ess-btn-blue px-3.5 py-2 rounded-md text-xs font-bold flex items-center gap-1.5 disabled:opacity-45"
          >
            <Archive className="w-3.5 h-3.5" />
            Download All Outputs (.ZIP)
          </button>
          <button
            type="button"
            onClick={handleExportBatchReport}
            disabled={jobs.length === 0}
            className="ess-btn-green px-3.5 py-2 rounded-md text-xs font-bold flex items-center gap-1.5 disabled:opacity-45"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Batch Report (8-Sheet Excel)
          </button>
        </div>

        <button
          type="button"
          onClick={goBack}
          className="ess-btn-red px-3.5 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
        >
          <X className="w-3.5 h-3.5" /> Close
        </button>
      </div>

      {/* OUTPUT FOLDER EXPLORER MODAL */}
      {outputModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="w-full max-w-3xl ess-panel overflow-hidden shadow-2xl">
            <div className="ess-panel-header px-4 py-2.5 flex items-center justify-between">
              <span className="text-sm font-bold flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-amber-300" />
                Output Folder: /{bulkCfg.outputFolder}/ ({metrics.allOutputs.length} Files)
              </span>
              <button
                type="button"
                onClick={() => setOutputModalOpen(false)}
                className="p-0.5 hover:bg-white/15 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#edf4fc] space-y-3 text-xs">
              {metrics.allOutputs.length === 0 ? (
                <div className="bg-white border border-blue-200 rounded p-8 text-center text-slate-600">
                  Output folder is empty. Start a batch to generate separated output files without modifying your originals.
                </div>
              ) : (
                <div className="max-h-[340px] overflow-auto border border-blue-200 rounded bg-white">
                  <table className="ess-grid">
                    <thead>
                      <tr>
                        <th>Output File</th>
                        <th>Format</th>
                        <th>Source</th>
                        <th>Summary</th>
                        <th className="text-right">Size</th>
                        <th className="text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {metrics.allOutputs.map((art) => (
                        <tr key={art.id}>
                          <td className="font-mono font-bold text-blue-950">{art.fileName}</td>
                          <td className="font-mono text-[11px]">{art.format}</td>
                          <td className="text-[11px] truncate max-w-[140px]">{art.sourceFile}</td>
                          <td className="text-[11px] text-slate-700">{art.summary}</td>
                          <td className="text-right font-mono text-[11px]">{formatBytes(art.sizeBytes)}</td>
                          <td className="text-center whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {art.textPreview && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCodeModal({
                                      title: `Bulk Output Preview — ${art.fileName}`,
                                      subtitle: `${art.folderPath}/${art.fileName} (${art.summary})`,
                                      content: art.textPreview!,
                                      fileName: art.fileName,
                                      language:
                                        art.format === 'DXF'
                                          ? 'DXF'
                                          : art.format === 'KML'
                                          ? 'KML'
                                          : 'SCR',
                                    })
                                  }
                                  className="p-1 rounded bg-blue-100 hover:bg-blue-200 text-blue-900"
                                  title="Inspect Generated Code"
                                >
                                  <FileCode2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => triggerFileDownload(art.blob, art.fileName)}
                                className="p-1 rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-900"
                                title="Download File"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] text-slate-600 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-blue-700" />
                  All output filenames are de-duplicated automatically; original source files remain untouched.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadZip}
                    disabled={metrics.allOutputs.length === 0}
                    className="ess-btn-green px-3.5 py-1.5 rounded text-xs font-bold flex items-center gap-1.5 disabled:opacity-45"
                  >
                    <Archive className="w-3.5 h-3.5" /> Download Folder (.ZIP)
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutputModalOpen(false)}
                    className="ess-btn-red px-3 py-1.5 rounded text-xs font-bold"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
