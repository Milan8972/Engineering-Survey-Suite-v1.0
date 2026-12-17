import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  Trash2,
  X,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import { CSVExportService, ExcelExportService } from '../../services/autodesk/CentralImportExportService';
import { computePolylineLength2D, computePolylineSegmentLengths } from '../../services/coordinateMath';
import { ExcelIntegrationManager } from '../../services/excel';
import { ExcelSheetSpec } from '../../services/excelService';
import { CadCanvas, CadPreviewPolyline } from '../CadCanvas';
import { ActiveProjectBar } from '../ActiveProjectBar';
import { ToolHeaderBanner } from '../ToolHeaderBanner';

export const Tool08PolylineToExcel: React.FC = () => {
  const { drawing, settings, navigate, addReport, notify } = useSuite();

  const { supported: supportedPolylines, unsupportedSplinesOr3D: unsupportedPolys } = useMemo(
    () => AutodeskIntegrationManager.autocad.selection.selectLightweightPolylines(drawing),
    [drawing]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    supportedPolylines.length > 0 ? [supportedPolylines[0].id] : []
  );

  const [precision, setPrecision] = useState<number>(settings.defaultPrecision);
  const [includeSegmentLengths, setIncludeSegmentLengths] = useState<boolean>(true);
  const [includeElevation, setIncludeElevation] = useState<boolean>(true);
  const [includeMeta, setIncludeMeta] = useState<boolean>(true);
  const [separateSheets, setSeparateSheets] = useState<boolean>(false);
  const [outputFileName, setOutputFileName] = useState<string>('Polyline_Coordinates.xlsx');
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);

  const selectedPolys = useMemo(
    () => supportedPolylines.filter((p) => selectedIds.includes(p.id)),
    [supportedPolylines, selectedIds]
  );

  const extractedRows = useMemo(() => {
    const out: Array<{
      polyNo: number;
      polyName: string;
      vertexNo: number;
      x: number;
      y: number;
      z: number;
      segLen: number | null;
      layer: string;
      handle: string;
      status: string;
    }> = [];

    selectedPolys.forEach((poly, pIdx) => {
      const verts = poly.vertices || [];
      const segs = computePolylineSegmentLengths(verts, Boolean(poly.closed));
      verts.forEach((v, vIdx) => {
        out.push({
          polyNo: pIdx + 1,
          polyName: poly.name || `${poly.layer}_${poly.handle}`,
          vertexNo: vIdx + 1,
          x: v.x,
          y: v.y,
          z: v.z ?? 0,
          segLen: vIdx === 0 ? null : segs[vIdx - 1] ?? null,
          layer: poly.layer,
          handle: poly.handle,
          status: poly.closed ? 'Closed' : 'Open',
        });
      });
    });

    return out;
  }, [selectedPolys]);

  const totalLength = useMemo(
    () => selectedPolys.reduce((sum, p) => sum + computePolylineLength2D(p.vertices || [], Boolean(p.closed)), 0),
    [selectedPolys]
  );

  const togglePoly = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const buildHeaders = () => {
    const h = ['Polyline #', 'Vertex #', 'Easting (X)', 'Northing (Y)'];
    if (includeElevation) h.push('Elevation (Z)');
    if (includeSegmentLengths) h.push('Segment Length (m)');
    if (includeMeta) h.push('Layer', 'Handle', 'Status');
    return h;
  };

  const mapRow = (r: (typeof extractedRows)[number]) => {
    const vals: (string | number)[] = [r.polyNo, r.vertexNo, r.x.toFixed(precision), r.y.toFixed(precision)];
    if (includeElevation) vals.push(r.z.toFixed(precision));
    if (includeSegmentLengths) vals.push(r.segLen === null ? '-' : r.segLen.toFixed(precision));
    if (includeMeta) vals.push(r.layer, r.handle, r.status);
    return vals;
  };

  const handleExportExcel = () => {
    if (extractedRows.length === 0) {
      notify('error', 'No Polyline Selected', 'Select at least one supported lightweight 2D polyline.');
      return;
    }

    const headers = buildHeaders();
    const sheets: ExcelSheetSpec[] = [];

    if (separateSheets) {
      selectedPolys.forEach((poly, idx) => {
        const sub = extractedRows.filter((r) => r.polyNo === idx + 1);
        sheets.push({
          name: `${poly.layer}_${poly.handle}`,
          headers,
          rows: sub.map(mapRow),
        });
      });
    } else {
      sheets.push({
        name: 'Polyline_Vertices',
        headers,
        rows: extractedRows.map(mapRow),
      });
    }

    ExcelExportService.exportWorkbook(outputFileName || 'Polyline_Coordinates.xlsx', sheets);
    AutodeskIntegrationManager.logging.record(
      'SUCCESS',
      'IMPORT_EXPORT',
      'Tool 08',
      `Exported ${extractedRows.length} LWPOLYLINE vertices (${selectedPolys.length} polylines) to "${outputFileName}".`
    );

    addReport({
      toolId: 'tool-08',
      toolName: 'Tool 08 — Selected Polyline Coordinates to Excel',
      title: `Extracted ${extractedRows.length} Vertices from ${selectedPolys.length} Polyline(s)`,
      summary: `Total Length: ${totalLength.toFixed(precision)} m | Precision: ${precision} decimals | ${sheets.length} worksheet(s).`,
      recordCount: extractedRows.length,
      status: 'Success',
      details: [
        `Polylines: ${selectedPolys.map((p) => `${p.layer} (#${p.handle})`).join(', ')}`,
        `Unsupported spline/3D entities skipped: ${unsupportedPolys.length}`,
      ],
      outputFile: outputFileName,
    });

    notify('success', 'Excel Exported', `Exported ${extractedRows.length} vertices to "${outputFileName}".`);
  };

  const handleExportCsv = () => {
    if (extractedRows.length === 0) return;
    CSVExportService.exportCsv(
      outputFileName.replace(/\.xlsx$/i, '.csv'),
      buildHeaders(),
      extractedRows.map(mapRow)
    );
    notify('success', 'CSV Exported', `Exported ${extractedRows.length} vertices to CSV.`);
  };

  const previewPolys: CadPreviewPolyline[] = selectedPolys.map((p) => ({
    points: p.vertices || [],
    color: p.color,
    closed: Boolean(p.closed),
    showVertices: true,
    vertexLabels: (p.vertices || []).map((_, idx) => `V${idx + 1}`),
  }));

  const handleOpenInExcelStudio = () => {
    if (extractedRows.length === 0) {
      navigate('excel-workspace');
      return;
    }
    ExcelIntegrationManager.openFromToolPayload({
      title: `Tool 08 — Polyline Vertices (${drawing.fileName})`,
      fileName: outputFileName || 'Polyline_Coordinates.xlsx',
      sourceTool: 'Tool 08 (Polyline Coordinates)',
      sheetName: 'Polyline_Vertices',
      headers: buildHeaders(),
      rows: extractedRows.map(mapRow),
      groupByColumn: includeMeta ? 'Layer' : undefined,
      numericColumn: includeSegmentLengths ? 'Segment Length (m)' : includeElevation ? 'Elevation (Z)' : undefined,
    });
    navigate('excel-workspace');
    notify('success', 'Opened in Excel Studio', `Loaded ${extractedRows.length} polyline vertices into Central Excel Engine.`);
  };

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      <ToolHeaderBanner toolId="tool-08" variant="highway" />
      <ActiveProjectBar
        toolNumber="08"
        suggestedInputSubfolder="01_Input/DXF"
        suggestedOutputSubfolder="03_Output/Excel"
        onOpenInExcel={handleOpenInExcelStudio}
        onApplyProjectContext={(proj) => {
          setPrecision(proj.coordinatePrecision);
          notify('info', 'Project Precision Applied', `Vertex export precision set to ${proj.coordinatePrecision} decimals from "${proj.projectName}".`);
        }}
      />

      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5">
          {/* LEFT 5 COLS: Select Lightweight 2D Polylines + Export Settings */}
          <div className="xl:col-span-5 flex flex-col gap-2.5">
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between">
                <span className="text-xs font-bold">1. Select Lightweight 2D Polylines</span>
                <span className="text-[11px] font-mono text-sky-200">{selectedPolys.length} selected</span>
              </div>
              <div className="p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-700">
                    Drawing: <strong className="font-mono">{drawing.fileName}</strong>
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedIds(supportedPolylines.map((p) => p.id))}
                      className="ess-btn-white px-2 py-1 rounded text-xs font-semibold"
                    >
                      Select Multiple (All)
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedIds([])}
                      className="ess-btn-white px-2 py-1 rounded text-xs font-semibold"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="max-h-[165px] overflow-auto border border-blue-200 rounded">
                  <table className="ess-grid">
                    <thead>
                      <tr>
                        <th className="w-8 text-center">Sel</th>
                        <th>Polyline / Layer</th>
                        <th>Handle</th>
                        <th className="text-center">Pts</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {supportedPolylines.map((p) => {
                        const checked = selectedIds.includes(p.id);
                        return (
                          <tr key={p.id} onClick={() => togglePoly(p.id)} className="cursor-pointer">
                            <td className="text-center">
                              <input type="checkbox" checked={checked} onChange={() => {}} />
                            </td>
                            <td className="font-semibold">
                              <div>{p.name || p.layer}</div>
                              <div className="text-[10px] font-mono text-slate-500">{p.layer}</div>
                            </td>
                            <td className="font-mono">{p.handle}</td>
                            <td className="text-center font-mono">{p.vertices?.length}</td>
                            <td className="text-[11px] font-semibold">{p.closed ? 'Closed' : 'Open'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Unsupported Polyline Types Notice */}
                {unsupportedPolys.length > 0 && (
                  <div className="p-2 rounded bg-amber-50 border border-amber-300 text-[11px] text-amber-950 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <strong>Unsupported polyline/curve types detected ({unsupportedPolys.length}):</strong>{' '}
                      {unsupportedPolys.map((u) => `${u.type} (#${u.handle} on ${u.layer})`).join(', ')} — skipped because only lightweight 2D polylines (LWPOLYLINE) are supported.
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">2. Selected Object Details & Export Settings</div>
              <div className="p-3 space-y-2 text-xs">
                <div className="grid grid-cols-3 gap-2 bg-white border border-blue-200 rounded p-2 text-center">
                  <div>
                    <div className="text-[10px] text-slate-500">Polylines</div>
                    <div className="font-mono font-bold text-slate-900">{selectedPolys.length}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Total Vertices</div>
                    <div className="font-mono font-bold text-blue-800">{extractedRows.length}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">Total Length</div>
                    <div className="font-mono font-bold text-emerald-700">{totalLength.toFixed(2)} m</div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Output Excel File</label>
                  <input
                    type="text"
                    value={outputFileName}
                    onChange={(e) => setOutputFileName(e.target.value)}
                    className="ess-input w-full font-mono text-xs"
                  />
                </div>

                <div className="pt-1 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="flex items-center gap-1 text-[11px] font-semibold text-blue-800 hover:underline"
                  >
                    {showAdvanced ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    Advanced Export Options
                  </button>

                  {showAdvanced && (
                    <div className="mt-2 space-y-2">
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" checked={includeElevation} onChange={(e) => setIncludeElevation(e.target.checked)} />
                          Include Elevation (Z)
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={includeSegmentLengths}
                            onChange={(e) => setIncludeSegmentLengths(e.target.checked)}
                          />
                          Include Segment Lengths
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" checked={includeMeta} onChange={(e) => setIncludeMeta(e.target.checked)} />
                          Layer, Handle &amp; Status
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={separateSheets}
                            onChange={(e) => setSeparateSheets(e.target.checked)}
                          />
                          Separate Sheet per Polyline
                        </label>
                      </div>
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-semibold text-slate-700">Precision</label>
                        <select
                          value={precision}
                          onChange={(e) => setPrecision(parseInt(e.target.value, 10))}
                          className="ess-input w-24 font-mono text-xs"
                        >
                          {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                            <option key={d} value={d}>
                              {d} dec
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT 7 COLS: Preview + Extracted Vertices Table */}
          <div className="xl:col-span-7 flex flex-col gap-2.5">
            <CadCanvas
              title="Selected Polyline Preview (Vertices Numbered)"
              polylines={previewPolys}
              heightClass="h-[225px]"
              emptyMessage="Select one or more lightweight 2D polylines to preview vertices."
            />

            <div className="ess-panel flex flex-col overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between">
                <span className="text-xs font-bold">Vertex Preview ({extractedRows.length} Vertices)</span>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-200">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Ready for Excel Export
                </span>
              </div>
              <div className="overflow-auto h-[240px]">
                <table className="ess-grid">
                  <thead>
                    <tr>
                      <th className="w-12 text-center">PL #</th>
                      <th className="w-12 text-center">Vtx #</th>
                      <th className="text-right">Easting (X)</th>
                      <th className="text-right">Northing (Y)</th>
                      {includeElevation && <th className="text-right">Elev (Z)</th>}
                      {includeSegmentLengths && <th className="text-right">Seg Len (m)</th>}
                      {includeMeta && <th>Layer</th>}
                      {includeMeta && <th>Handle</th>}
                      {includeMeta && <th>Status</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {extractedRows.map((r, i) => (
                      <tr key={`${r.handle}-${r.vertexNo}-${i}`}>
                        <td className="text-center font-mono">{r.polyNo}</td>
                        <td className="text-center font-mono font-bold">V{r.vertexNo}</td>
                        <td className="text-right font-mono">{r.x.toFixed(precision)}</td>
                        <td className="text-right font-mono">{r.y.toFixed(precision)}</td>
                        {includeElevation && <td className="text-right font-mono">{r.z.toFixed(precision)}</td>}
                        {includeSegmentLengths && (
                          <td className="text-right font-mono">{r.segLen === null ? '-' : r.segLen.toFixed(precision)}</td>
                        )}
                        {includeMeta && <td className="font-mono text-[11px]">{r.layer}</td>}
                        {includeMeta && <td className="font-mono text-[11px]">{r.handle}</td>}
                        {includeMeta && <td className="text-[11px]">{r.status}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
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
            onClick={handleExportExcel}
            disabled={extractedRows.length === 0}
            className="ess-btn-green px-4 py-2 rounded-md text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export to Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={extractedRows.length === 0}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold disabled:opacity-50"
          >
            Export CSV
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedIds([])}
            className="ess-btn-red px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear Selection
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
