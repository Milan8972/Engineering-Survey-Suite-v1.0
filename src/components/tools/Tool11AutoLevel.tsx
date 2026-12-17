import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  Database,
  FileSpreadsheet,
  FolderOpen,
  Layers,
  Plus,
  Ruler,
  Scale,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import { AutoLispIntegrationManager } from '../../services/autolisp/AutoLispIntegrationManager';
import { CSVExportService } from '../../services/autodesk/CentralImportExportService';
import { ExcelIntegrationManager } from '../../services/excel';
import {
  AdjustmentMethod,
  AutoLevelAnalysisResult,
  AutoLevelConfig,
  AutoLevelInputRow,
  computeAutoLevelFieldBook,
  DistanceInputMode,
  exportAutoLevelExcelWorkbook,
  importAutoLevelFieldBookFile,
  ToleranceStandard,
} from '../../services/autoLevelService';
import { ActiveProjectBar } from '../ActiveProjectBar';
import { ToolHeaderBanner } from '../ToolHeaderBanner';

const SAMPLE_FLY_LEVELLING_ROWS: AutoLevelInputRow[] = [
  { id: 'al1', station: 'BM1', bs: '1.250', is: '', fs: '', distance: '0', remarks: 'Starting BM (TBM-01)', knownRl: '100.000', userWeightOrCorrection: '0' },
  { id: 'al2', station: 'CP1', bs: '1.450', is: '', fs: '1.850', distance: '250', remarks: 'Change Point 1', userWeightOrCorrection: '1' },
  { id: 'al3', station: 'P1', bs: '', is: '1.625', fs: '', distance: '150', remarks: 'Culvert Invert Spot', userWeightOrCorrection: '0' },
  { id: 'al4', station: 'CP2', bs: '1.325', is: '', fs: '1.725', distance: '200', remarks: 'Change Point 2', userWeightOrCorrection: '1' },
  { id: 'al5', station: 'P2', bs: '', is: '1.180', fs: '', distance: '150', remarks: 'Road Crown CL', userWeightOrCorrection: '0' },
  { id: 'al6', station: 'CP3', bs: '1.580', is: '', fs: '1.210', distance: '250', remarks: 'Change Point 3', userWeightOrCorrection: '1' },
  { id: 'al7', station: 'BM2', bs: '', is: '', fs: '1.492', distance: '250', remarks: 'Closing BM (TBM-02)', userWeightOrCorrection: '1' },
];

const ZERO_ERROR_CHECK_ROWS: AutoLevelInputRow[] = [
  { id: 'ze1', station: 'BM-A', bs: '1.420', is: '', fs: '', distance: '0', remarks: 'Starting BM', knownRl: '50.000', userWeightOrCorrection: '0' },
  { id: 'ze2', station: 'TP-1', bs: '', is: '1.680', fs: '', distance: '80', remarks: 'Intermediate', userWeightOrCorrection: '0' },
  { id: 'ze3', station: 'CP-1', bs: '1.915', is: '', fs: '1.125', distance: '120', remarks: 'Change Point', userWeightOrCorrection: '1' },
  { id: 'ze4', station: 'TP-2', bs: '', is: '1.540', fs: '', distance: '100', remarks: 'Intermediate', userWeightOrCorrection: '0' },
  { id: 'ze5', station: 'BM-B', bs: '', is: '', fs: '1.210', distance: '150', remarks: 'Closing BM', userWeightOrCorrection: '1' },
];

/**
 * AutoCAD-style Dark Canvas Elevation Profile & Instrument Setup (HI) Diagram
 */
