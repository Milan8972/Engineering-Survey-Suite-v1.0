import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  FolderOpen,
  HelpCircle,
  Info,
  RotateCcw,
  X,
} from 'lucide-react';
import { useSuite } from '../context/SuiteContext';
import {
  SAMPLE_CONVERTER_POINTS,
  SAMPLE_DISTANCE_PAIRS,
  SAMPLE_POLYLINE_VERTICES,
  SAMPLE_TEXT_POINTS,
  TOOLS_CATALOG,
} from '../data/toolsCatalog';
import {
  downloadTextFile,
  generateDxfFromEntities,
  parseDxfFile,
} from '../services/cadService';
import {
  exportMultiSheetExcel,
  exportToCsv,
  ParsedWorkbook,
  parseExcelOrCsvFile,
} from '../services/excelService';
import { ToolId } from '../types/survey';

export const SuiteModals: React.FC = () => {
  const {
    route,
    navigate,
    drawing,
    loadDrawing,
    resetSampleDrawing,
    activeModal,
    setActiveModal,
    confirmDialog,
    closeConfirm,
    toasts,
    dismissToast,
    notify,
  } = useSuite();

  const dxfInputRef = useRef<HTMLInputElement | null>(null);
  const xlsxInputRef = useRef<HTMLInputElement | null>(null);
  const [excelPreview, setExcelPreview] = useState<ParsedWorkbook | null>(null);
  const [excelSheet, setExcelSheet] = useState<string>('');

  const activeToolDef = route.startsWith('tool-')
    ? TOOLS_CATALOG.find((t) => t.id === (route as ToolId))
    : null;

  const handleDxfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parseDxfFile(file);
      loadDrawing(parsed);
      setActiveModal(null);
    } catch (err) {
      notify('error', 'CAD Import Failed', err instanceof Error ? err.message : 'Unable to parse CAD file.');
    }
  };

  const handleExcelInspect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const wb = await parseExcelOrCsvFile(file);
      setExcelPreview(wb);
      setExcelSheet(wb.sheetNames[0]);
      notify('success', 'Excel Loaded', `Opened "${wb.fileName}" (${wb.sheetNames.length} sheet(s)).`);
    } catch (err) {
      notify('error', 'Excel Read Error', err instanceof Error ? err.message : 'Unable to read Excel/CSV.');
    }
  };

  return (
    <>
      {/* Toast Notifications */}
      <div className="fixed bottom-10 right-4 z-[60] flex flex-col gap-2 max-w-sm pointer-events-none">
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, x: 18, scale: 0.97 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 16, scale: 0.97 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className={`pointer-events-auto rounded-lg shadow-xl border px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
                t.type === 'success'
                  ? 'bg-[#092b1d] border-emerald-500 text-emerald-50'
                  : t.type === 'error'
                  ? 'bg-[#360c11] border-red-500 text-red-50'
                  : t.type === 'warning'
                  ? 'bg-[#362409] border-amber-500 text-amber-50'
                  : 'bg-[#092347] border-blue-400 text-sky-50'
              }`}
            >
              {t.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : t.type === 'error' || t.type === 'warning' ? (
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <Info className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <div className="font-bold">{t.title}</div>
                <div className="text-[11px] opacity-90">{t.message}</div>
              </div>
              <button type="button" onClick={() => dismissToast(t.id)} className="opacity-70 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Confirmation Dialog */}
      {confirmDialog && (
        <div className="fixed inset-0 z-[55] bg-slate-950/70 flex items-center justify-center p-4">
          <div className="w-full max-w-md ess-panel overflow-hidden shadow-2xl">
            <div className="ess-panel-header px-4 py-2.5 flex items-center justify-between">
              <span className="text-sm font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-300" />
                {confirmDialog.title}
              </span>
              <button type="button" onClick={closeConfirm} className="p-0.5 hover:bg-white/15 rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#eaf2fc] space-y-4">
              <p className="text-xs text-slate-800 leading-relaxed">{confirmDialog.message}</p>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={closeConfirm} className="ess-btn-white px-3.5 py-1.5 rounded text-xs font-bold">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    confirmDialog.onConfirm();
                    closeConfirm();
                  }}
                  className={`${
                    confirmDialog.variant === 'danger' ? 'ess-btn-red' : 'ess-btn-blue'
                  } px-3.5 py-1.5 rounded text-xs font-bold`}
                >
                  {confirmDialog.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* HELP MODAL */}
      {activeModal === 'help' && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl ess-panel overflow-hidden shadow-2xl">
            <div className="ess-panel-header px-4 py-2.5 flex items-center justify-between">
              <span className="text-sm font-bold flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-sky-300" />
                {activeToolDef
                  ? `Help — Tool ${activeToolDef.number}: ${activeToolDef.name}`
                  : 'Engineering Survey Suite v1.0 — User Guide'}
              </span>
              <button type="button" onClick={() => setActiveModal(null)} className="p-0.5 hover:bg-white/15 rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#edf4fc] max-h-[72vh] overflow-y-auto space-y-3 text-xs text-slate-800">
              {activeToolDef ? (
                <>
                  <p className="font-semibold text-blue-950 text-sm">{activeToolDef.helpSummary}</p>
                  <div className="bg-white border border-blue-200 rounded-lg p-3 space-y-1.5">
                    <div className="font-bold text-blue-900">Step-by-Step Workflow</div>
                    <ol className="list-decimal pl-5 space-y-1">
                      {activeToolDef.helpSteps.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ol>
                  </div>
                  {activeToolDef.limitations && (
                    <div className="bg-amber-50 border border-amber-300 rounded-lg p-3 text-amber-950">
                      <strong>Engineering Scope &amp; Limitations:</strong> {activeToolDef.limitations}
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-2.5">
                  <p className="font-semibold text-blue-950">
                    Engineering Survey Suite v1.0 integrates 13 specialized survey, road alignment, Auto Level, GIS, project management, QC validation, and AutoCAD/AutoLISP automation modules sharing a live CAD DXF/SCR/.LSP workspace and Office-independent Excel processor.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {TOOLS_CATALOG.map((t) => (
                      <div key={t.id} className="bg-white border border-blue-200 rounded p-2.5">
                        <div className="font-bold text-blue-950">
                          Tool {t.number}: {t.name}
                        </div>
                        <p className="text-[11px] text-slate-600 mt-0.5">{t.helpSummary}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex justify-end pt-2">
                <button type="button" onClick={() => setActiveModal(null)} className="ess-btn-blue px-4 py-1.5 rounded text-xs font-bold">
                  Close Help
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ABOUT MODAL */}
      {activeModal === 'about' && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="w-full max-w-lg ess-panel overflow-hidden shadow-2xl">
            <div className="ess-panel-header px-4 py-2.5 flex items-center justify-between">
              <span className="text-sm font-bold">About Engineering Survey Suite v1.0</span>
              <button type="button" onClick={() => setActiveModal(null)} className="p-0.5 hover:bg-white/15 rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#edf4fc] space-y-3 text-xs text-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-gradient-to-b from-red-500 to-red-700 text-white font-black text-2xl flex items-center justify-center shadow-md border border-red-400">
                  A
                </div>
                <div>
                  <div className="text-base font-extrabold text-blue-950">Engineering Survey Suite v1.0</div>
                  <div className="text-xs font-semibold text-blue-700">AutoCAD | Survey | GIS | Road | Excel Tools</div>
                </div>
              </div>
              <div className="bg-white border border-blue-200 rounded-lg p-3 space-y-1.5">
                <div><strong>Modules Included:</strong> Exactly 13 integrated engineering tools (Tool 01 – Tool 13) + Central Autodesk &amp; AutoLISP Engines.</div>
                <div><strong>Excel Engine:</strong> Office-independent real .XLSX &amp; .CSV reader/writer (multi-sheet with summary sheets).</div>
                <div><strong>GIS Engine:</strong> Exact WGS84 UTM (Zones 1–60 N/S) ↔ Lat/Lon + real KML 2.2 &amp; ZIP-compressed KMZ.</div>
                <div><strong>AutoCAD &amp; AutoLISP Engine:</strong> Live CAD DXF workspace, ASCII .DXF import/export, AutoCAD .SCR command scripts, and reusable .LSP generation.</div>
              </div>
              <div className="bg-blue-50 border border-blue-300 rounded-lg p-2.5 text-[11px] text-blue-950">
                <strong>Runtime Note:</strong> Running in interactive Web Edition. Direct Windows AutoCAD COM automation requires desktop Windows AutoCAD; all CAD outputs generate standards-compliant <span className="font-mono">.SCR</span> scripts and <span className="font-mono">.DXF</span> files ready for AutoCAD, Civil 3D, and BricsCAD.
              </div>
              <div className="flex justify-end">
                <button type="button" onClick={() => setActiveModal(null)} className="ess-btn-blue px-4 py-1.5 rounded text-xs font-bold">
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* OPEN DXF / CAD WORKSPACE MODAL */}
      {activeModal === 'open-dxf' && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="w-full max-w-xl ess-panel overflow-hidden shadow-2xl">
            <div className="ess-panel-header px-4 py-2.5 flex items-center justify-between">
              <span className="text-sm font-bold flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-amber-300" />
                Open CAD Drawing (DXF Workspace)
              </span>
              <button type="button" onClick={() => setActiveModal(null)} className="p-0.5 hover:bg-white/15 rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#edf4fc] space-y-3 text-xs">
              <input ref={dxfInputRef} type="file" accept=".dxf,.dwg" onChange={handleDxfUpload} className="hidden" />

              <div className="bg-white border border-blue-200 rounded-lg p-3 space-y-1">
                <div className="font-bold text-blue-950">Current Active Drawing: {drawing.fileName}</div>
                <div className="text-slate-600">
                  Source: {drawing.source} · Entities: <strong>{drawing.entities.length}</strong> · Layers:{' '}
                  <strong>{new Set(drawing.entities.map((e) => e.layer)).size}</strong>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => dxfInputRef.current?.click()}
                  className="ess-btn-green px-3.5 py-2 rounded text-xs font-bold flex items-center gap-1.5"
                >
                  <FolderOpen className="w-4 h-4" /> Import ASCII .DXF Drawing
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const dxf = generateDxfFromEntities(drawing.entities);
                    downloadTextFile(dxf, drawing.fileName.endsWith('.dxf') ? drawing.fileName : `${drawing.fileName}.dxf`);
                    notify('success', 'DXF Exported', `Saved current workspace as "${drawing.fileName}".`);
                  }}
                  className="ess-btn-blue px-3.5 py-2 rounded text-xs font-bold flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" /> Download Current Workspace (.DXF)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetSampleDrawing();
                    setActiveModal(null);
                  }}
                  className="ess-btn-white px-3 py-2 rounded text-xs font-bold flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Load Sample Corridor DXF
                </button>
              </div>

              <p className="text-[11px] text-slate-600">
                Entities loaded here are immediately available to Tools 02, 05, 06, 07, 08, 09, and 10. For proprietary binary <span className="font-mono">.dwg</span> files, export as ASCII <span className="font-mono">.dxf</span> in AutoCAD before importing.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* OPEN EXCEL INSPECTOR MODAL */}
      {activeModal === 'open-excel' && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl ess-panel overflow-hidden shadow-2xl">
            <div className="ess-panel-header px-4 py-2.5 flex items-center justify-between">
              <span className="text-sm font-bold flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-300" />
                Open &amp; Inspect Excel / CSV Workbook
              </span>
              <button type="button" onClick={() => setActiveModal(null)} className="p-0.5 hover:bg-white/15 rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#edf4fc] space-y-3 text-xs">
              <input ref={xlsxInputRef} type="file" accept=".xlsx,.xls,.csv,.txt" onChange={handleExcelInspect} className="hidden" />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => xlsxInputRef.current?.click()}
                  className="ess-btn-green px-3.5 py-2 rounded text-xs font-bold flex items-center gap-1.5"
                >
                  <FolderOpen className="w-4 h-4" /> Choose .XLSX / .CSV File
                </button>
                {excelPreview && (
                  <select
                    value={excelSheet}
                    onChange={(e) => setExcelSheet(e.target.value)}
                    className="ess-input text-xs font-mono"
                  >
                    {excelPreview.sheetNames.map((s) => (
                      <option key={s} value={s}>
                        Sheet: {s}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {excelPreview && excelPreview.sheets[excelSheet] ? (
                <div className="max-h-[260px] overflow-auto border border-blue-200 rounded bg-white">
                  <table className="ess-grid">
                    <thead>
                      <tr>
                        {excelPreview.sheets[excelSheet].headers.map((h) => (
                          <th key={h}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {excelPreview.sheets[excelSheet].rows.slice(0, 30).map((row, idx) => (
                        <tr key={idx}>
                          {excelPreview.sheets[excelSheet].headers.map((h) => (
                            <td key={h} className="font-mono text-[11px]">
                              {String(row[h] ?? '')}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="bg-white border border-blue-200 rounded p-6 text-center text-slate-500">
                  Select an Excel (.xlsx) or CSV coordinate file to inspect sheets and columns, or open a tool directly below.
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModal(null);
                      navigate('tool-01');
                    }}
                    className="ess-btn-blue px-2.5 py-1.5 rounded text-xs font-semibold"
                  >
                    Open Tool 01 (Text Plotter)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModal(null);
                      navigate('tool-02');
                    }}
                    className="ess-btn-blue px-2.5 py-1.5 rounded text-xs font-semibold"
                  >
                    Open Tool 02 (Polyline)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModal(null);
                      navigate('excel-workspace');
                    }}
                    className="ess-btn-green px-2.5 py-1.5 rounded text-xs font-bold flex items-center gap-1"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" /> Open Excel Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveModal(null);
                      navigate('tool-04');
                    }}
                    className="ess-btn-blue px-2.5 py-1.5 rounded text-xs font-semibold"
                  >
                    Open Tool 04 (Converter)
                  </button>
                </div>
                <button type="button" onClick={() => setActiveModal(null)} className="ess-btn-red px-3 py-1.5 rounded text-xs font-bold">
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SAMPLE DATA MODAL */}
      {activeModal === 'sample-data' && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-center justify-center p-4">
          <div className="w-full max-w-xl ess-panel overflow-hidden shadow-2xl">
            <div className="ess-panel-header px-4 py-2.5 flex items-center justify-between">
              <span className="text-sm font-bold flex items-center gap-2">
                <Database className="w-4 h-4 text-sky-300" />
                Engineering Sample Datasets (XLSX / CSV / DXF)
              </span>
              <button type="button" onClick={() => setActiveModal(null)} className="p-0.5 hover:bg-white/15 rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[#edf4fc] space-y-2.5 text-xs">
              <p className="text-slate-700">
                Download genuine engineering sample files to test import/export workflows across all 13 tools:
              </p>

              {[
                {
                  title: 'Control Points Survey Sheet (.xlsx)',
                  desc: '10 survey control points with Easting, Northing, Elevation (for Tool 01 & Tool 05)',
                  onClick: () => {
                    exportMultiSheetExcel('Sample_Control_Points.xlsx', [
                      {
                        name: 'ControlPoints',
                        headers: ['PointID', 'Easting', 'Northing', 'Elevation'],
                        rows: SAMPLE_TEXT_POINTS.map((p) => [p.pointId, p.easting, p.northing, p.elevation]),
                      },
                    ]);
                    notify('success', 'Sample Downloaded', 'Downloaded Sample_Control_Points.xlsx');
                  },
                },
                {
                  title: 'Road Alignment Vertices (.csv)',
                  desc: '6 road centerline vertices with elevations (for Tool 02 & Tool 06)',
                  onClick: () => {
                    exportToCsv(
                      'Sample_Road_Alignment.csv',
                      ['PointID', 'Easting', 'Northing', 'Elevation'],
                      SAMPLE_POLYLINE_VERTICES.map((v) => [v.pointId, v.easting, v.northing, v.elevation])
                    );
                    notify('success', 'Sample Downloaded', 'Downloaded Sample_Road_Alignment.csv');
                  },
                },
                {
                  title: 'Distance Point-Pairs & UTM Batch (.xlsx)',
                  desc: 'Multi-sheet Excel with Horizontal Distance pairs (Tool 03) & UTM Zone 45N coordinates (Tool 04)',
                  onClick: () => {
                    exportMultiSheetExcel('Sample_Distance_And_UTM.xlsx', [
                      {
                        name: 'DistancePairs',
                        headers: ['From', 'E1', 'N1', 'To', 'E2', 'N2'],
                        rows: SAMPLE_DISTANCE_PAIRS.map((d) => [d.fromId, d.e1, d.n1, d.toId, d.e2, d.n2]),
                      },
                      {
                        name: 'UTM_Zone45N',
                        headers: ['PointID', 'Easting', 'Northing'],
                        rows: SAMPLE_CONVERTER_POINTS.map((c) => [c.pointId, c.v1, c.v2]),
                      },
                    ]);
                    notify('success', 'Sample Downloaded', 'Downloaded Sample_Distance_And_UTM.xlsx');
                  },
                },
                {
                  title: 'Highway Survey Corridor Drawing (.dxf)',
                  desc: 'Multi-layer AutoCAD DXF with LWPOLYLINE, LINE, POINT & SPLINE (for Tools 06–10)',
                  onClick: () => {
                    downloadTextFile(generateDxfFromEntities(drawing.entities), 'NH-16_Survey_Corridor.dxf');
                    notify('success', 'Sample DXF Downloaded', 'Downloaded NH-16_Survey_Corridor.dxf');
                  },
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="bg-white border border-blue-200 rounded-lg p-2.5 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-bold text-blue-950">{item.title}</div>
                    <div className="text-[11px] text-slate-600">{item.desc}</div>
                  </div>
                  <button
                    type="button"
                    onClick={item.onClick}
                    className="ess-btn-blue px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" /> Download
                  </button>
                </div>
              ))}

              <div className="flex justify-end pt-1">
                <button type="button" onClick={() => setActiveModal(null)} className="ess-btn-red px-4 py-1.5 rounded text-xs font-bold">
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
