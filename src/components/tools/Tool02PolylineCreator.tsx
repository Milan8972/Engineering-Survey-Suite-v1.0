import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileCode2,
  FileSpreadsheet,
  Layers,
  Play,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { SAMPLE_POLYLINE_VERTICES } from '../../data/toolsCatalog';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import { CSVExportService, ExcelExportService } from '../../services/autodesk/CentralImportExportService';
import {
  downloadTextFile,
  generateDxfFromEntities,
  nextCadHandle,
} from '../../services/cadService';
import { computePolygonArea, computePolylineLength2D } from '../../services/coordinateMath';
import { SurveySheetBridge } from '../../services/excel';
import { CAD_COLOR_MAP, CadColorName, CadEntity } from '../../types/survey';
import { ActiveProjectBar } from '../ActiveProjectBar';
import { CadCanvas } from '../CadCanvas';
import { SpreadsheetDataConnector } from '../SpreadsheetDataConnector';
import { ToolHeaderBanner } from '../ToolHeaderBanner';

interface PolyVertexRow {
  id: string;
  pointId: string;
  easting: string;
  northing: string;
  elevation: string;
}

const TOOL02_KEY = 'ess_tool02_settings';

export const Tool02PolylineCreator: React.FC = () => {
  const {
    drawing,
    navigate,
    executeSafeDrawingModification,
    addReport,
    notify,
    requestConfirm,
    setCodeModal,
  } = useSuite();

  const [inputMode, setInputMode] = useState<'manual' | 'sheet' | 'cad'>('manual');
  const [coordFormat, setCoordFormat] = useState<'EN' | 'NE'>('EN');
  const [rows, setRows] = useState<PolyVertexRow[]>(() =>
    SAMPLE_POLYLINE_VERTICES.map((v) => ({
      id: v.id,
      pointId: v.pointId,
      easting: v.easting.toFixed(3),
      northing: v.northing.toFixed(3),
      elevation: v.elevation.toFixed(3),
    }))
  );
  const [selectedId, setSelectedId] = useState<string | null>('v1');

  const saved = (() => {
    try {
      const raw = localStorage.getItem(TOOL02_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const [polyType, setPolyType] = useState<'2D' | '3D'>(saved?.polyType || '2D');
  const [closed, setClosed] = useState<boolean>(saved?.closed ?? false);
  const [createVertexPoints, setCreateVertexPoints] = useState<boolean>(saved?.createVertexPoints ?? false);
  const [addPointText, setAddPointText] = useState<boolean>(saved?.addPointText ?? true);
  const [prefix, setPrefix] = useState<string>(saved?.prefix ?? 'P');
  const [textHeight, setTextHeight] = useState<number>(saved?.textHeight ?? 2.0);
  const [textOffset, setTextOffset] = useState<number>(saved?.textOffset ?? 1.0);
  const [layer, setLayer] = useState<string>(saved?.layer || 'SURVEY_PL');
  const [color, setColor] = useState<CadColorName>(saved?.color || 'Yellow');
  const [linetype, setLinetype] = useState<string>(saved?.linetype || 'Continuous');
  const [lineweight, setLineweight] = useState<string>(saved?.lineweight || '0.30 mm');
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);

  const parsed = useMemo(() => {
    const valid: Array<{ id: string; pointId: string; x: number; y: number; z: number }> = [];
    let errors = 0;

    for (const r of rows) {
      const a = parseFloat(r.easting);
      const b = parseFloat(r.northing);
      const z = parseFloat(r.elevation);
      if (!Number.isFinite(a) || !Number.isFinite(b)) {
        errors++;
        continue;
      }
      const x = coordFormat === 'EN' ? a : b;
      const y = coordFormat === 'EN' ? b : a;
      valid.push({ id: r.id, pointId: r.pointId || `P${valid.length + 1}`, x, y, z: Number.isFinite(z) ? z : 0 });
    }

    const length = computePolylineLength2D(valid, closed);
    const segments = valid.length < 2 ? 0 : closed ? valid.length : valid.length - 1;
    const area = closed && valid.length >= 3 ? computePolygonArea(valid) : 0;
    const elevs = valid.map((v) => v.z);
    const minZ = elevs.length ? Math.min(...elevs) : 0;
    const maxZ = elevs.length ? Math.max(...elevs) : 0;

    return { valid, errors, length, segments, area, minZ, maxZ };
  }, [rows, coordFormat, closed]);

  const handleLoadFromSheet = () => {
    const { points, sheetName } = SurveySheetBridge.extractCoordinatePoints(15000);
    if (points.length === 0) {
      notify('warning', 'Data Sheet Empty', 'Enter or paste vertex coordinates in the Integrated Survey Data Sheet first.');
      return;
    }
    setRows(
      points.map((p, idx) => ({
        id: `ss-pv-${Date.now()}-${idx}`,
        pointId: p.pointId || `${prefix}${idx + 1}`,
        easting: p.easting,
        northing: p.northing,
        elevation: p.elevation || '0',
      }))
    );
    setInputMode('sheet');
    AutodeskIntegrationManager.logging.record('SUCCESS', 'IMPORT_EXPORT', 'Tool 02', `Loaded ${points.length} polyline vertices from Data Sheet.`);
    notify('success', 'Vertices Loaded', `Loaded ${points.length} vertices from "${sheetName}".`);
  };

  const handlePasteVertices = (matrix: string[][], hadHeaders: boolean) => {
    const body = hadHeaders ? matrix.slice(1) : matrix;
    if (body.length === 0) return;
    const imported: PolyVertexRow[] = body.map((r, idx) => ({
      id: `paste-pv-${Date.now()}-${idx}`,
      pointId: r[0]?.trim() || `${prefix}${idx + 1}`,
      easting: r[1]?.trim() || '',
      northing: r[2]?.trim() || '',
      elevation: r[3]?.trim() || '0',
    }));
    setRows(imported);
    setInputMode('sheet');
    notify('success', 'Pasted Polyline Vertices', `Loaded ${imported.length} vertices directly from Excel clipboard.`);
  };

  const handlePickFromCad = () => {
    setInputMode('cad');
    const selection = AutodeskIntegrationManager.autocad.selection.selectLightweightPolylines(drawing);
    const poly = selection.supported[0];
    if (!poly || !poly.vertices) {
      notify(
        'warning',
        'No CAD Polyline Found',
        selection.unsupportedSplinesOr3D.length > 0
          ? `Found ${selection.unsupportedSplinesOr3D.length} SPLINE/3D entities, but no supported LWPOLYLINE.`
          : 'The current CAD drawing has no LWPOLYLINE to pick.'
      );
      return;
    }
    const picked: PolyVertexRow[] = poly.vertices.map((v, idx) => ({
      id: `cad-v-${idx}`,
      pointId: `${prefix}${idx + 1}`,
      easting: v.x.toFixed(3),
      northing: v.y.toFixed(3),
      elevation: (v.z ?? 0).toFixed(3),
    }));
    setRows(picked);
    setClosed(Boolean(poly.closed));
    AutodeskIntegrationManager.logging.record('INFO', 'AUTOCAD', 'Tool 02', `Picked ${picked.length} vertices from LWPOLYLINE "${poly.name || poly.layer}".`);
    notify('success', 'Picked from CAD Workspace', `Loaded ${picked.length} vertices from "${poly.name || poly.layer}".`);
  };

  const handleAddRow = () => {
    const last = parsed.valid[parsed.valid.length - 1];
    const nextNum = rows.length + 1;
    const newRow: PolyVertexRow = {
      id: `v-${Date.now()}`,
      pointId: `${prefix}${nextNum}`,
      easting: last ? (last.x + 80).toFixed(3) : '567432.000',
      northing: last ? (last.y + 42).toFixed(3) : '2468012.000',
      elevation: last ? (last.z + 0.18).toFixed(3) : '52.500',
    };
    setRows((prev) => [...prev, newRow]);
    setSelectedId(newRow.id);
  };

  const handleMove = (dir: -1 | 1) => {
    if (!selectedId) return;
    const idx = rows.findIndex((r) => r.id === selectedId);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0 || target >= rows.length) return;
    const copy = [...rows];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setRows(copy);
  };

  const handleDeleteSelected = () => {
    if (!selectedId) return;
    setRows((prev) => prev.filter((r) => r.id !== selectedId));
    setSelectedId(null);
  };

  const buildScr = () =>
    AutodeskIntegrationManager.autocad.polyline.generateScr(
      parsed.valid.map((v) => ({ id: v.pointId, x: v.x, y: v.y, z: v.z })),
      {
        is3D: polyType === '3D',
        closed,
        layer: layer.trim() || 'SURVEY_PL',
        color,
        createVertexPoints,
        addPointText,
        textHeight,
        textOffset,
      }
    );

  const handleCreatePolyline = () => {
    if (parsed.valid.length < 2) {
      notify('error', 'Insufficient Vertices', 'At least 2 valid coordinate vertices are required to create a polyline.');
      return;
    }

    const targetLayer = layer.trim() || 'SURVEY_PL';
    const newEntities = AutodeskIntegrationManager.autocad.polyline.buildPolylineEntities(
      parsed.valid.map((v) => ({ id: v.pointId, x: v.x, y: v.y, z: v.z })),
      {
        layer: targetLayer,
        color,
        closed,
        is3D: polyType === '3D',
        createVertexPoints,
        addPointText,
        textHeight,
        textOffset,
        name: `${targetLayer} (${polyType} ${closed ? 'Closed' : 'Open'})`,
      }
    );
    const scr = buildScr();

    executeSafeDrawingModification(
      {
        operationName: `Create ${polyType} ${closed ? 'Closed' : 'Open'} Polyline`,
        toolSource: 'Tool 02 — AutoCAD Polyline Creator',
        affectedObjectCount: newEntities.length,
        targetLayers: [targetLayer],
        details: [
          `${parsed.valid.length} vertices (${parsed.segments} segments)`,
          `2D Length: ${parsed.length.toFixed(3)} m`,
        ],
        overwriteRisk: false,
      },
      newEntities,
      'tool02-polyline',
      () => {
        addReport({
          toolId: 'tool-02',
          toolName: 'Tool 02 — AutoCAD Polyline Creator',
          title: `Created ${polyType} ${closed ? 'Closed' : 'Open'} Polyline on "${targetLayer}"`,
          summary: `${parsed.valid.length} vertices, ${parsed.segments} segments, Total Length: ${parsed.length.toFixed(3)} m${closed ? `, Area: ${parsed.area.toFixed(3)} m²` : ''}.`,
          recordCount: parsed.valid.length,
          status: parsed.errors > 0 ? 'Warning' : 'Success',
          details: [
            `Layer: ${targetLayer} | Color: ${color} | Linetype: ${linetype} | Lineweight: ${lineweight}`,
            `Elevation Range: ${parsed.minZ.toFixed(3)} m to ${parsed.maxZ.toFixed(3)} m`,
          ],
          outputFile: `${targetLayer}_Polyline.scr`,
        });

        notify('success', 'Polyline Created', `Added ${polyType} polyline (${parsed.length.toFixed(3)} m) to CAD Workspace.`);

        setCodeModal({
          title: 'AutoCAD Polyline Creator — Generated SCR Script',
          subtitle: `${polyType} ${closed ? 'Closed' : 'Open'} Polyline · ${parsed.valid.length} vertices · ${parsed.length.toFixed(3)} m`,
          content: scr,
          fileName: `${targetLayer}_Polyline.scr`,
          language: 'SCR',
        });
      }
    );
  };

  const handleExportDxf = () => {
    if (parsed.valid.length < 2) {
      notify('error', 'Insufficient Vertices', 'At least 2 vertices required.');
      return;
    }
    const entity: CadEntity = {
      id: 'exp-pl',
      handle: nextCadHandle(),
      type: 'LWPOLYLINE',
      layer: layer.trim() || 'SURVEY_PL',
      color,
      closed,
      is3D: polyType === '3D',
      vertices: parsed.valid.map((v) => ({ x: v.x, y: v.y, z: v.z })),
    };
    downloadTextFile(generateDxfFromEntities([entity]), `${layer}_Polyline.dxf`);
    notify('success', 'DXF Exported', `Downloaded "${layer}_Polyline.dxf".`);
  };

  const handleExportCoords = (fmt: 'xlsx' | 'csv') => {
    const headers = ['Sl.', 'Point ID', 'Easting (X)', 'Northing (Y)', 'Elevation (Z)'];
    const data = parsed.valid.map((v, i) => [i + 1, v.pointId, v.x.toFixed(3), v.y.toFixed(3), v.z.toFixed(3)]);
    if (fmt === 'xlsx') {
      ExcelExportService.exportWorkbook(`${layer}_Coordinates.xlsx`, [{ name: 'Polyline_Vertices', headers, rows: data }]);
    } else {
      CSVExportService.exportCsv(`${layer}_Coordinates.csv`, headers, data);
    }
    notify('success', 'Coordinates Exported', `Saved ${data.length} vertices as ${fmt.toUpperCase()}.`);
  };

  const handleSaveSettings = () => {
    localStorage.setItem(
      TOOL02_KEY,
      JSON.stringify({ polyType, closed, createVertexPoints, addPointText, prefix, textHeight, textOffset, layer, color, linetype, lineweight })
    );
    notify('success', 'Settings Saved', 'Tool 02 Polyline Creator preferences saved.');
  };

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      <ToolHeaderBanner toolId="tool-02" variant="highway" />
      <ActiveProjectBar
        toolNumber="02"
        suggestedInputSubfolder="01_Input/Excel"
        suggestedOutputSubfolder="03_Output/DWG"
      />

      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5">
          {/* LEFT COLUMN: Coordinate Input Table */}
          <div className="xl:col-span-5 flex flex-col gap-2.5">
            <div className="ess-panel flex flex-col overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">1. Input Coordinates</div>
              <div className="p-2.5 space-y-2">
                <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-800">
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" checked={inputMode === 'manual'} onChange={() => setInputMode('manual')} />
                    Manual Entry
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" checked={inputMode === 'sheet'} onChange={handleLoadFromSheet} />
                    From Data Sheet
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer">
                    <input type="radio" checked={inputMode === 'cad'} onChange={handlePickFromCad} />
                    Pick from CAD
                  </label>
                </div>
                <SpreadsheetDataConnector
                  compact
                  onLoadFromSheet={handleLoadFromSheet}
                  onPasteMatrix={handlePasteVertices}
                />

                <div className="overflow-auto h-[235px] border border-blue-200 rounded">
                  <table className="ess-grid">
                    <thead>
                      <tr>
                        <th className="w-8 text-center">Sl.</th>
                        <th className="w-16">Point ID</th>
                        <th>{coordFormat === 'EN' ? 'Easting (X)' : 'Northing (Y)'}</th>
                        <th>{coordFormat === 'EN' ? 'Northing (Y)' : 'Easting (X)'}</th>
                        <th className="w-20">Elev (Z)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, i) => (
                        <tr
                          key={r.id}
                          onClick={() => setSelectedId(r.id)}
                          className={selectedId === r.id ? 'ess-row-selected' : ''}
                        >
                          <td className="text-center font-mono text-[11px]">{i + 1}</td>
                          <td>
                            <input
                              type="text"
                              value={r.pointId}
                              onChange={(e) =>
                                setRows((prev) => prev.map((x) => (x.id === r.id ? { ...x, pointId: e.target.value } : x)))
                              }
                              className="w-full bg-transparent outline-none font-mono text-xs"
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              value={r.easting}
                              onChange={(e) =>
                                setRows((prev) => prev.map((x) => (x.id === r.id ? { ...x, easting: e.target.value } : x)))
                              }
                              className="w-full bg-transparent outline-none font-mono text-xs"
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              value={r.northing}
                              onChange={(e) =>
                                setRows((prev) => prev.map((x) => (x.id === r.id ? { ...x, northing: e.target.value } : x)))
                              }
                              className="w-full bg-transparent outline-none font-mono text-xs"
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              value={r.elevation}
                              onChange={(e) =>
                                setRows((prev) => prev.map((x) => (x.id === r.id ? { ...x, elevation: e.target.value } : x)))
                              }
                              className="w-full bg-transparent outline-none font-mono text-xs"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button type="button" onClick={handleAddRow} className="ess-btn-green px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1">
                    <Plus className="w-3.5 h-3.5" /> Add Row
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    disabled={!selectedId}
                    className="ess-btn-red px-2.5 py-1 rounded text-xs font-semibold flex items-center gap-1 disabled:opacity-45"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(-1)}
                    disabled={!selectedId}
                    title="Move Vertex Up"
                    className="ess-btn-white px-2 py-1 rounded text-xs font-semibold flex items-center gap-0.5 disabled:opacity-45"
                  >
                    <ArrowUp className="w-3.5 h-3.5" /> Up
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(1)}
                    disabled={!selectedId}
                    title="Move Vertex Down"
                    className="ess-btn-white px-2 py-1 rounded text-xs font-semibold flex items-center gap-0.5 disabled:opacity-45"
                  >
                    <ArrowDown className="w-3.5 h-3.5" /> Down
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      requestConfirm({
                        title: 'Clear All Vertices?',
                        message: 'Remove all polyline vertices from the table?',
                        confirmLabel: 'Clear All',
                        variant: 'danger',
                        onConfirm: () => setRows([]),
                      })
                    }
                    className="ess-btn-white px-2 py-1 rounded text-xs font-semibold"
                  >
                    Clear All
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportCoords('xlsx')}
                    className="ess-btn-white px-2 py-1 rounded text-xs font-semibold flex items-center gap-1"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" /> Export
                  </button>
                </div>
              </div>
            </div>

            {/* Validation */}
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">2. Data Validation</div>
              <div className="p-2.5 flex items-center gap-2 text-xs">
                <CheckCircle2 className={`w-5 h-5 shrink-0 ${parsed.errors === 0 ? 'text-emerald-600' : 'text-amber-500'}`} />
                <span className="font-medium text-slate-800">
                  {parsed.errors === 0
                    ? `${parsed.valid.length} points loaded. No errors found.`
                    : `${parsed.valid.length} valid, ${parsed.errors} invalid coordinate row(s).`}
                </span>
              </div>
            </div>
          </div>

          {/* MIDDLE COLUMN: Polyline & Layer Settings + Collapsible Advanced Settings */}
          <div className="xl:col-span-3 flex flex-col gap-2.5">
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" /> 3. Polyline &amp; Layer Settings
              </div>
              <div className="p-3 space-y-2.5 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">Polyline Type</label>
                  <select
                    value={polyType}
                    onChange={(e) => setPolyType(e.target.value as '2D' | '3D')}
                    className="ess-input w-full text-xs"
                  >
                    <option value="2D">2D Polyline (LWPOLYLINE)</option>
                    <option value="3D">3D Polyline (3DPOLY with Z)</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={closed} onChange={(e) => setClosed(e.target.checked)} />
                  <span className="font-medium text-slate-800">Close Polyline (Make Closed)</span>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-0.5">Layer</label>
                    <input
                      type="text"
                      value={layer}
                      onChange={(e) => setLayer(e.target.value)}
                      className="ess-input w-full text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-0.5">Color</label>
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-4 h-4 rounded border border-slate-500 shrink-0"
                        style={{ backgroundColor: CAD_COLOR_MAP[color].hex }}
                      />
                      <select
                        value={color}
                        onChange={(e) => setColor(e.target.value as CadColorName)}
                        className="ess-input w-full text-xs"
                      >
                        {(Object.keys(CAD_COLOR_MAP) as CadColorName[]).map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="ess-panel">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="ess-panel-header w-full px-3 py-1.5 text-xs font-bold flex items-center justify-between"
              >
                <span>Advanced Settings</span>
                {showAdvanced ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>

              {showAdvanced && (
                <div className="p-3 space-y-2.5 text-xs text-slate-800">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-700 mb-1">Coordinate Input Format</div>
                    <div className="space-y-1">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="radio" checked={coordFormat === 'EN'} onChange={() => setCoordFormat('EN')} />
                        Easting, Northing (X, Y)
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input type="radio" checked={coordFormat === 'NE'} onChange={() => setCoordFormat('NE')} />
                        Northing, Easting (Y, X)
                      </label>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200 space-y-1.5">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={createVertexPoints}
                        onChange={(e) => setCreateVertexPoints(e.target.checked)}
                      />
                      <span className="font-medium">Create Vertex Points (POINT)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={addPointText} onChange={(e) => setAddPointText(e.target.checked)} />
                      <span className="font-medium">Add Point ID as Text</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">Point ID Prefix</label>
                      <input
                        type="text"
                        value={prefix}
                        onChange={(e) => setPrefix(e.target.value)}
                        className="ess-input w-full text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700">Text Height</label>
                      <input
                        type="number"
                        step="0.25"
                        value={textHeight}
                        onChange={(e) => setTextHeight(parseFloat(e.target.value) || 2)}
                        className="ess-input w-full text-xs font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">Text Offset (m)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={textOffset}
                      onChange={(e) => setTextOffset(parseFloat(e.target.value) || 1)}
                      className="ess-input w-full text-xs font-mono"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Linetype</label>
                      <select value={linetype} onChange={(e) => setLinetype(e.target.value)} className="ess-input w-full text-xs">
                        <option value="Continuous">Continuous</option>
                        <option value="Dashed">Dashed</option>
                        <option value="Center">Center</option>
                        <option value="Hidden">Hidden</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">Lineweight</label>
                      <select value={lineweight} onChange={(e) => setLineweight(e.target.value)} className="ess-input w-full text-xs">
                        <option value="0.18 mm">0.18 mm</option>
                        <option value="0.25 mm">0.25 mm</option>
                        <option value="0.30 mm">0.30 mm</option>
                        <option value="0.50 mm">0.50 mm</option>
                        <option value="0.70 mm">0.70 mm</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: Preview + Result Summary */}
          <div className="xl:col-span-4 flex flex-col gap-2.5">
            <CadCanvas
              title="5. Preview (Polyline)"
              polylines={
                parsed.valid.length >= 2
                  ? [
                      {
                        points: parsed.valid,
                        color,
                        closed,
                        dashed: linetype !== 'Continuous',
                        strokeWidth: 2.5,
                        showVertices: true,
                        vertexLabels: addPointText ? parsed.valid.map((v) => v.pointId) : undefined,
                        fillOpacity: closed ? 0.14 : 0,
                      },
                    ]
                  : []
              }
              heightClass="h-[255px]"
            />

            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">6. Result Summary</div>
              <div className="p-3 space-y-1.5 text-xs">
                <div className="flex justify-between border-b border-blue-100 pb-1">
                  <span className="text-slate-600 font-medium">No. of Points :</span>
                  <span className="font-mono font-bold text-slate-900">{parsed.valid.length}</span>
                </div>
                <div className="flex justify-between border-b border-blue-100 pb-1">
                  <span className="text-slate-600 font-medium">No. of Segments :</span>
                  <span className="font-mono font-bold text-slate-900">{parsed.segments}</span>
                </div>
                <div className="flex justify-between border-b border-blue-100 pb-1">
                  <span className="text-slate-600 font-medium">Polyline Length (2D) :</span>
                  <span className="font-mono font-bold text-blue-800">{parsed.length.toFixed(3)} m</span>
                </div>
                <div className="flex justify-between border-b border-blue-100 pb-1">
                  <span className="text-slate-600 font-medium">Enclosed Area :</span>
                  <span className="font-mono font-bold text-slate-900">
                    {closed ? `${parsed.area.toFixed(3)} m²` : '— (Open Polyline)'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600 font-medium">Elevation (Min / Max) :</span>
                  <span className="font-mono font-bold text-slate-900">
                    {parsed.minZ.toFixed(3)} m / {parsed.maxZ.toFixed(3)} m
                  </span>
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
            onClick={handleCreatePolyline}
            disabled={parsed.valid.length < 2}
            className="ess-btn-green px-4 py-2 rounded-md text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 fill-white" />
            Create Polyline in AutoCAD (SCR)
          </button>
          <button
            type="button"
            onClick={handleExportDxf}
            disabled={parsed.valid.length < 2}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export DXF
          </button>
          <button
            type="button"
            onClick={() =>
              setCodeModal({
                title: 'AutoCAD Polyline Creator — SCR Preview',
                subtitle: `${polyType} Polyline (${parsed.valid.length} vertices)`,
                content: buildScr(),
                fileName: `${layer}_Polyline.scr`,
                language: 'SCR',
              })
            }
            disabled={parsed.valid.length < 2}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            Preview SCR
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExportCoords('csv')}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={handleSaveSettings}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            Save Settings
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