const LevelProfileCanvas: React.FC<{
  analysis: AutoLevelAnalysisResult;
  precision: number;
  heightClass?: string;
}> = ({ analysis, precision, heightClass = 'h-[230px]' }) => {
  const validRows = analysis.rows.filter((r) => r.hasValidCalc && r.rlHi !== null);

  if (validRows.length < 2) {
    return (
      <div className={`w-full ${heightClass} rounded-lg bg-[#081528] border border-[#234d82] flex flex-col items-center justify-center text-center px-4`}>
        <AlertTriangle className="w-7 h-7 text-amber-400 mb-1.5" />
        <div className="text-xs font-bold text-sky-100">Profile Preview Paused</div>
        <div className="text-[11px] text-sky-300/80 max-w-xs mt-0.5">
          Fix incomplete or invalid field-book observations to plot HI sight lines and Reduced Levels.
        </div>
      </div>
    );
  }

  const W = 640;
  const H = 260;
  const padL = 56;
  const padR = 28;
  const padT = 24;
  const padB = 38;

  const dists = validRows.map((r) => r.cumulativeDistance);
  const allEqualDist = dists.every((d) => d === dists[0]);
  const xVal = (r: (typeof validRows)[number], idx: number) => (allEqualDist ? idx : r.cumulativeDistance);

  const xs = validRows.map((r, i) => xVal(r, i));
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const spanX = Math.max(1e-6, maxX - minX);

  const elevValues: number[] = [];
  validRows.forEach((r) => {
    if (r.rlHi !== null) elevValues.push(r.rlHi);
    if (r.adjustedRl !== null) elevValues.push(r.adjustedRl);
    if (r.hi !== null) elevValues.push(r.hi);
    if (r.usedHi !== null) elevValues.push(r.usedHi);
  });
  const rawMinY = Math.min(...elevValues);
  const rawMaxY = Math.max(...elevValues);
  const padY = Math.max(0.25, (rawMaxY - rawMinY) * 0.16);
  const minY = rawMinY - padY;
  const maxY = rawMaxY + padY;
  const spanY = Math.max(1e-6, maxY - minY);

  const toSx = (val: number) => padL + ((val - minX) / spanX) * (W - padL - padR);
  const toSy = (val: number) => H - padB - ((val - minY) / spanY) * (H - padT - padB);

  const calcPolylinePts = validRows.map((r, i) => `${toSx(xVal(r, i)).toFixed(1)},${toSy(r.rlHi!).toFixed(1)}`).join(' ');
  const adjPolylinePts = analysis.adjustmentValid
    ? validRows
        .filter((r) => r.adjustedRl !== null)
        .map((r) => {
          const idx = validRows.indexOf(r);
          return `${toSx(xVal(r, idx)).toFixed(1)},${toSy(r.adjustedRl!).toFixed(1)}`;
        })
        .join(' ')
    : '';

  // Compute HI line spans per setup
  const setupSpans: Array<{ setupNum: number; hi: number; x1: number; x2: number }> = [];
  const maxSetup = Math.max(...validRows.map((r) => r.setupOpened ?? r.setupNumber));
  for (let s = 1; s <= maxSetup; s++) {
    const startRowIdx = validRows.findIndex((r) => r.setupOpened === s);
    const obsIndices = validRows
      .map((r, idx) => (r.setupNumber === s ? idx : -1))
      .filter((idx) => idx >= 0);
    if (startRowIdx >= 0 && obsIndices.length > 0) {
      const hiVal = validRows[startRowIdx].hi;
      if (hiVal !== null) {
        const lastIdx = Math.max(...obsIndices);
        setupSpans.push({
          setupNum: s,
          hi: hiVal,
          x1: toSx(xVal(validRows[startRowIdx], startRowIdx)),
          x2: toSx(xVal(validRows[lastIdx], lastIdx)),
        });
      }
    }
  }

  return (
    <div className={`w-full ${heightClass} rounded-lg bg-[#081528] border border-[#234d82] overflow-hidden relative flex flex-col`}>
      <div className="px-2.5 py-1 bg-[#0b1f3d] border-b border-[#1c3d6e] flex flex-wrap items-center justify-between gap-2 text-[10px] text-sky-200 shrink-0">
        <div className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="w-3 h-0.5 bg-[#facc15] inline-block" /> Calc RL
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-0.5 border-t-2 border-dashed border-[#22d3ee] inline-block" /> Adjusted RL
          </span>
          <span className="flex items-center gap-1">
            <span className="w-3 h-0.5 border-t border-dotted border-[#4ade80] inline-block" /> Line of Collimation (HI)
          </span>
        </div>
        <span className="font-mono text-amber-300">
          Setups: {analysis.setupCount} | Dist: {analysis.totalDistanceM.toFixed(1)} m
        </span>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} className="w-full flex-1 min-h-0">
        {/* CAD Grid */}
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padT + t * (H - padT - padB);
          const elev = maxY - t * spanY;
          return (
            <g key={t}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#142d52" strokeWidth="1" />
              <text x={padL - 6} y={y + 3} textAnchor="end" fill="#64748b" fontSize="9" fontFamily="JetBrains Mono, monospace">
                {elev.toFixed(2)}
              </text>
            </g>
          );
        })}

        {/* HI Collimation Horizontal Sight Lines + Staff Drop Lines */}
        {setupSpans.map((sp) => {
          const yHi = toSy(sp.hi);
          return (
            <g key={sp.setupNum}>
              <line
                x1={sp.x1}
                y1={yHi}
                x2={sp.x2}
                y2={yHi}
                stroke="#4ade80"
                strokeWidth="1.4"
                strokeDasharray="4 3"
              />
              <text
                x={(sp.x1 + sp.x2) / 2}
                y={yHi - 5}
                textAnchor="middle"
                fill="#86efac"
                fontSize="8.5"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                HI{sp.setupNum}={sp.hi.toFixed(precision)}
              </text>
            </g>
          );
        })}

        {/* Vertical Staff Sight Lines from HI down to station ground */}
        {validRows.map((r, idx) => {
          const sx = toSx(xVal(r, idx));
          const syGround = toSy(r.rlHi!);
          const lines: React.ReactNode[] = [];
          if (r.usedHi !== null) {
            lines.push(
              <line
                key={`used-${r.id}`}
                x1={sx}
                y1={toSy(r.usedHi)}
                x2={sx}
                y2={syGround}
                stroke="#f87171"
                strokeWidth="1"
                strokeOpacity="0.65"
              />
            );
          }
          if (r.hi !== null) {
            lines.push(
              <line
                key={`bs-${r.id}`}
                x1={sx + (r.usedHi !== null ? 2.5 : 0)}
                y1={toSy(r.hi)}
                x2={sx + (r.usedHi !== null ? 2.5 : 0)}
                y2={syGround}
                stroke="#4ade80"
                strokeWidth="1"
                strokeOpacity="0.7"
              />
            );
          }
          return lines;
        })}

        {/* Ground Calculated RL Polyline */}
        <polyline points={calcPolylinePts} fill="none" stroke="#facc15" strokeWidth="2.2" strokeLinejoin="round" />

        {/* Adjusted RL Polyline */}
        {adjPolylinePts && (
          <polyline
            points={adjPolylinePts}
            fill="none"
            stroke="#22d3ee"
            strokeWidth="1.8"
            strokeDasharray="5 3"
            strokeLinejoin="round"
          />
        )}

        {/* Station Markers & Labels */}
        {validRows.map((r, idx) => {
          const sx = toSx(xVal(r, idx));
          const sy = toSy(r.rlHi!);
          const isBm = r.role === 'START_BM' || r.role === 'CLOSING_BM';
          const isCp = r.role === 'CHANGE_POINT';
          return (
            <g key={r.id}>
              <circle
                cx={sx}
                cy={sy}
                r={isBm ? 4.5 : isCp ? 3.8 : 3}
                fill={isBm ? '#f97316' : isCp ? '#facc15' : '#38bdf8'}
                stroke="#ffffff"
                strokeWidth="1"
              />
              <text
                x={sx}
                y={H - 22}
                textAnchor="middle"
                fill="#e2e8f0"
                fontSize="9"
                fontWeight="700"
                fontFamily="JetBrains Mono, monospace"
              >
                {r.station}
              </text>
              <text
                x={sx}
                y={H - 10}
                textAnchor="middle"
                fill="#7dd3fc"
                fontSize="8"
                fontFamily="JetBrains Mono, monospace"
              >
                {r.rlHi!.toFixed(precision)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export const Tool11AutoLevel: React.FC = () => {
  const {
    settings,
    civil3dDoc,
    autodeskStatus,
    executeSafeDrawingModification,
    navigate,
    addReport,
    notify,
    requestConfirm,
  } = useSuite();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<'fieldbook' | 'closure' | 'adjustment' | 'profile'>('fieldbook');

  const [rows, setRows] = useState<AutoLevelInputRow[]>(() =>
    SAMPLE_FLY_LEVELLING_ROWS.map((r) => ({ ...r }))
  );

  const [config, setConfig] = useState<AutoLevelConfig>({
    startingBmRl: 100.0,
    knownClosingBmRl: 99.316,
    distanceMode: 'INCREMENTAL',
    toleranceStandard: '12_SQRT_K',
    customToleranceCoeff: 12,
    customToleranceFixedMm: 10,
    adjustmentMethod: 'PROPORTIONAL_DISTANCE',
    userDistributionMode: 'WEIGHTS',
    precision: settings.defaultPrecision >= 3 ? settings.defaultPrecision : 3,
  });

  const analysis = useMemo(() => computeAutoLevelFieldBook(rows, config), [rows, config]);

  useEffect(() => {
    AutoLispIntegrationManager.setToolContext('tool-11', {
      levelBenchmarks: analysis.rows
        .filter((r) => r.rlHi !== null)
        .map((r) => ({
          station: r.station,
          rl: r.rlHi!,
          adjustedRl: r.adjustedRl,
          distance: r.cumulativeDistance,
          remarks: r.remarks,
        })),
    });
  }, [analysis.rows]);

  const p = config.precision;
  const fmt = (val: number | null | undefined, digits = p) =>
    val !== null && val !== undefined && Number.isFinite(val) ? val.toFixed(digits) : '—';

  const updateRowField = (id: string, field: keyof AutoLevelInputRow, value: string) => {
    setRows((prev) =>
      prev.map((r, idx) => {
        if (r.id !== id) return r;
        const next = { ...r, [field]: value };
        // Keep startingBmRl synced if user edits Row 1 knownRl directly
        if (idx === 0 && field === 'knownRl') {
          const parsed = Number(value.trim());
          if (Number.isFinite(parsed)) {
            setConfig((c) => ({ ...c, startingBmRl: parsed }));
          }
        }
        return next;
      })
    );
  };

  const handleAddRow = (presetType: 'IS' | 'CP' | 'CLOSING') => {
    const idx = rows.length + 1;
    const newRow: AutoLevelInputRow =
      presetType === 'CP'
        ? {
            id: `al-${Date.now()}`,
            station: `CP${rows.filter((r) => r.station.toUpperCase().startsWith('CP')).length + 1}`,
            bs: '1.350',
            is: '',
            fs: '1.650',
            distance: '100',
            remarks: 'Change Point',
            userWeightOrCorrection: '1',
          }
        : presetType === 'CLOSING'
        ? {
            id: `al-${Date.now()}`,
            station: `BM${idx}`,
            bs: '',
            is: '',
            fs: '1.500',
            distance: '100',
            remarks: 'Closing BM',
            userWeightOrCorrection: '1',
          }
        : {
            id: `al-${Date.now()}`,
            station: `P${rows.filter((r) => /^P\d+/i.test(r.station)).length + 1}`,
            bs: '',
            is: '1.450',
            fs: '',
            distance: '50',
            remarks: 'Intermediate',
            userWeightOrCorrection: '0',
          };

    // Insert IS/CP before Closing row if last row already looks like a Closing FS-only station
    setRows((prev) => {
      if (prev.length >= 2 && presetType !== 'CLOSING') {
        const last = prev[prev.length - 1];
        const lastIsClosing = last.fs.trim() !== '' && last.bs.trim() === '' && last.is.trim() === '';
        if (lastIsClosing) {
          return [...prev.slice(0, -1), newRow, last];
        }
      }
      return [...prev, newRow];
    });
  };

  const handleDeleteRow = (id: string) => {
    if (rows.length <= 2) {
      notify('warning', 'Minimum Rows Required', 'Keep at least 2 stations (Starting BM and Closing Station).');
      return;
    }
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const imported = await importAutoLevelFieldBookFile(file);
      setRows(imported.rows);
      setConfig((prev) => ({
        ...prev,
        startingBmRl: imported.startingBmRl ?? prev.startingBmRl,
        knownClosingBmRl: imported.knownClosingBmRl ?? prev.knownClosingBmRl,
      }));
      notify(
        'success',
        'Field Book Imported',
        `Loaded ${imported.rows.length} rows from "${file.name}" (sheet: ${imported.sourceSheet}).`
      );
    } catch (err) {
      notify('error', 'Import Failed', err instanceof Error ? err.message : 'Unable to parse Auto Level file.');
    }
  };

  const handleSnapClosingCorrection = () => {
    if (!analysis.isValidSequence || analysis.signedClosingErrorM === null) {
      notify('warning', 'Cannot Snap', 'Fix observation sequence errors before snapping closing correction.');
      return;
    }
    const targetCorr = (-analysis.signedClosingErrorM).toFixed(config.precision + 1);
    setRows((prev) =>
      prev.map((r, idx) => (idx === prev.length - 1 ? { ...r, userWeightOrCorrection: targetCorr } : r))
    );
    notify('success', 'Closing Correction Snapped', `Final station correction set to ${targetCorr} m so Adjusted RL matches Known Closing BM RL.`);
  };

  const handleExportExcel = () => {
    if (!analysis.isValidSequence) {
      notify(
        'error',
        'Validation Errors Present',
        'Fix the highlighted field-book observation errors before exporting official Reduced Levels.'
      );
      return;
    }
    const fileName = 'Auto_Level_Fly_Levelling_FieldBook.xlsx';
    exportAutoLevelExcelWorkbook(fileName, rows, config, analysis);

    addReport({
      toolId: 'tool-11',
      toolName: 'Tool 11 — Auto Level Fly Levelling',
      title: `Exported 7-Sheet Auto Level Field Book (${rows.length} stations)`,
      summary: `Closure Error: ${analysis.signedClosingErrorMm?.toFixed(2)} mm | Permissible (${analysis.toleranceLabel}): ±${analysis.permissibleErrorMm?.toFixed(2) ?? 'N/A'} mm | Status: ${analysis.closurePassed === true ? 'PASS' : analysis.closurePassed === false ? 'FAIL' : 'N/A'}`,
      recordCount: rows.length,
      status: analysis.closurePassed === false ? 'Warning' : 'Success',
      details: [
        `Method: HI & Rise/Fall (${analysis.allArithmeticPassed ? '3/3 Arithmetic Checks PASSED' : 'Arithmetic Check FAILED'})`,
        `Total Distance: ${analysis.totalDistanceM.toFixed(2)} m (${analysis.totalDistanceKm.toFixed(4)} km), Setups: ${analysis.setupCount}`,
        `Calculated Closing RL: ${fmt(analysis.calculatedClosingRl)} m | Known Closing RL: ${fmt(analysis.knownClosingBmRl)} m`,
        `Adjusted Closing RL: ${fmt(analysis.adjustedClosingRl)} m`,
      ],
      outputFile: fileName,
    });
    notify('success', '7-Sheet Excel Exported', `Downloaded "${fileName}" with all 7 Auto Level worksheets.`);
  };

  const handleSyncBmsFromCivil3D = () => {
    const cogoBms = AutodeskIntegrationManager.civil3d.points
      .listCogoPoints(civil3dDoc)
      .filter((pt) => pt.pointGroup.toLowerCase().includes('benchmark') || pt.name.toUpperCase().startsWith('BM'));
    if (cogoBms.length === 0) {
      notify('warning', 'No Benchmarks Found', 'Central Civil 3D COGO point store has no Benchmark elevations.');
      return;
    }
    const startBm = cogoBms[0];
    const closeBm = cogoBms[cogoBms.length - 1];
    setConfig((prev) => ({
      ...prev,
      startingBmRl: startBm.elevation,
      knownClosingBmRl: closeBm.elevation,
    }));
    setRows((prev) =>
      prev.map((r, idx) =>
        idx === 0
          ? { ...r, station: startBm.name, knownRl: startBm.elevation.toFixed(p), remarks: `Synced Civil 3D ${startBm.rawDescription}` }
          : idx === prev.length - 1
          ? { ...r, station: closeBm.name, remarks: `Closing Civil 3D ${closeBm.rawDescription}` }
          : r
      )
    );
    AutodeskIntegrationManager.logging.record(
      'INFO',
      'CIVIL3D',
      'Tool 11',
      `Synced Starting BM (${startBm.name} RL=${startBm.elevation.toFixed(3)} m) and Closing BM (${closeBm.name} RL=${closeBm.elevation.toFixed(3)} m) from Civil 3D COGO points.`
    );
    notify('success', 'Benchmarks Synced', `Loaded RLs from Civil 3D COGO points: ${startBm.name} (${startBm.elevation.toFixed(3)} m) → ${closeBm.name} (${closeBm.elevation.toFixed(3)} m).`);
  };

  const handlePlotAdjustedRlsToCad = () => {
    if (!analysis.isValidSequence) {
      notify('error', 'Fix Sequence First', 'Resolve Auto Level field-book errors before plotting Reduced Levels to CAD.');
      return;
    }
    const validStations = analysis.rows.filter((r) => (r.adjustedRl ?? r.rlHi) !== null);
    const records = validStations.map((r, idx) => {
      const rl = r.adjustedRl ?? r.rlHi!;
      return {
        x: 625430 + r.cumulativeDistance * 0.5,
        y: 2578300 + idx * 12,
        z: rl,
        text: `${r.station} RL=${rl.toFixed(p)}m`,
      };
    });
    const cadEntities = AutodeskIntegrationManager.autocad.text.buildTextEntities(records, {
      layer: 'AUTOLEVEL_RL',
      color: 'Green',
      textHeight: 2.2,
      rotation: 0,
      plotPointMarker: true,
    });
    executeSafeDrawingModification(
      {
        operationName: 'Plot Adjusted Auto Level RLs to CAD',
        toolSource: 'Tool 11 — Auto Level Fly Levelling',
        affectedObjectCount: cadEntities.length,
        targetLayers: ['AUTOLEVEL_RL'],
        details: [
          `Stations: ${validStations.length} Adjusted Reduced Levels (HI & Fly Levelling)`,
          `Drawing units: ${autodeskStatus.drawingUnits}`,
        ],
        overwriteRisk: false,
      },
      cadEntities,
      'tool11-autolevel-rl',
      (tx) => {
        notify('success', 'RL Labels Plotted', `Transaction ${tx.id}: Plotted ${validStations.length} Auto Level RL labels onto layer AUTOLEVEL_RL.`);
      }
    );
  };

  const handleExportCsv = () => {
    if (!analysis.isValidSequence) {
      notify('error', 'Validation Errors Present', 'Resolve field-book errors before exporting Reduced Levels.');
      return;
    }
    CSVExportService.exportCsv(
      'Auto_Level_Final_Adjusted_RL.csv',
      ['Sl', 'Station', 'BS', 'IS', 'FS', 'Rise', 'Fall', 'HI', 'Calc_RL', 'Cum_Dist_m', 'Correction_m', 'Adjusted_RL', 'Remarks'],
      analysis.rows.map((r) => [
        r.rowIndex + 1,
        r.station,
        r.rawBs,
        r.rawIs,
        r.rawFs,
        r.rise !== null ? r.rise.toFixed(p) : '',
        r.fall !== null ? r.fall.toFixed(p) : '',
        (r.hi ?? r.usedHi) !== null ? (r.hi ?? r.usedHi)!.toFixed(p) : '',
        r.rlHi !== null ? r.rlHi.toFixed(p) : '',
        r.cumulativeDistance.toFixed(2),
        r.cumulativeCorrection !== null ? r.cumulativeCorrection.toFixed(p + 1) : '',
        r.adjustedRl !== null ? r.adjustedRl.toFixed(p) : '',
        r.remarks,
      ])
    );
    AutodeskIntegrationManager.logging.record('SUCCESS', 'IMPORT_EXPORT', 'Tool 11', 'Exported Auto Level Adjusted RL CSV.');
    notify('success', 'CSV Exported', 'Downloaded "Auto_Level_Final_Adjusted_RL.csv".');
  };

  const handleLoadSample = (preset: 'fly' | 'exact') => {
    if (preset === 'fly') {
      setRows(SAMPLE_FLY_LEVELLING_ROWS.map((r) => ({ ...r })));
      setConfig((prev) => ({
        ...prev,
        startingBmRl: 100.0,
        knownClosingBmRl: 99.316,
        distanceMode: 'INCREMENTAL',
      }));
      notify('info', 'Sample Loaded', 'Loaded 7-station Fly Levelling field book (4 setups, 1,250 m, +12.0 mm error).');
    } else {
      setRows(ZERO_ERROR_CHECK_ROWS.map((r) => ({ ...r })));
      setConfig((prev) => ({
        ...prev,
        startingBmRl: 50.0,
        knownClosingBmRl: 51.0,
        distanceMode: 'INCREMENTAL',
      }));
      notify('info', 'Zero-Error Sample Loaded', 'Loaded closed levelling run closing exactly on Known BM RL = 51.000 m.');
    }
  };

  const handleOpenInExcelStudio = () => {
    ExcelIntegrationManager.openFromToolPayload({
      title: 'Tool 11 — Auto Level Fly Levelling & Adjusted RLs',
      fileName: 'Auto_Level_Field_Book.xlsx',
      sourceTool: 'Tool 11 (Auto Level)',
      sheetName: 'Level_Book',
      headers: ['Station', 'Role', 'BS', 'IS', 'FS', 'HI (m)', 'Calc RL (m)', 'Cum Dist (m)', 'Correction (m)', 'Adjusted RL (m)', 'Remarks'],
      rows: analysis.rows.map((r) => [
        r.station,
        r.role,
        r.rawBs ? Number(r.rawBs) : '',
        r.rawIs ? Number(r.rawIs) : '',
        r.rawFs ? Number(r.rawFs) : '',
        (r.hi ?? r.usedHi) !== null ? Number((r.hi ?? r.usedHi)!.toFixed(p)) : '',
        r.rlHi !== null ? Number(r.rlHi.toFixed(p)) : '',
        Number(r.cumulativeDistance.toFixed(2)),
        r.cumulativeCorrection !== null ? Number(r.cumulativeCorrection.toFixed(p + 1)) : '',
        r.adjustedRl !== null ? Number(r.adjustedRl.toFixed(p)) : '',
        r.remarks,
      ]),
      groupByColumn: 'Role',
      numericColumn: 'Adjusted RL (m)',
    });
    navigate('excel-workspace');
    notify('success', 'Opened in Excel Studio', `Loaded ${analysis.rows.length} Auto Level field-book stations into Central Excel Engine.`);
  };

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      <ToolHeaderBanner toolId="tool-11" />
      <ActiveProjectBar
        toolNumber="11"
        suggestedInputSubfolder="01_Input/Excel"
        suggestedOutputSubfolder="04_Reports/Levelling"
        onOpenInExcel={handleOpenInExcelStudio}
        onApplyProjectContext={(proj) => {
          setConfig((prev) => ({
            ...prev,
            precision: proj.coordinatePrecision >= 3 ? proj.coordinatePrecision : 3,
          }));
          notify('info', 'Project Elevation Precision Applied', `Auto Level precision set to ${Math.max(3, proj.coordinatePrecision)} decimals from ${proj.projectId}.`);
        }}
        onLoadValidatedData={(dataset) => {
          const bmRecords = dataset.validRecords.filter((r) => {
            const hasZ = typeof r.parsedElevation === 'number' && Number.isFinite(r.parsedElevation);
            if (!hasZ) return false;
            const text = `${r.current.pointId} ${r.current.code} ${r.current.description}`.toUpperCase();
            return text.includes('BM') || text.includes('TBM') || text.includes('BENCH');
          });
          if (bmRecords.length === 0) {
            notify('warning', 'No Benchmark RLs Found', 'Validated dataset has no BM/TBM records with Elevation (RL). Tool 11 only accepts optical staff readings and Benchmark RLs.');
            return;
          }
          const startBm = bmRecords[0];
          const closeBm = bmRecords.length > 1 ? bmRecords[bmRecords.length - 1] : null;
          setConfig((prev) => ({
            ...prev,
            startingBmRl: startBm.parsedElevation!,
            knownClosingBmRl: closeBm ? closeBm.parsedElevation! : prev.knownClosingBmRl,
          }));
          setRows((prev) =>
            prev.map((r, idx) =>
              idx === 0
                ? {
                    ...r,
                    station: startBm.current.pointId || r.station,
                    knownRl: startBm.parsedElevation!.toFixed(Math.max(3, config.precision)),
                    remarks: `Validated Start BM (${startBm.current.description || startBm.current.code || 'BM'})`,
                  }
                : closeBm && idx === prev.length - 1
                  ? {
                      ...r,
                      station: closeBm.current.pointId || r.station,
                      remarks: `Validated Closing BM (${closeBm.current.description || closeBm.current.code || 'BM'})`,
                    }
                  : r
            )
          );
          notify(
            'success',
            'Benchmark RLs Imported (Optical Mode)',
            `Loaded Start BM "${startBm.current.pointId}" RL=${startBm.parsedElevation!.toFixed(3)} m${closeBm ? ` and Closing BM "${closeBm.current.pointId}" RL=${closeBm.parsedElevation!.toFixed(3)} m` : ''}. Staff BS/IS/FS readings remain optical-only.`
          );
        }}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv,.txt"
        onChange={handleImportFile}
        className="hidden"
      />

      {/* Sub-Navigation Tabs + Status Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['fieldbook', '1. Field Book (HI & Rise/Fall)', FileSpreadsheet],
              ['closure', '2. Arithmetic & Closure', ClipboardCheck],
              ['adjustment', '3. Adjustment & Final RL', Scale],
              ['profile', '4. Profile & HI Diagram', Layers],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                activeTab === id
                  ? 'bg-gradient-to-b from-[#1e74e6] to-[#114ea8] text-white border-sky-300 shadow-sm'
                  : 'bg-white text-blue-950 border-blue-200 hover:bg-blue-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className={`px-2.5 py-1 rounded font-bold border flex items-center gap-1 ${
              analysis.isValidSequence
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : 'bg-red-50 text-red-800 border-red-300'
            }`}
          >
            {analysis.isValidSequence ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Sequence Valid ({analysis.setupCount} Setups)
              </>
            ) : (
              <>
                <XCircle className="w-3.5 h-3.5 text-red-600" />
                Invalid Sequence (Row {analysis.sequenceHaltedAtRow ?? '—'})
              </>
            )}
          </span>

          <span
            className={`px-2.5 py-1 rounded font-bold border flex items-center gap-1 ${
              analysis.allArithmeticPassed
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                : 'bg-red-50 text-red-800 border-red-300'
            }`}
          >
            Arithmetic: {analysis.allArithmeticPassed ? '3/3 PASS' : 'FAIL / HALTED'}
          </span>

          {analysis.closurePassed !== null && (
            <span
              className={`px-2.5 py-1 rounded font-bold border flex items-center gap-1 ${
                analysis.closurePassed
                  ? 'bg-sky-50 text-sky-900 border-sky-300'
                  : 'bg-amber-50 text-amber-900 border-amber-300'
              }`}
            >
              Closure: {analysis.signedClosingErrorMm !== null ? `${analysis.signedClosingErrorMm >= 0 ? '+' : ''}${analysis.signedClosingErrorMm.toFixed(1)} mm` : '—'} (
              {analysis.closurePassed ? 'PASS' : 'EXCEEDS'})
            </span>
          )}
        </div>
      </div>

      {/* Global Validation Errors / Warnings Banner */}
      {(analysis.globalErrors.length > 0 || analysis.globalWarnings.length > 0) && (
        <div
          className={`px-3 py-2 rounded-lg border text-xs flex flex-col gap-1 shrink-0 ${
            analysis.globalErrors.length > 0
              ? 'bg-red-50 border-red-300 text-red-900'
              : 'bg-amber-50 border-amber-300 text-amber-900'
          }`}
        >
          {analysis.globalErrors.map((err, idx) => (
            <div key={`err-${idx}`} className="flex items-start gap-2 font-semibold">
              <XCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{err}</span>
            </div>
          ))}
          {analysis.globalWarnings.map((warn, idx) => (
            <div key={`warn-${idx}`} className="flex items-start gap-2 font-medium text-amber-900">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{warn}</span>
            </div>
          ))}
        </div>
      )}

      {/* MAIN CONTENT BODY BY TAB */}
      <div className="flex-1 min-h-0 overflow-hidden">
        {/* TAB 1: FIELD BOOK & SETTINGS */}
        {activeTab === 'fieldbook' && (
          <div className="h-full grid grid-cols-1 lg:grid-cols-12 gap-2.5 overflow-hidden">
            {/* LEFT / MAIN: AUTO LEVEL FIELD BOOK TABLE */}
            <div className="lg:col-span-8 ess-panel flex flex-col overflow-hidden">
              <div className="ess-panel-header px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <span className="text-xs font-bold">
                  1. Auto Level Field Book (HI Method &amp; Rise/Fall Method)
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleAddRow('IS')}
                    className="ess-btn-green px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> Add IS
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddRow('CP')}
                    className="ess-btn-blue px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> Add CP (FS+BS)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAddRow('CLOSING')}
                    className="ess-btn-purple px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" /> Closing Row
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadSample('fly')}
                    className="ess-btn-white px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1"
                    title="Load Fly Levelling Sample Data"
                  >
                    <Database className="w-3 h-3 text-blue-700" /> Sample
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="ess-btn-white px-2 py-1 rounded text-[11px] font-bold flex items-center gap-1"
                  >
                    <FolderOpen className="w-3 h-3 text-amber-600" /> Import
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-auto bg-white">
                <table className="w-full text-[11px] border-collapse">
                  <thead className="bg-[#dceaf9] text-blue-950 font-bold sticky top-0 z-10 border-b border-blue-200">
                    <tr>
                      <th className="px-2 py-1.5 text-center border-r border-blue-200 w-8">#</th>
                      <th className="px-2 py-1.5 text-left border-r border-blue-200 min-w-[76px]">Station</th>
                      <th className="px-1.5 py-1.5 text-right border-r border-blue-200 min-w-[66px]">BS</th>
                      <th className="px-1.5 py-1.5 text-right border-r border-blue-200 min-w-[66px]">IS</th>
                      <th className="px-1.5 py-1.5 text-right border-r border-blue-200 min-w-[66px]">FS</th>
                      <th className="px-1.5 py-1.5 text-right border-r border-blue-200 bg-emerald-50/70">Rise</th>
                      <th className="px-1.5 py-1.5 text-right border-r border-blue-200 bg-rose-50/70">Fall</th>
                      <th className="px-1.5 py-1.5 text-right border-r border-blue-200 bg-sky-50/80">HI</th>
                      <th className="px-1.5 py-1.5 text-right border-r border-blue-200 bg-blue-50/90">RL (HI)</th>
                      <th className="px-1.5 py-1.5 text-right border-r border-blue-200 bg-indigo-50/70">RL (R&amp;F)</th>
                      <th className="px-1.5 py-1.5 text-right border-r border-blue-200 min-w-[64px]">
                        {config.distanceMode === 'CUMULATIVE' ? 'Cum.Dist' : 'Dist (m)'}
                      </th>
                      <th className="px-2 py-1.5 text-left border-r border-blue-200 min-w-[115px]">Remarks</th>
                      <th className="px-1.5 py-1.5 text-center w-8">Del</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((raw, idx) => {
                      const comp = analysis.rows[idx];
                      const hasErr = comp && comp.errors.length > 0;
                      const isCp = comp?.role === 'CHANGE_POINT';
                      const isBm = comp?.role === 'START_BM' || comp?.role === 'CLOSING_BM';
                      return (
                        <React.Fragment key={raw.id}>
                          <tr
                            className={`border-b border-slate-200 ${
                              hasErr
                                ? 'bg-red-50/80'
                                : isBm
                                ? 'bg-amber-50/45'
                                : isCp
                                ? 'bg-sky-50/55'
                                : 'hover:bg-blue-50/40'
                            }`}
                          >
                            <td className="px-1.5 py-1 text-center font-mono text-slate-500 border-r border-slate-200">
                              {idx + 1}
                            </td>
                            <td className="p-1 border-r border-slate-200">
                              <input
                                type="text"
                                value={raw.station}
                                onChange={(e) => updateRowField(raw.id, 'station', e.target.value)}
                                className="w-full px-1.5 py-0.5 rounded border border-slate-300 font-bold text-blue-950 bg-white text-[11px]"
                              />
                            </td>
                            <td className="p-1 border-r border-slate-200">
                              <input
                                type="text"
                                value={raw.bs}
                                placeholder="—"
                                onChange={(e) => updateRowField(raw.id, 'bs', e.target.value)}
                                className="w-full px-1 py-0.5 rounded border border-slate-300 text-right font-mono bg-white text-[11px]"
                              />
                            </td>
                            <td className="p-1 border-r border-slate-200">
                              <input
                                type="text"
                                value={raw.is}
                                placeholder="—"
                                onChange={(e) => updateRowField(raw.id, 'is', e.target.value)}
                                className="w-full px-1 py-0.5 rounded border border-slate-300 text-right font-mono bg-white text-[11px]"
                              />
                            </td>
                            <td className="p-1 border-r border-slate-200">
                              <input
                                type="text"
                                value={raw.fs}
                                placeholder="—"
                                onChange={(e) => updateRowField(raw.id, 'fs', e.target.value)}
                                className="w-full px-1 py-0.5 rounded border border-slate-300 text-right font-mono bg-white text-[11px]"
                              />
                            </td>
                            <td className="px-1.5 py-1 text-right font-mono text-emerald-700 font-semibold border-r border-slate-200 bg-emerald-50/35">
                              {comp?.rise !== null && comp?.rise !== undefined && comp.rise > 0 ? (
                                <span className="inline-flex items-center gap-0.5">
                                  <ArrowUpRight className="w-3 h-3" />
                                  {comp.rise.toFixed(p)}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="px-1.5 py-1 text-right font-mono text-rose-700 font-semibold border-r border-slate-200 bg-rose-50/35">
                              {comp?.fall !== null && comp?.fall !== undefined && comp.fall > 0 ? (
                                <span className="inline-flex items-center gap-0.5">
                                  <ArrowDownRight className="w-3 h-3" />
                                  {comp.fall.toFixed(p)}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="px-1.5 py-1 text-right font-mono font-bold text-sky-900 border-r border-slate-200 bg-sky-50/45">
                              {comp?.hi !== null && comp?.hi !== undefined ? comp.hi.toFixed(p) : '—'}
                            </td>
                            <td className="px-1.5 py-1 text-right font-mono font-extrabold text-blue-950 border-r border-slate-200 bg-blue-50/45">
                              {idx === 0 ? (
                                <input
                                  type="text"
                                  value={raw.knownRl ?? config.startingBmRl.toFixed(p)}
                                  onChange={(e) => updateRowField(raw.id, 'knownRl', e.target.value)}
                                  title="Starting Benchmark RL"
                                  className="w-20 px-1 py-0.5 rounded border border-blue-400 text-right font-mono font-extrabold text-blue-950 bg-white text-[11px]"
                                />
                              ) : (
                                fmt(comp?.rlHi)
                              )}
                            </td>
                            <td className="px-1.5 py-1 text-right font-mono font-semibold text-indigo-900 border-r border-slate-200 bg-indigo-50/35">
                              {fmt(comp?.rlRiseFall)}
                            </td>
                            <td className="p-1 border-r border-slate-200">
                              <input
                                type="text"
                                value={raw.distance}
                                placeholder="0"
                                onChange={(e) => updateRowField(raw.id, 'distance', e.target.value)}
                                className="w-full px-1 py-0.5 rounded border border-slate-300 text-right font-mono bg-white text-[11px]"
                              />
                            </td>
                            <td className="p-1 border-r border-slate-200">
                              <input
                                type="text"
                                value={raw.remarks}
                                onChange={(e) => updateRowField(raw.id, 'remarks', e.target.value)}
                                className="w-full px-1.5 py-0.5 rounded border border-slate-300 bg-white text-[11px] text-slate-700"
                              />
                            </td>
                            <td className="p-1 text-center">
                              <button
                                type="button"
                                onClick={() => handleDeleteRow(raw.id)}
                                title="Delete row"
                                className="p-1 rounded text-red-600 hover:bg-red-100"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                          {hasErr && (
                            <tr className="bg-red-100/90 border-b border-red-200">
                              <td colSpan={13} className="px-3 py-1 text-[11px] font-semibold text-red-900">
                                ⚠ Row {idx + 1} ({raw.station}): {comp.errors.join(' | ')}
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-[#e8f1fc] border-t-2 border-blue-300 font-mono font-extrabold text-[11px] text-blue-950 sticky bottom-0">
                    <tr>
                      <td colSpan={2} className="px-2 py-1.5 text-right">
                        COLUMN SUMS :
                      </td>
                      <td className="px-1.5 py-1.5 text-right">ΣBS = {analysis.sumBs.toFixed(p)}</td>
                      <td className="px-1.5 py-1.5 text-right text-slate-500">—</td>
                      <td className="px-1.5 py-1.5 text-right">ΣFS = {analysis.sumFs.toFixed(p)}</td>
                      <td className="px-1.5 py-1.5 text-right text-emerald-700">ΣRise = {analysis.sumRise.toFixed(p)}</td>
                      <td className="px-1.5 py-1.5 text-right text-rose-700">ΣFall = {analysis.sumFall.toFixed(p)}</td>
                      <td colSpan={3} className="px-2 py-1.5 text-center">
                        ΣBS − ΣFS = {(analysis.sumBs - analysis.sumFs).toFixed(p)} m
                      </td>
                      <td className="px-1.5 py-1.5 text-right">
                        {analysis.totalDistanceM.toFixed(1)} m
                      </td>
                      <td colSpan={2} className="px-2 py-1.5 text-left font-sans text-[10px]">
                        {analysis.allArithmeticPassed ? '✓ Checks Match' : '⚠ Check Sequence'}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* RIGHT SIDEBAR: BENCHMARKS, TOLERANCE & LIVE PROFILE PREVIEW */}
            <div className="lg:col-span-4 flex flex-col gap-2.5 overflow-y-auto pr-0.5">
              {/* Benchmarks & Parameters */}
              <div className="ess-panel overflow-hidden shrink-0">
                <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">
                  2. Benchmark &amp; Levelling Standards
                </div>
                <div className="p-3 bg-white grid grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5">Starting BM RL (m)</label>
                    <input
                      type="number"
                      step="0.001"
                      value={config.startingBmRl}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        setConfig((c) => ({ ...c, startingBmRl: Number.isFinite(v) ? v : 0 }));
                        if (rows[0]) {
                          setRows((prev) => prev.map((r, i) => (i === 0 ? { ...r, knownRl: e.target.value } : r)));
                        }
                      }}
                      className="ess-input w-full font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5">Known Closing BM RL (m)</label>
                    <input
                      type="number"
                      step="0.001"
                      value={config.knownClosingBmRl}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        setConfig((c) => ({ ...c, knownClosingBmRl: Number.isFinite(v) ? v : 0 }));
                      }}
                      className="ess-input w-full font-mono font-bold"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5">Distance Column Mode</label>
                    <select
                      value={config.distanceMode}
                      onChange={(e) => setConfig((c) => ({ ...c, distanceMode: e.target.value as DistanceInputMode }))}
                      className="ess-input w-full"
                    >
                      <option value="INCREMENTAL">Incremental (Interval m)</option>
                      <option value="CUMULATIVE">Cumulative from Start BM</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5">Decimal Precision</label>
                    <select
                      value={config.precision}
                      onChange={(e) => setConfig((c) => ({ ...c, precision: parseInt(e.target.value, 10) }))}
                      className="ess-input w-full font-mono"
                    >
                      <option value={3}>3 decimals (0.001 m)</option>
                      <option value={4}>4 decimals (0.0001 m)</option>
                    </select>
                  </div>

                  <div className="col-span-2">
                    <label className="block font-bold text-slate-700 mb-0.5">Permissible Error Tolerance</label>
                    <select
                      value={config.toleranceStandard}
                      onChange={(e) =>
                        setConfig((c) => ({ ...c, toleranceStandard: e.target.value as ToleranceStandard }))
                      }
                      className="ess-input w-full"
                    >
                      <option value="12_SQRT_K">±12√K mm (Engineering / Precise Fly Levelling)</option>
                      <option value="20_SQRT_K">±20√K mm (Standard / Ordinary Levelling)</option>
                      <option value="CUSTOM_SQRT_K">Custom ±C√K mm</option>
                      <option value="CUSTOM_FIXED_MM">Custom Fixed ±mm</option>
                    </select>
                  </div>

                  {config.toleranceStandard === 'CUSTOM_SQRT_K' && (
                    <div className="col-span-2">
                      <label className="block font-bold text-slate-700 mb-0.5">Custom Coefficient C (mm / √K)</label>
                      <input
                        type="number"
                        step="1"
                        min="1"
                        value={config.customToleranceCoeff}
                        onChange={(e) =>
                          setConfig((c) => ({ ...c, customToleranceCoeff: parseFloat(e.target.value) || 12 }))
                        }
                        className="ess-input w-full font-mono"
                      />
                    </div>
                  )}

                  {config.toleranceStandard === 'CUSTOM_FIXED_MM' && (
                    <div className="col-span-2">
                      <label className="block font-bold text-slate-700 mb-0.5">Fixed Permissible Limit (±mm)</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={config.customToleranceFixedMm}
                        onChange={(e) =>
                          setConfig((c) => ({ ...c, customToleranceFixedMm: parseFloat(e.target.value) || 0 }))
                        }
                        className="ess-input w-full font-mono"
                      />
                    </div>
                  )}

                  <div className="col-span-2">
                    <label className="block font-bold text-slate-700 mb-0.5">Closure Adjustment Method</label>
                    <select
                      value={config.adjustmentMethod}
                      onChange={(e) =>
                        setConfig((c) => ({ ...c, adjustmentMethod: e.target.value as AdjustmentMethod }))
                      }
                      className="ess-input w-full"
                    >
                      <option value="EQUAL_PER_SETUP">1. Equal Correction per Instrument Setup</option>
                      <option value="PROPORTIONAL_DISTANCE">2. Proportional to Cumulative Distance (-E × Di / Dtotal)</option>
                      <option value="PROPORTIONAL_SETUPS">3. Proportional to Number of Setups</option>
                      <option value="USER_DEFINED">4. User-Defined Correction Distribution</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Compact Closure & Check Card */}
              <div className="ess-panel overflow-hidden shrink-0">
                <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">
                  3. Live Closure &amp; Arithmetic Result
                </div>
                <div className="p-2.5 bg-white grid grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2 rounded bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Calculated Closing RL</div>
                    <div className="font-mono font-extrabold text-sm text-blue-950">
                      {fmt(analysis.calculatedClosingRl)} m
                    </div>
                  </div>
                  <div className="p-2 rounded bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Signed Closing Error</div>
                    <div
                      className={`font-mono font-extrabold text-sm ${
                        analysis.closurePassed === false ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {analysis.signedClosingErrorMm !== null
                        ? `${analysis.signedClosingErrorMm >= 0 ? '+' : ''}${analysis.signedClosingErrorMm.toFixed(2)} mm`
                        : '—'}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Permissible ({analysis.toleranceLabel})</div>
                    <div className="font-mono font-bold text-slate-800">
                      {analysis.permissibleErrorMm !== null ? `±${analysis.permissibleErrorMm.toFixed(2)} mm` : 'Enter Dist'}
                    </div>
                  </div>
                  <div className="p-2 rounded bg-slate-50 border border-slate-200">
                    <div className="text-slate-500">Adjusted Closing RL</div>
                    <div className="font-mono font-extrabold text-sky-900">
                      {fmt(analysis.adjustedClosingRl)} m
                    </div>
                  </div>
                </div>
              </div>

              {/* Mini AutoCAD Profile Preview */}
              <div className="ess-panel overflow-hidden shrink-0">
                <div className="ess-panel-header px-3 py-1.5 text-xs font-bold flex items-center justify-between">
                  <span>4. Elevation Profile &amp; HI Preview</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('profile')}
                    className="text-[10px] underline text-sky-200 hover:text-white"
                  >
                    Expand Diagram →
                  </button>
                </div>
                <div className="p-2 bg-[#0c1e3a]">
                  <LevelProfileCanvas analysis={analysis} precision={p} heightClass="h-[185px]" />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ARITHMETIC VERIFICATION & FLY LEVELLING CLOSURE */}
        {activeTab === 'closure' && (
          <div className="h-full overflow-y-auto pr-1 space-y-3">
            {/* Arithmetic Checks */}
            <div className="ess-panel overflow-hidden">
              <div className="ess-panel-header px-4 py-2 text-xs font-bold flex items-center justify-between">
                <span>1. Conventional Levelling Arithmetic Verification (All 3 Checks Must Match)</span>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-extrabold ${
                    analysis.allArithmeticPassed ? 'bg-emerald-500 text-white' : 'bg-red-500 text-white'
                  }`}
                >
                  {analysis.allArithmeticPassed ? 'ALL CHECKS PASSED' : 'VERIFICATION FAILED / INCOMPLETE'}
                </span>
              </div>
              <div className="p-3 bg-white grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {analysis.arithmeticChecks.map((chk) => (
                  <div
                    key={chk.label}
                    className={`rounded-lg border p-3 space-y-1.5 ${
                      chk.passed ? 'bg-emerald-50/70 border-emerald-300' : 'bg-red-50/70 border-red-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-blue-950">{chk.formula}</span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                          chk.passed ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
                        }`}
                      >
                        {chk.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-700 space-y-0.5">
                      <div>LHS = {chk.lhsValue !== null ? chk.lhsValue.toFixed(p + 1) : '—'} m</div>
                      <div>RHS = {chk.rhsValue !== null ? chk.rhsValue.toFixed(p + 1) : '—'} m</div>
                      <div>Diff = {chk.difference !== null ? chk.difference.toFixed(6) : '—'} m</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Fly Levelling Closure & Accuracy */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="ess-panel overflow-hidden">
                <div className="ess-panel-header px-4 py-2 text-xs font-bold">
                  2. Fly Levelling Closure Report
                </div>
                <div className="p-3 bg-white">
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-slate-200 font-mono">
                      {[
                        ['Starting Benchmark RL', `${fmt(analysis.startingBmRl)} m`],
                        ['Known Closing Benchmark RL', `${fmt(analysis.knownClosingBmRl)} m`],
                        ['Calculated Closing RL', `${fmt(analysis.calculatedClosingRl)} m`],
                        [
                          'Signed Closing Error (Calc − Known)',
                          analysis.signedClosingErrorM !== null
                            ? `${analysis.signedClosingErrorM >= 0 ? '+' : ''}${analysis.signedClosingErrorM.toFixed(p + 1)} m (${analysis.signedClosingErrorMm! >= 0 ? '+' : ''}${analysis.signedClosingErrorMm!.toFixed(2)} mm)`
                            : '—',
                        ],
                        [
                          'Absolute Closing Error',
                          analysis.absoluteClosingErrorM !== null
                            ? `${analysis.absoluteClosingErrorM.toFixed(p + 1)} m (${analysis.absoluteClosingErrorMm!.toFixed(2)} mm)`
                            : '—',
                        ],
                        ['Total Levelling Distance', `${analysis.totalDistanceM.toFixed(2)} m (K = ${analysis.totalDistanceKm.toFixed(4)} km)`],
                        ['Number of Instrument Setups', `${analysis.setupCount} setups`],
                      ].map(([k, v]) => (
                        <tr key={k}>
                          <td className="py-2 font-sans font-semibold text-slate-600">{k}</td>
                          <td className="py-2 text-right font-bold text-blue-950">{v}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="ess-panel overflow-hidden">
                <div className="ess-panel-header px-4 py-2 text-xs font-bold">
                  3. Accuracy &amp; Permissible Error Evaluation
                </div>
                <div className="p-4 bg-white space-y-3 text-xs">
                  <div className="flex items-center justify-between p-3 rounded-lg bg-[#edf4fc] border border-blue-200">
                    <div>
                      <div className="text-[11px] font-semibold text-slate-600">Selected Tolerance Standard</div>
                      <div className="text-base font-extrabold text-blue-950">{analysis.toleranceLabel}</div>
                    </div>
                    <Ruler className="w-7 h-7 text-blue-700" />
                  </div>

                  <div className="grid grid-cols-2 gap-3 font-mono">
                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                      <div className="font-sans text-[11px] text-slate-500">Actual |Closing Error|</div>
                      <div className="text-lg font-extrabold text-blue-950">
                        {analysis.absoluteClosingErrorMm !== null ? `${analysis.absoluteClosingErrorMm.toFixed(2)} mm` : '—'}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                      <div className="font-sans text-[11px] text-slate-500">Permissible Error Limit</div>
                      <div className="text-lg font-extrabold text-blue-950">
                        {analysis.permissibleErrorMm !== null ? `±${analysis.permissibleErrorMm.toFixed(2)} mm` : 'N/A'}
                      </div>
                    </div>
                  </div>

                  <div
                    className={`p-3 rounded-lg border flex items-center gap-3 ${
                      analysis.closurePassed === true
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                        : analysis.closurePassed === false
                        ? 'bg-red-50 border-red-300 text-red-900'
                        : 'bg-amber-50 border-amber-300 text-amber-900'
                    }`}
                  >
                    {analysis.closurePassed === true ? (
                      <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-6 h-6 text-red-600 shrink-0" />
                    )}
                    <div>
                      <div className="font-extrabold">
                        {analysis.closurePassed === true
                          ? 'PASS — Fly Levelling Misclosure Within Permissible Limit'
                          : analysis.closurePassed === false
                          ? 'FAIL — Fly Levelling Misclosure Exceeds Permissible Limit'
                          : 'Tolerance Not Evaluated (Check Distance / Observation Sequence)'}
                      </div>
                      <div className="text-[11px] mt-0.5">
                        {analysis.permissibleErrorMm !== null && analysis.absoluteClosingErrorMm !== null
                          ? `Remaining margin: ${(analysis.permissibleErrorMm - analysis.absoluteClosingErrorMm).toFixed(2)} mm`
                          : 'Enter positive route distances to compute K (km) for √K tolerance.'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Transparent Rise/Fall Step Trace */}
            <div className="ess-panel overflow-hidden">
              <div className="ess-panel-header px-4 py-2 text-xs font-bold">
                4. Rise &amp; Fall Step-by-Step Verification Trace (Change-Point Duplicate Sight Exclusion)
              </div>
              <div className="bg-white overflow-x-auto">
                <table className="w-full text-[11px] border-collapse">
                  <thead className="bg-[#dceaf9] text-blue-950 font-bold border-b border-blue-200">
                    <tr>
                      <th className="px-2 py-1.5 text-center">Row</th>
                      <th className="px-2 py-1.5 text-left">Station</th>
                      <th className="px-2 py-1.5 text-left">Station Role</th>
                      <th className="px-2 py-1.5 text-right">Rise (m)</th>
                      <th className="px-2 py-1.5 text-right">Fall (m)</th>
                      <th className="px-2 py-1.5 text-right">RL (HI)</th>
                      <th className="px-2 py-1.5 text-right">RL (R&amp;F)</th>
                      <th className="px-2 py-1.5 text-left">Calculation Trace</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono">
                    {analysis.rows.map((r) => (
                      <tr key={r.id} className="hover:bg-blue-50/40">
                        <td className="px-2 py-1 text-center">{r.rowIndex + 1}</td>
                        <td className="px-2 py-1 font-sans font-bold text-blue-950">{r.station}</td>
                        <td className="px-2 py-1 font-sans">{r.role}</td>
                        <td className="px-2 py-1 text-right text-emerald-700">{r.rise ? r.rise.toFixed(p) : '—'}</td>
                        <td className="px-2 py-1 text-right text-rose-700">{r.fall ? r.fall.toFixed(p) : '—'}</td>
                        <td className="px-2 py-1 text-right font-bold">{fmt(r.rlHi)}</td>
                        <td className="px-2 py-1 text-right font-bold">{fmt(r.rlRiseFall)}</td>
                        <td className="px-2 py-1 font-sans text-slate-700">{r.riseFallComparison}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: ADJUSTMENT & FINAL ADJUSTED RL */}
        {activeTab === 'adjustment' && (
          <div className="h-full flex flex-col gap-2.5 overflow-hidden">
            {/* Method Selector & User Distribution Controls */}
            <div className="ess-panel p-3 bg-white flex flex-wrap items-center justify-between gap-3 shrink-0 text-xs">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-0.5">Select Adjustment Method</label>
                  <select
                    value={config.adjustmentMethod}
                    onChange={(e) =>
                      setConfig((c) => ({ ...c, adjustmentMethod: e.target.value as AdjustmentMethod }))
                    }
                    className="ess-input font-semibold"
                  >
                    <option value="EQUAL_PER_SETUP">1. Equal Correction per Instrument Setup</option>
                    <option value="PROPORTIONAL_DISTANCE">2. Correction Proportional to Cumulative Distance (-E × Di / Dtotal)</option>
                    <option value="PROPORTIONAL_SETUPS">3. Correction Proportional to Number of Setups</option>
                    <option value="USER_DEFINED">4. User-Defined Correction Distribution</option>
                  </select>
                </div>

                {config.adjustmentMethod === 'USER_DEFINED' && (
                  <>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Distribution Mode</label>
                      <select
                        value={config.userDistributionMode}
                        onChange={(e) =>
                          setConfig((c) => ({
                            ...c,
                            userDistributionMode: e.target.value as 'WEIGHTS' | 'DIRECT_CORRECTIONS',
                          }))
                        }
                        className="ess-input"
                      >
                        <option value="WEIGHTS">Normalized Weights (Auto-closes on Known BM)</option>
                        <option value="DIRECT_CORRECTIONS">Direct Cumulative Corrections (m)</option>
                      </select>
                    </div>
                    {config.userDistributionMode === 'DIRECT_CORRECTIONS' && (
                      <div className="pt-4">
                        <button
                          type="button"
                          onClick={handleSnapClosingCorrection}
                          className="ess-btn-blue px-3 py-1.5 rounded text-xs font-bold"
                        >
                          Snap Closing Correction to Known RL
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 font-mono">
                <div className="px-3 py-1.5 rounded bg-blue-50 border border-blue-200">
                  <span className="text-slate-600 font-sans font-semibold">Required Total Correction (-E): </span>
                  <span className="font-extrabold text-blue-950">
                    {analysis.signedClosingErrorM !== null
                      ? `${(-analysis.signedClosingErrorM) >= 0 ? '+' : ''}${(-analysis.signedClosingErrorM).toFixed(p + 1)} m`
                      : '—'}
                  </span>
                </div>
                <div className="px-3 py-1.5 rounded bg-emerald-50 border border-emerald-300">
                  <span className="text-slate-600 font-sans font-semibold">Adjusted Closing RL: </span>
                  <span className="font-extrabold text-emerald-900">
                    {fmt(analysis.adjustedClosingRl)} m (Residual:{' '}
                    {analysis.adjustmentResidualM !== null ? analysis.adjustmentResidualM.toFixed(6) : '—'} m)
                  </span>
                </div>
              </div>
            </div>

            {analysis.adjustmentError && (
              <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-300 text-xs font-semibold text-red-800 shrink-0">
                ⚠ Adjustment Error: {analysis.adjustmentError}
              </div>
            )}

            {/* Adjustment Table */}
            <div className="flex-1 min-h-0 ess-panel overflow-hidden flex flex-col">
              <div className="ess-panel-header px-3 py-2 text-xs font-bold flex items-center justify-between shrink-0">
                <span>Applied Corrections &amp; Final Adjusted Reduced Levels (Adjusted RL = Calculated RL + Correction)</span>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="ess-btn-green px-3 py-1 rounded text-[11px] font-bold flex items-center gap-1"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Export Adjusted Workbook
                </button>
              </div>
              <div className="flex-1 min-h-0 overflow-auto bg-white">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-[#dceaf9] text-blue-950 font-bold sticky top-0 border-b border-blue-200">
                    <tr>
                      <th className="px-2.5 py-2 text-center">#</th>
                      <th className="px-2.5 py-2 text-left">Station</th>
                      <th className="px-2.5 py-2 text-left">Type</th>
                      <th className="px-2.5 py-2 text-center">Setup #</th>
                      <th className="px-2.5 py-2 text-right">Cum. Dist Di (m)</th>
                      <th className="px-2.5 py-2 text-left">
                        {config.adjustmentMethod === 'USER_DEFINED'
                          ? config.userDistributionMode === 'WEIGHTS'
                            ? 'User Weight'
                            : 'Direct Corr (m)'
                          : 'Distribution Factor'}
                      </th>
                      <th className="px-2.5 py-2 text-right">Calculated RL (m)</th>
                      <th className="px-2.5 py-2 text-right">Step Incr (m)</th>
                      <th className="px-2.5 py-2 text-right">Cum. Correction (m)</th>
                      <th className="px-2.5 py-2 text-right">Final Adjusted RL (m)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-mono">
                    {analysis.rows.map((r, idx) => (
                      <tr key={r.id} className={r.role === 'CLOSING_BM' ? 'bg-emerald-50/70 font-bold' : 'hover:bg-blue-50/40'}>
                        <td className="px-2.5 py-1.5 text-center">{idx + 1}</td>
                        <td className="px-2.5 py-1.5 font-sans font-bold text-blue-950">{r.station}</td>
                        <td className="px-2.5 py-1.5 font-sans text-[11px] text-slate-600">{r.role}</td>
                        <td className="px-2.5 py-1.5 text-center">{r.setupNumber}</td>
                        <td className="px-2.5 py-1.5 text-right">{r.cumulativeDistance.toFixed(2)}</td>
                        <td className="px-2.5 py-1.5 text-left font-sans text-[11px]">
                          {config.adjustmentMethod === 'USER_DEFINED' && r.role !== 'START_BM' ? (
                            <input
                              type="text"
                              value={rows[idx]?.userWeightOrCorrection ?? ''}
                              onChange={(e) => updateRowField(r.id, 'userWeightOrCorrection', e.target.value)}
                              className="w-24 px-1.5 py-0.5 rounded border border-blue-300 font-mono text-xs bg-white"
                            />
                          ) : (
                            r.weightOrRatioLabel
                          )}
                        </td>
                        <td className="px-2.5 py-1.5 text-right">{fmt(r.rlHi)}</td>
                        <td className="px-2.5 py-1.5 text-right text-slate-700">
                          {r.setupIncrement !== null ? `${r.setupIncrement >= 0 ? '+' : ''}${r.setupIncrement.toFixed(p + 1)}` : '—'}
                        </td>
                        <td className="px-2.5 py-1.5 text-right text-blue-800 font-bold">
                          {r.cumulativeCorrection !== null
                            ? `${r.cumulativeCorrection >= 0 ? '+' : ''}${r.cumulativeCorrection.toFixed(p + 1)}`
                            : '—'}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-extrabold text-emerald-900">
                          {fmt(r.adjustedRl)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: FULL PROFILE & HI DIAGRAM */}
        {activeTab === 'profile' && (
          <div className="h-full ess-panel overflow-hidden flex flex-col">
            <div className="ess-panel-header px-4 py-2 text-xs font-bold flex items-center justify-between shrink-0">
              <span>Auto Level Profile &amp; Height of Instrument (HI) Collimation Sight Lines</span>
              <span className="font-mono text-sky-200">
                Start BM: {fmt(analysis.startingBmRl)} m → Calc Close: {fmt(analysis.calculatedClosingRl)} m → Adj Close: {fmt(analysis.adjustedClosingRl)} m
              </span>
            </div>
            <div className="flex-1 min-h-0 p-3 bg-[#0c1e3a]">
              <LevelProfileCanvas analysis={analysis} precision={p} heightClass="h-full" />
            </div>
          </div>
        )}
      </div>

      {/* BOTTOM ACTION BAR matching Suite Theme */}
      <div className="ess-panel px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-[#e6f0fc]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="ess-btn-green px-4 py-2 rounded-md text-xs font-bold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-4 h-4" /> Export 7-Sheet Excel Field Book
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="ess-btn-blue px-3.5 py-2 rounded-md text-xs font-bold flex items-center gap-1.5"
          >
            <FolderOpen className="w-4 h-4 text-amber-300" /> Import Excel / CSV
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="ess-btn-blue px-3.5 py-2 rounded-md text-xs font-bold flex items-center gap-1.5"
          >
            <Calculator className="w-4 h-4" /> Export CSV
          </button>
          <button
            type="button"
            onClick={handleSyncBmsFromCivil3D}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-bold"
            title="Load Starting & Closing Benchmark RLs from Central Civil 3D COGO Points"
          >
            Sync Civil 3D BMs
          </button>
          <button
            type="button"
            onClick={handlePlotAdjustedRlsToCad}
            className="ess-btn-purple px-3 py-2 rounded-md text-xs font-bold"
            title="Safely plot final adjusted station RLs to AutoCAD layer AUTOLEVEL_RL"
          >
            Plot RLs to CAD
          </button>
          <button
            type="button"
            onClick={() => handleLoadSample('exact')}
            className="ess-btn-white px-3 py-2 rounded-md text-xs font-bold"
          >
            Zero-Error Sample
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              requestConfirm({
                title: 'Clear Auto Level Field Book?',
                message: 'Reset all observations to a blank 2-row Starting BM / Closing Station template?',
                confirmLabel: 'Clear Field Book',
                variant: 'danger',
                onConfirm: () => {
                  setRows([
                    { id: 'c1', station: 'BM1', bs: '1.250', is: '', fs: '', distance: '0', remarks: 'Starting BM', knownRl: '100.000' },
                    { id: 'c2', station: 'BM2', bs: '', is: '', fs: '1.250', distance: '100', remarks: 'Closing BM' },
                  ]);
                  notify('info', 'Field Book Reset', 'Reset to clean Starting BM / Closing BM template.');
                },
              })
            }
            className="ess-btn-red px-3.5 py-2 rounded-md text-xs font-bold flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear
          </button>
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="ess-btn-red px-3.5 py-2 rounded-md text-xs font-bold flex items-center gap-1.5"
          >
            <X className="w-3.5 h-3.5" /> Close
          </button>
        </div>
      </div>
    </div>
  );
};
