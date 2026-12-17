import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calculator,
  ChevronDown,
  ChevronRight,
  FileDown,
  FileSpreadsheet,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { SAMPLE_DISTANCE_PAIRS } from '../../data/toolsCatalog';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import { ExcelExportService } from '../../services/autodesk/CentralImportExportService';
import { calculateHorizontalDistance } from '../../services/coordinateMath';
import { SurveySheetBridge } from '../../services/excel';
import { exportTableToPdf } from '../../services/pdfExportService';
import { ActiveProjectBar } from '../ActiveProjectBar';
import { CadCanvas, CadPreviewLine, CadPreviewPoint } from '../CadCanvas';
import { SpreadsheetDataConnector } from '../SpreadsheetDataConnector';
import { ToolHeaderBanner } from '../ToolHeaderBanner';

interface DistancePairRow {
  id: string;
  fromId: string;
  e1: string;
  n1: string;
  toId: string;
  e2: string;
  n2: string;
}

/**
 * TOOL 03 – Coordinate Distance Calculator
 * STRICT SPECIFICATION: Horizontal distance ONLY:
 * ΔE = E2 - E1, ΔN = N2 - N1, Distance = SQRT(ΔE² + ΔN²).
 * No bearing, azimuth, or area calculation modes.
 */
export const Tool03DistanceCalculator: React.FC = () => {
  const { drawing, autodeskStatus, settings, navigate, addReport, notify, requestConfirm } = useSuite();

  const cadPickPoints = useMemo(
    () => AutodeskIntegrationManager.autocad.selection.selectPointLocations(drawing),
    [drawing]
  );

  const [decimals, setDecimals] = useState<number>(settings.defaultPrecision);
  const [showCalcDetails, setShowCalcDetails] = useState<boolean>(false);

  // Quick single-pair input fields (Point 1 & Point 2)
  const [p1Label, setP1Label] = useState('P1');
  const [e1, setE1] = useState('547321.548');
  const [n1, setN1] = useState('2567898.426');
  const [p2Label, setP2Label] = useState('P2');
  const [e2, setE2] = useState('547563.219');
  const [n2, setN2] = useState('2568025.774');

  const [pairs, setPairs] = useState<DistancePairRow[]>(() =>
    SAMPLE_DISTANCE_PAIRS.map((p) => ({
      id: p.id,
      fromId: p.fromId,
      e1: p.e1.toFixed(3),
      n1: p.n1.toFixed(3),
      toId: p.toId,
      e2: p.e2.toFixed(3),
      n2: p.n2.toFixed(3),
    }))
  );
  const [selectedPairId, setSelectedPairId] = useState<string | null>('dp1');

  const singleResult = useMemo(() => {
    const a1 = parseFloat(e1);
    const b1 = parseFloat(n1);
    const a2 = parseFloat(e2);
    const b2 = parseFloat(n2);
    if (!Number.isFinite(a1) || !Number.isFinite(b1) || !Number.isFinite(a2) || !Number.isFinite(b2)) {
      return null;
    }
    return calculateHorizontalDistance(a1, b1, a2, b2);
  }, [e1, n1, e2, n2]);

  const computedPairs = useMemo(() => {
    return pairs.map((row) => {
      const a1 = parseFloat(row.e1);
      const b1 = parseFloat(row.n1);
      const a2 = parseFloat(row.e2);
      const b2 = parseFloat(row.n2);
      const valid = Number.isFinite(a1) && Number.isFinite(b1) && Number.isFinite(a2) && Number.isFinite(b2);
      const calc = valid ? calculateHorizontalDistance(a1, b1, a2, b2) : null;
      return { row, valid, a1, b1, a2, b2, calc };
    });
  }, [pairs]);

  const validPairs = computedPairs.filter((c) => c.valid && c.calc);
  const invalidCount = computedPairs.length - validPairs.length;
  const totalDistance = validPairs.reduce((acc, c) => acc + (c.calc?.horizontalDistance ?? 0), 0);

  const handleSwapPoints = () => {
    const tmpLabel = p1Label;
    const tmpE = e1;
    const tmpN = n1;
    setP1Label(p2Label);
    setE1(e2);
    setN1(n2);
    setP2Label(tmpLabel);
    setE2(tmpE);
    setN2(tmpN);
  };

  const handleAddCurrentPairToTable = () => {
    if (!singleResult) {
      notify('error', 'Invalid Coordinates', 'Point 1 and Point 2 Easting/Northing must all be valid numbers.');
      return;
    }
    const newRow: DistancePairRow = {
      id: `dp-${Date.now()}`,
      fromId: p1Label.trim() || 'P1',
      e1,
      n1,
      toId: p2Label.trim() || 'P2',
      e2,
      n2,
    };
    setPairs((prev) => [...prev, newRow]);
    setSelectedPairId(newRow.id);
    notify(
      'success',
      'Point Pair Calculated',
      `${newRow.fromId} → ${newRow.toId}: Horizontal Distance = ${singleResult.horizontalDistance.toFixed(decimals)} m.`
    );
  };

  const handleLoadFromSheet = () => {
    const sheetPairs = SurveySheetBridge.extractDistancePairs();
    if (sheetPairs.length === 0) {
      notify(
        'warning',
        'No Distance Pairs in Sheet',
        'Enter or paste at least 2 coordinate rows (or From/E1/N1/To/E2/N2 pairs) in the Excel Data Sheet first.'
      );
      return;
    }
    const stamp = Date.now();
    const loaded: DistancePairRow[] = sheetPairs.map((p, idx) => ({
      id: `ss-dp-${stamp}-${idx}`,
      fromId: p.fromId,
      e1: p.e1,
      n1: p.n1,
      toId: p.toId,
      e2: p.e2,
      n2: p.n2,
    }));
    setPairs(loaded);
    setSelectedPairId(loaded[0].id);
    notify('success', 'Loaded from Data Sheet', `Loaded ${loaded.length} horizontal distance pair(s) directly from the spreadsheet.`);
  };

  const handlePastePairsMatrix = (matrix: string[][], hadHeaders: boolean) => {
    const headers = hadHeaders ? matrix[0] : [];
    const dataRows = hadHeaders ? matrix.slice(1) : matrix;
    if (dataRows.length === 0) {
      notify('error', 'No Rows Found', 'Clipboard contained headers only.');
      return;
    }

    const findHdr = (re: RegExp, fallback: number) => {
      const idx = headers.findIndex((h) => re.test(h));
      return idx >= 0 ? idx : fallback;
    };

    const stamp = Date.now();
    const hasExplicitPairs =
      headers.some((h) => /e2|x2|easting.*2/i.test(h)) ||
      (!hadHeaders && (dataRows[0]?.length ?? 0) >= 6);

    if (hasExplicitPairs) {
      const f1c = hadHeaders ? findHdr(/from|p1|point.*1/i, 0) : 0;
      const e1c = hadHeaders ? findHdr(/e1|x1|easting.*1/i, 1) : 1;
      const n1c = hadHeaders ? findHdr(/n1|y1|northing.*1/i, 2) : 2;
      const f2c = hadHeaders ? findHdr(/to|p2|point.*2/i, 3) : 3;
      const e2c = hadHeaders ? findHdr(/e2|x2|easting.*2/i, 4) : 4;
      const n2c = hadHeaders ? findHdr(/n2|y2|northing.*2/i, 5) : 5;
      const loaded: DistancePairRow[] = dataRows.map((r, i) => ({
        id: `pst-dp-${stamp}-${i}`,
        fromId: String(r[f1c] ?? `P${i * 2 + 1}`).trim(),
        e1: String(r[e1c] ?? '').trim(),
        n1: String(r[n1c] ?? '').trim(),
        toId: String(r[f2c] ?? `P${i * 2 + 2}`).trim(),
        e2: String(r[e2c] ?? '').trim(),
        n2: String(r[n2c] ?? '').trim(),
      }));
      setPairs(loaded);
      setSelectedPairId(loaded[0]?.id ?? null);
      notify('success', 'Pairs Pasted', `Built ${loaded.length} point pairs from clipboard.`);
      return;
    }

    if (dataRows.length < 2) {
      notify('error', 'Insufficient Rows', 'Paste at least 2 sequential point rows (Point, Easting, Northing) to form a distance pair.');
      return;
    }

    const colLen = dataRows[0]?.length ?? 0;
    const pc = hadHeaders ? findHdr(/point|id|name/i, 0) : colLen >= 3 ? 0 : -1;
    const ec = hadHeaders ? findHdr(/easting|^x$|^e$/i, 1) : colLen >= 3 ? 1 : 0;
    const nc = hadHeaders ? findHdr(/northing|^y$|^n$/i, 2) : colLen >= 3 ? 2 : 1;

    const loaded: DistancePairRow[] = [];
    for (let i = 0; i < dataRows.length - 1; i++) {
      loaded.push({
        id: `pst-seq-${stamp}-${i}`,
        fromId: pc >= 0 ? String(dataRows[i][pc] ?? `P${i + 1}`).trim() : `P${i + 1}`,
        e1: String(dataRows[i][ec] ?? '').trim(),
        n1: String(dataRows[i][nc] ?? '').trim(),
        toId: pc >= 0 ? String(dataRows[i + 1][pc] ?? `P${i + 2}`).trim() : `P${i + 2}`,
        e2: String(dataRows[i + 1][ec] ?? '').trim(),
        n2: String(dataRows[i + 1][nc] ?? '').trim(),
      });
    }
    setPairs(loaded);
    setSelectedPairId(loaded[0]?.id ?? null);
    notify('success', 'Sequential Points Pasted', `Built ${loaded.length} consecutive point pairs from clipboard.`);
  };

  const handleExportExcel = () => {
    if (computedPairs.length === 0) {
      notify('error', 'No Data', 'Add at least one point pair before exporting.');
      return;
    }
    ExcelExportService.exportWorkbook('Horizontal_Distance_Calculations.xlsx', [
      {
        name: 'Horizontal_Distances',
        headers: [
          'Pair #',
          'Point 1',
          'Easting 1 (m)',
          'Northing 1 (m)',
          'Point 2',
          'Easting 2 (m)',
          'Northing 2 (m)',
          'ΔE (m)',
          'ΔN (m)',
          'Horizontal Distance (m)',
          'Status',
        ],
        rows: computedPairs.map((c, idx) => [
          idx + 1,
          c.row.fromId,
          c.row.e1,
          c.row.n1,
          c.row.toId,
          c.row.e2,
          c.row.n2,
          c.calc ? c.calc.deltaE.toFixed(decimals) : 'INVALID',
          c.calc ? c.calc.deltaN.toFixed(decimals) : 'INVALID',
          c.calc ? c.calc.horizontalDistance.toFixed(decimals) : 'INVALID',
          c.valid ? 'Valid' : 'Invalid Coordinate',
        ]),
      },
    ]);

    addReport({
      toolId: 'tool-03',
      toolName: 'Tool 03 — Coordinate Distance Calculator',
      title: `Exported ${validPairs.length} Horizontal Distance Calculations`,
      summary: `Total Horizontal Distance: ${totalDistance.toFixed(decimals)} m (${invalidCount} invalid row(s)).`,
      recordCount: validPairs.length,
      status: invalidCount > 0 ? 'Warning' : 'Success',
      details: ['Formula: Distance = SQRT(ΔE² + ΔN²) — Horizontal 2D plan distance only.'],
      outputFile: 'Horizontal_Distance_Calculations.xlsx',
    });

    notify('success', 'Excel Exported', 'Downloaded "Horizontal_Distance_Calculations.xlsx".');
  };

  const handleExportPdf = () => {
    if (computedPairs.length === 0) {
      notify('error', 'No Data', 'Add at least one point pair before exporting PDF.');
      return;
    }
    const name = exportTableToPdf({
      fileName: 'Horizontal_Distance_Calculations.pdf',
      title: 'Horizontal Distance Calculation Report',
      subtitle: `${validPairs.length} valid pairs | Cumulative Distance: ${totalDistance.toFixed(decimals)} m`,
      headers: ['Pair', 'From', 'E1 (m)', 'N1 (m)', 'To', 'E2 (m)', 'N2 (m)', 'dE (m)', 'dN (m)', 'Distance (m)'],
      rows: computedPairs.map((c, idx) => [
        idx + 1,
        c.row.fromId,
        c.row.e1,
        c.row.n1,
        c.row.toId,
        c.row.e2,
        c.row.n2,
        c.calc ? c.calc.deltaE.toFixed(decimals) : 'ERR',
        c.calc ? c.calc.deltaN.toFixed(decimals) : 'ERR',
        c.calc ? c.calc.horizontalDistance.toFixed(decimals) : 'INVALID',
      ]),
    });
    notify('success', 'PDF Exported', `Downloaded "${name}".`);
  };

  // Preview geometry for CadCanvas (highlights active pair with ΔE and ΔN dashed right-triangle)
  const previewGeometry = useMemo(() => {
    const lines: CadPreviewLine[] = [];
    const points: CadPreviewPoint[] = [];

    validPairs.forEach((c) => {
      const isSelected = c.row.id === selectedPairId;
      lines.push({
        x1: c.a1,
        y1: c.b1,
        x2: c.a2,
        y2: c.b2,
        color: isSelected ? 'Yellow' : 'Cyan',
        strokeWidth: isSelected ? 2.6 : 1.7,
        label: `${c.calc!.horizontalDistance.toFixed(decimals)} m`,
      });
      if (isSelected) {
        // ΔE horizontal leg
        lines.push({
          x1: c.a1,
          y1: c.b1,
          x2: c.a2,
          y2: c.b1,
          color: 'Green',
          dashed: true,
          strokeWidth: 1.3,
          label: `ΔE: ${c.calc!.deltaE.toFixed(decimals)}`,
        });
        // ΔN vertical leg
        lines.push({
          x1: c.a2,
          y1: c.b1,
          x2: c.a2,
          y2: c.b2,
          color: 'Orange',
          dashed: true,
          strokeWidth: 1.3,
          label: `ΔN: ${c.calc!.deltaN.toFixed(decimals)}`,
        });
      }
      points.push({ x: c.a1, y: c.b1, label: c.row.fromId, color: 'Yellow', marker: 'dot' });
      points.push({ x: c.a2, y: c.b2, label: c.row.toId, color: 'Red', marker: 'dot' });
    });

    return { lines, points };
  }, [validPairs, selectedPairId, decimals]);

  const activePair = computedPairs.find((c) => c.row.id === selectedPairId) || computedPairs[0];

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      <ToolHeaderBanner toolId="tool-03" variant="highway" />
      <ActiveProjectBar
        toolNumber="03"
        suggestedInputSubfolder="01_Input/Excel"
        suggestedOutputSubfolder="03_Output/Excel"
      />

      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5">
          {/* LEFT COLUMN: Point 1 & Point 2 Calculator + Import */}
          <div className="xl:col-span-4 flex flex-col gap-2.5">
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">
                1. Single Point-Pair Horizontal Distance
              </div>
              <div className="p-3 space-y-2.5 text-xs">
                <div className="flex items-center justify-between text-[11px] text-slate-600">
                  <span>Horizontal Distance ({autodeskStatus.drawingUnits})</span>
                </div>

                {cadPickPoints.length > 0 && (
                  <div className="p-2 rounded bg-sky-50 border border-sky-200 space-y-1">
                    <div className="text-[11px] font-bold text-blue-900">
                      Pick from Active CAD Drawing ({drawing.fileName}):
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value=""
                        onChange={(ev) => {
                          const pt = cadPickPoints.find((x) => x.id === ev.target.value);
                          if (!pt) return;
                          setP1Label(pt.label);
                          setE1(pt.x.toFixed(decimals));
                          setN1(pt.y.toFixed(decimals));
                          AutodeskIntegrationManager.logging.record('INFO', 'AUTOCAD', 'Tool 03', `Picked Point 1 (${pt.label}) from CAD layer "${pt.layer}".`);
                          notify('info', 'Picked P1 from CAD', `${pt.label} (${pt.x.toFixed(decimals)}, ${pt.y.toFixed(decimals)})`);
                        }}
                        className="ess-input text-[11px] py-1"
                      >
                        <option value="">Set Point 1 from CAD...</option>
                        {cadPickPoints.map((pt) => (
                          <option key={pt.id} value={pt.id}>
                            {pt.label} [{pt.layer}]
                          </option>
                        ))}
                      </select>
                      <select
                        value=""
                        onChange={(ev) => {
                          const pt = cadPickPoints.find((x) => x.id === ev.target.value);
                          if (!pt) return;
                          setP2Label(pt.label);
                          setE2(pt.x.toFixed(decimals));
                          setN2(pt.y.toFixed(decimals));
                          AutodeskIntegrationManager.logging.record('INFO', 'AUTOCAD', 'Tool 03', `Picked Point 2 (${pt.label}) from CAD layer "${pt.layer}".`);
                          notify('info', 'Picked P2 from CAD', `${pt.label} (${pt.x.toFixed(decimals)}, ${pt.y.toFixed(decimals)})`);
                        }}
                        className="ess-input text-[11px] py-1"
                      >
                        <option value="">Set Point 2 from CAD...</option>
                        {cadPickPoints.map((pt) => (
                          <option key={pt.id} value={pt.id}>
                            {pt.label} [{pt.layer}]
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {/* Point 1 */}
                <div className="p-2.5 rounded-md bg-white border border-blue-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-blue-900">Point 1 (Start)</span>
                    <input
                      type="text"
                      value={p1Label}
                      onChange={(e) => setP1Label(e.target.value)}
                      className="ess-input w-20 py-0.5 text-xs font-mono text-center"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">Easting E1 (m)</label>
                      <input
                        type="text"
                        value={e1}
                        onChange={(e) => setE1(e.target.value)}
                        className="ess-input w-full font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">Northing N1 (m)</label>
                      <input
                        type="text"
                        value={n1}
                        onChange={(e) => setN1(e.target.value)}
                        className="ess-input w-full font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* Swap Button */}
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={handleSwapPoints}
                    className="ess-btn-blue px-3 py-1 rounded text-xs font-semibold flex items-center gap-1.5"
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5" />
                    Swap Points (P1 ⇄ P2)
                  </button>
                </div>

                {/* Point 2 */}
                <div className="p-2.5 rounded-md bg-white border border-blue-200 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-blue-900">Point 2 (End)</span>
                    <input
                      type="text"
                      value={p2Label}
                      onChange={(e) => setP2Label(e.target.value)}
                      className="ess-input w-20 py-0.5 text-xs font-mono text-center"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">Easting E2 (m)</label>
                      <input
                        type="text"
                        value={e2}
                        onChange={(e) => setE2(e.target.value)}
                        className="ess-input w-full font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600">Northing N2 (m)</label>
                      <input
                        type="text"
                        value={n2}
                        onChange={(e) => setN2(e.target.value)}
                        className="ess-input w-full font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* Instant Result Box */}
                <div className="rounded-md bg-emerald-50 border border-emerald-300 p-2.5 space-y-1">
                  {singleResult ? (
                    <>
                      <div className="flex justify-between">
                        <span className="text-slate-700 font-semibold">ΔE (E2 − E1) :</span>
                        <span className="font-mono font-bold text-slate-900">
                          {singleResult.deltaE.toFixed(decimals)} m
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-700 font-semibold">ΔN (N2 − N1) :</span>
                        <span className="font-mono font-bold text-slate-900">
                          {singleResult.deltaN.toFixed(decimals)} m
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-emerald-300 pt-1 text-sm">
                        <span className="text-emerald-900 font-extrabold">Horizontal Distance :</span>
                        <span className="font-mono font-extrabold text-emerald-800">
                          {singleResult.horizontalDistance.toFixed(decimals)} m
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="text-red-700 font-semibold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Invalid or missing coordinate value.
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleAddCurrentPairToTable}
                    className="ess-btn-green px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Pair to Table
                  </button>
                </div>

                <div className="border-t border-slate-200 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowCalcDetails((v) => !v)}
                    className="flex items-center gap-1 text-[11px] font-semibold text-blue-800 hover:underline"
                  >
                    {showCalcDetails ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    Calculation Details &amp; Options
                  </button>
                  {showCalcDetails && (
                    <div className="mt-2 p-2.5 rounded bg-slate-50 border border-slate-200 space-y-2 text-[11px] text-slate-700">
                      <div className="font-mono text-blue-950">Formula: Distance = √(ΔE² + ΔN²)</div>
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">Decimals:</span>
                        <select
                          value={decimals}
                          onChange={(e) => setDecimals(parseInt(e.target.value, 10))}
                          className="ess-input py-0.5 text-xs font-mono"
                        >
                          {[1, 2, 3, 4, 5, 6].map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </div>
                      <p className="text-slate-600">
                        Pull sequential points or From/To pairs from the Data Sheet, or paste directly from Excel.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Direct Spreadsheet / Clipboard Data Source */}
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">2. Load or Paste Coordinate Pairs</div>
              <div className="p-2.5">
                <SpreadsheetDataConnector
                  compact
                  onLoadFromSheet={handleLoadFromSheet}
                  onPasteMatrix={handlePastePairsMatrix}
                />
              </div>
            </div>
          </div>

          {/* CENTER & RIGHT: Multi-Pair Table + Preview Plan */}
          <div className="xl:col-span-8 flex flex-col gap-2.5">
            <div className="ess-panel flex flex-col overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between">
                <span className="text-xs font-bold">
                  Multiple Point-Pair Horizontal Distance Table ({pairs.length} Pairs)
                </span>
                {invalidCount > 0 && (
                  <span className="text-[11px] text-amber-200 font-semibold">
                    {invalidCount} invalid row(s)
                  </span>
                )}
              </div>
              <div className="overflow-auto h-[230px]">
                <table className="ess-grid">
                  <thead>
                    <tr>
                      <th className="w-8 text-center">#</th>
                      <th>From</th>
                      <th>E1 (m)</th>
                      <th>N1 (m)</th>
                      <th>To</th>
                      <th>E2 (m)</th>
                      <th>N2 (m)</th>
                      <th className="text-right">ΔE (m)</th>
                      <th className="text-right">ΔN (m)</th>
                      <th className="text-right">Distance (m)</th>
                      <th className="w-8 text-center">Del</th>
                    </tr>
                  </thead>
                  <tbody>
                    {computedPairs.map(({ row, valid, calc }, idx) => (
                      <tr
                        key={row.id}
                        onClick={() => {
                          setSelectedPairId(row.id);
                          setP1Label(row.fromId);
                          setE1(row.e1);
                          setN1(row.n1);
                          setP2Label(row.toId);
                          setE2(row.e2);
                          setN2(row.n2);
                        }}
                        className={selectedPairId === row.id ? 'ess-row-selected' : ''}
                      >
                        <td className="text-center font-mono text-[11px]">{idx + 1}</td>
                        <td>
                          <input
                            type="text"
                            value={row.fromId}
                            onChange={(e) =>
                              setPairs((prev) => prev.map((p) => (p.id === row.id ? { ...p, fromId: e.target.value } : p)))
                            }
                            className="w-12 bg-transparent outline-none font-mono text-xs"
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            value={row.e1}
                            onChange={(e) =>
                              setPairs((prev) => prev.map((p) => (p.id === row.id ? { ...p, e1: e.target.value } : p)))
                            }
                            className="w-24 bg-transparent outline-none font-mono text-xs"
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            value={row.n1}
                            onChange={(e) =>
                              setPairs((prev) => prev.map((p) => (p.id === row.id ? { ...p, n1: e.target.value } : p)))
                            }
                            className="w-24 bg-transparent outline-none font-mono text-xs"
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            value={row.toId}
                            onChange={(e) =>
                              setPairs((prev) => prev.map((p) => (p.id === row.id ? { ...p, toId: e.target.value } : p)))
                            }
                            className="w-12 bg-transparent outline-none font-mono text-xs"
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            value={row.e2}
                            onChange={(e) =>
                              setPairs((prev) => prev.map((p) => (p.id === row.id ? { ...p, e2: e.target.value } : p)))
                            }
                            className="w-24 bg-transparent outline-none font-mono text-xs"
                          />
                        </td>
                        <td>
                          <input
                            type="text"
                            value={row.n2}
                            onChange={(e) =>
                              setPairs((prev) => prev.map((p) => (p.id === row.id ? { ...p, n2: e.target.value } : p)))
                            }
                            className="w-24 bg-transparent outline-none font-mono text-xs"
                          />
                        </td>
                        <td className="text-right font-mono">{calc ? calc.deltaE.toFixed(decimals) : 'ERR'}</td>
                        <td className="text-right font-mono">{calc ? calc.deltaN.toFixed(decimals) : 'ERR'}</td>
                        <td className={`text-right font-mono font-bold ${!valid ? 'text-red-600' : ''}`}>
                          {calc ? calc.horizontalDistance.toFixed(decimals) : 'INVALID'}
                        </td>
                        <td className="text-center">
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              setPairs((prev) => prev.filter((p) => p.id !== row.id));
                            }}
                            className="p-0.5 text-red-600 hover:bg-red-500/20 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
              <div className="lg:col-span-7">
                <CadCanvas
                  title="Preview (Horizontal Plan — ΔE, ΔN & Distance)"
                  lines={previewGeometry.lines}
                  points={previewGeometry.points}
                  heightClass="h-[225px]"
                />
              </div>
              <div className="lg:col-span-5 ess-panel flex flex-col">
                <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">Result Summary</div>
                <div className="p-3 space-y-2 text-xs flex-1">
                  <div className="flex justify-between border-b border-blue-100 pb-1">
                    <span className="text-slate-600 font-medium">Selected Pair :</span>
                    <span className="font-mono font-bold text-slate-900">
                      {activePair ? `${activePair.row.fromId} → ${activePair.row.toId}` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-blue-100 pb-1">
                    <span className="text-slate-600 font-medium">Selected ΔE :</span>
                    <span className="font-mono font-bold text-slate-900">
                      {activePair?.calc ? `${activePair.calc.deltaE.toFixed(decimals)} m` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-blue-100 pb-1">
                    <span className="text-slate-600 font-medium">Selected ΔN :</span>
                    <span className="font-mono font-bold text-slate-900">
                      {activePair?.calc ? `${activePair.calc.deltaN.toFixed(decimals)} m` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-blue-100 pb-1">
                    <span className="text-slate-600 font-medium">Selected Distance :</span>
                    <span className="font-mono font-bold text-emerald-700">
                      {activePair?.calc ? `${activePair.calc.horizontalDistance.toFixed(decimals)} m` : '—'}
                    </span>
                  </div>
                  <div className="flex justify-between border-b border-blue-100 pb-1">
                    <span className="text-slate-600 font-medium">Total Valid Pairs :</span>
                    <span className="font-mono font-bold text-slate-900">
                      {validPairs.length} / {pairs.length}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 text-sm">
                    <span className="text-blue-900 font-extrabold">Cumulative Distance :</span>
                    <span className="font-mono font-extrabold text-blue-800">
                      {totalDistance.toFixed(decimals)} m
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="ess-panel px-3 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!singleResult && validPairs.length === 0) {
                notify('error', 'Validation Failed', 'Please enter valid numeric Easting and Northing values.');
                return;
              }
              notify(
                'success',
                'Calculation Verified',
                `Computed ${validPairs.length} horizontal distance pair(s). Cumulative distance: ${totalDistance.toFixed(decimals)} m.`
              );
            }}
            className="ess-btn-green px-4 py-2 rounded-md text-xs font-bold flex items-center gap-1.5"
          >
            <Calculator className="w-3.5 h-3.5" />
            Calculate
          </button>
          <button
            type="button"
            onClick={handleSwapPoints}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            Swap Points
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export to Excel
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <FileDown className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              requestConfirm({
                title: 'Clear Distance Table?',
                message: 'Clear all point-pair rows?',
                confirmLabel: 'Clear',
                variant: 'danger',
                onConfirm: () => setPairs([]),
              })
            }
            className="ess-btn-red px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear
          </button>
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="ess-btn-red px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <X className="w-3.5 h-3.5" />
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
