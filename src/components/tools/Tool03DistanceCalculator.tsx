import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calculator,
  FileSpreadsheet,
  FolderOpen,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { SAMPLE_DISTANCE_PAIRS } from '../../data/toolsCatalog';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import { ExcelExportService, ExcelImportService } from '../../services/autodesk/CentralImportExportService';
import { calculateHorizontalDistance } from '../../services/coordinateMath';
import { guessColumn } from '../../services/excelService';
import { ActiveProjectBar } from '../ActiveProjectBar';
import { CadCanvas, CadPreviewLine, CadPreviewPoint } from '../CadCanvas';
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const cadPickPoints = useMemo(
    () => AutodeskIntegrationManager.autocad.selection.selectPointLocations(drawing),
    [drawing]
  );

  const [decimals, setDecimals] = useState<number>(settings.defaultPrecision);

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
    notify('info', 'Points Swapped', `Swapped ${p1Label} ⇄ ${p2Label}. ΔE and ΔN signs updated.`);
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

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const wb = await ExcelImportService.parse(file);
      const sh = wb.sheets[wb.sheetNames[0]];
      const hasPairs = sh.headers.some((h) => /e2|x2|easting.*2/i.test(h));

      if (hasPairs) {
        const e1c = guessColumn(sh.headers, [/e1|x1|easting.*1/i]);
        const n1c = guessColumn(sh.headers, [/n1|y1|northing.*1/i]);
        const e2c = guessColumn(sh.headers, [/e2|x2|easting.*2/i]);
        const n2c = guessColumn(sh.headers, [/n2|y2|northing.*2/i]);
        const f1c = guessColumn(sh.headers, [/from|p1|point.*1/i]);
        const f2c = guessColumn(sh.headers, [/to|p2|point.*2/i]);
        const loaded: DistancePairRow[] = sh.rows.map((r, i) => ({
          id: `imp-${Date.now()}-${i}`,
          fromId: String(r[f1c] ?? `P${i * 2 + 1}`),
          e1: String(r[e1c] ?? ''),
          n1: String(r[n1c] ?? ''),
          toId: String(r[f2c] ?? `P${i * 2 + 2}`),
          e2: String(r[e2c] ?? ''),
          n2: String(r[n2c] ?? ''),
        }));
        setPairs(loaded);
        notify('success', 'Pairs Imported', `Loaded ${loaded.length} point pairs from "${file.name}".`);
      } else {
        // Sequential point list -> consecutive point pairs
        const ec = guessColumn(sh.headers, [/easting|^x$|^e$/i]);
        const nc = guessColumn(sh.headers, [/northing|^y$|^n$/i]);
        const pc = guessColumn(sh.headers, [/point|id|name/i]);
        const loaded: DistancePairRow[] = [];
        for (let i = 0; i < sh.rows.length - 1; i++) {
          loaded.push({
            id: `seq-${Date.now()}-${i}`,
            fromId: String(sh.rows[i][pc] ?? `P${i + 1}`),
            e1: String(sh.rows[i][ec] ?? ''),
            n1: String(sh.rows[i][nc] ?? ''),
            toId: String(sh.rows[i + 1][pc] ?? `P${i + 2}`),
            e2: String(sh.rows[i + 1][ec] ?? ''),
            n2: String(sh.rows[i + 1][nc] ?? ''),
          });
        }
        if (loaded.length === 0) throw new Error('File must contain at least 2 coordinate rows to form a distance pair.');
        setPairs(loaded);
        notify('success', 'Sequential Points Imported', `Built ${loaded.length} consecutive point pairs from "${file.name}".`);
      }
    } catch (err) {
      notify('error', 'Import Error', err instanceof Error ? err.message : 'Unable to parse coordinate file.');
    }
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
        onLoadValidatedData={(ds) => {
          const pts = ds.validRecords.filter((r) => r.parsedEasting !== null && r.parsedNorthing !== null);
          if (pts.length < 2) {
            notify('warning', 'Insufficient Points', 'Need at least 2 validated points to form distance pairs.');
            return;
          }
          const nextPairs: DistancePairRow[] = [];
          for (let i = 0; i < pts.length - 1; i++) {
            nextPairs.push({
              id: `vp-${i}`,
              fromId: pts[i].current.pointId || `P${i + 1}`,
              e1: pts[i].parsedEasting!.toFixed(decimals),
              n1: pts[i].parsedNorthing!.toFixed(decimals),
              toId: pts[i + 1].current.pointId || `P${i + 2}`,
              e2: pts[i + 1].parsedEasting!.toFixed(decimals),
              n2: pts[i + 1].parsedNorthing!.toFixed(decimals),
            });
          }
          setPairs(nextPairs);
          setSelectedPairId(nextPairs[0].id);
          notify('success', 'Loaded Validated Pairs', `Built ${nextPairs.length} consecutive coordinate pairs from Tool 13.`);
        }}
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
                <div className="bg-blue-50/80 border border-blue-200 rounded p-2 text-[11px] text-blue-950 font-mono flex items-center justify-between gap-2">
                  <span>Formula: Distance = √(ΔE² + ΔN²)</span>
                  <span className="text-[10px] font-bold text-blue-700">{autodeskStatus.drawingUnits}</span>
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

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-1.5">
                    <label className="text-[11px] font-semibold text-slate-700">Decimals:</label>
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
                  <button
                    type="button"
                    onClick={handleAddCurrentPairToTable}
                    className="ess-btn-green px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Pair to Table
                  </button>
                </div>
              </div>
            </div>

            {/* Import Box */}
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">2. Import / Input Data</div>
              <div className="p-2.5 flex flex-wrap gap-2">
                <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv,.txt" onChange={handleImportFile} className="hidden" />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="ess-btn-blue flex-1 px-3 py-1.5 rounded text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <FolderOpen className="w-3.5 h-3.5" /> Import Excel / CSV
                </button>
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
