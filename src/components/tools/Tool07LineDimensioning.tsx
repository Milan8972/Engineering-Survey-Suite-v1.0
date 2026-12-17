import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Download,
  FileCode2,
  FileSpreadsheet,
  Play,
  Plus,
  Ruler,
  Trash2,
  X,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import { ExcelExportService } from '../../services/autodesk/CentralImportExportService';
import {
  downloadTextFile,
  generateDxfFromEntities,
  nextCadHandle,
} from '../../services/cadService';
import { computeLineDimension } from '../../services/coordinateMath';
import { CAD_COLOR_MAP, CadColorName, CadEntity } from '../../types/survey';
import { CadCanvas, CadPreviewLine } from '../CadCanvas';
import { ActiveProjectBar } from '../ActiveProjectBar';
import { ToolHeaderBanner } from '../ToolHeaderBanner';

/**
 * TOOL 07 – AutoCAD Automatic Line Dimensioning
 * Initial Supported Scope: Straight LINE entities ONLY.
 */
export const Tool07LineDimensioning: React.FC = () => {
  const { drawing, settings, navigate, executeSafeDrawingModification, addReport, notify, setCodeModal } = useSuite();

  const { supported: cadLines, excludedCount: nonLineCount } = useMemo(
    () => AutodeskIntegrationManager.autocad.selection.selectStraightLines(drawing),
    [drawing]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() => cadLines.map((l) => l.id));
  const [layerFilter, setLayerFilter] = useState<string>('ALL');

  const [dimStyle, setDimStyle] = useState<string>('Standard');
  const [textHeight, setTextHeight] = useState<number>(settings.defaultTextHeight);
  const [offsetDistance, setOffsetDistance] = useState<number>(4.5);
  const [dimLayer, setDimLayer] = useState<string>('DIMENSION');
  const [dimColor, setDimColor] = useState<CadColorName>('Cyan');
  const [decimals, setDecimals] = useState<number>(settings.defaultPrecision);

  const [manualX1, setManualX1] = useState('625600.000');
  const [manualY1, setManualY1] = useState('2578430.000');
  const [manualX2, setManualX2] = useState('625665.000');
  const [manualY2, setManualY2] = useState('2578452.000');
  const [showManualLine, setShowManualLine] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const availableLayers = useMemo(
    () => Array.from(new Set(cadLines.map((l) => l.layer))),
    [cadLines]
  );

  const filteredLines = useMemo(
    () => (layerFilter === 'ALL' ? cadLines : cadLines.filter((l) => l.layer === layerFilter)),
    [cadLines, layerFilter]
  );

  const dimensions = useMemo(() => {
    const active = filteredLines.filter((l) => selectedIds.includes(l.id));
    return active.map((l) =>
      computeLineDimension(l.id, l.handle, l.layer, l.x1!, l.y1!, l.x2!, l.y2!, offsetDistance)
    );
  }, [filteredLines, selectedIds, offsetDistance]);

  const toggleLine = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleAddManualLine = () => {
    const x1 = parseFloat(manualX1);
    const y1 = parseFloat(manualY1);
    const x2 = parseFloat(manualX2);
    const y2 = parseFloat(manualY2);
    if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) {
      notify('error', 'Invalid Line Coordinates', 'Enter numeric X1, Y1, X2, Y2 coordinates.');
      return;
    }
    if (Math.hypot(x2 - x1, y2 - y1) < 1e-6) {
      notify('error', 'Zero-Length Line', 'Start and end points cannot be identical.');
      return;
    }
    const id = `manual-ln-${Date.now()}`;
    const ent: CadEntity = {
      id,
      handle: nextCadHandle(),
      type: 'LINE',
      layer: 'MANUAL_LINE',
      color: 'White',
      x1,
      y1,
      z1: 0,
      x2,
      y2,
      z2: 0,
    };
    executeSafeDrawingModification(
      {
        operationName: 'Add Straight LINE Entity',
        toolSource: 'Tool 07 — Automatic Line Dimensioning',
        affectedObjectCount: 1,
        targetLayers: ['MANUAL_LINE'],
        details: [`Line length: ${Math.hypot(x2 - x1, y2 - y1).toFixed(3)} m`],
        overwriteRisk: false,
      },
      [ent],
      'tool07-manual-line',
      () => {
        setSelectedIds((prev) => [...prev, id]);
        notify('success', 'LINE Entity Added', `Added straight LINE (${Math.hypot(x2 - x1, y2 - y1).toFixed(3)} m) to workspace.`);
      }
    );
  };

  const buildScr = () =>
    AutodeskIntegrationManager.autocad.dimension.generateScr(dimensions, {
      layer: dimLayer.trim() || 'DIMENSION',
      color: dimColor,
      textHeight,
      dimStyle,
    });

  const handleCreateDimensions = () => {
    if (dimensions.length === 0) {
      notify('error', 'No Lines Selected', 'Select at least one straight LINE entity.');
      return;
    }

    const targetLayer = dimLayer.trim() || 'DIMENSION';
    const ents = AutodeskIntegrationManager.autocad.dimension.buildDimensionVisualEntities(dimensions, {
      layer: targetLayer,
      color: dimColor,
      textHeight,
      decimals,
    });
    const scr = buildScr();

    executeSafeDrawingModification(
      {
        operationName: `Dimension ${dimensions.length} Straight LINE(s)`,
        toolSource: 'Tool 07 — Automatic Line Dimensioning',
        affectedObjectCount: ents.length,
        targetLayers: [targetLayer],
        details: [
          `Straight LINE entities: ${dimensions.length}`,
          `Style: ${dimStyle}, Offset: ${offsetDistance} m`,
        ],
        overwriteRisk: false,
      },
      ents,
      'tool07-dimensions',
      () => {
        addReport({
          toolId: 'tool-07',
          toolName: 'Tool 07 — Automatic Line Dimensioning',
          title: `Created ${dimensions.length} Aligned Dimensions on Layer "${targetLayer}"`,
          summary: `Straight LINE entities only. Offset: ${offsetDistance} m | Style: ${dimStyle}.`,
          recordCount: dimensions.length,
          status: 'Success',
          details: [
            `Total dimensioned length: ${dimensions.reduce((a, b) => a + b.length, 0).toFixed(decimals)} m`,
            `Excluded non-LINE entities in drawing: ${nonLineCount}`,
          ],
          outputFile: `${targetLayer}_Dimensions.scr`,
        });

        notify('success', 'Dimensions Created', `Generated ${dimensions.length} aligned dimensions (SCR ready).`);
        setCodeModal({
          title: 'Automatic Line Dimensioning — AutoCAD SCR Script',
          subtitle: `${dimensions.length} straight LINE entities dimensioned on layer "${targetLayer}"`,
          content: scr,
          fileName: `${targetLayer}_Dimensions.scr`,
          language: 'SCR',
        });
      }
    );
  };

  const handleExportDxf = () => {
    if (dimensions.length === 0) return;
    const ents: CadEntity[] = [];
    for (const d of dimensions) {
      ents.push(
        {
          id: `orig-${d.handle}`,
          handle: d.handle,
          type: 'LINE',
          layer: d.layer,
          color: 'White',
          x1: d.x1,
          y1: d.y1,
          x2: d.x2,
          y2: d.y2,
        },
        {
          id: `dim-${d.handle}`,
          handle: nextCadHandle(),
          type: 'LINE',
          layer: dimLayer,
          color: dimColor,
          x1: d.dimX1,
          y1: d.dimY1,
          x2: d.dimX2,
          y2: d.dimY2,
        },
        {
          id: `txt-${d.handle}`,
          handle: nextCadHandle(),
          type: 'TEXT',
          layer: dimLayer,
          color: 'Yellow',
          x: d.midX,
          y: d.midY,
          text: `${d.length.toFixed(decimals)} m`,
          textHeight,
          rotation: d.angleDeg,
        }
      );
    }
    downloadTextFile(generateDxfFromEntities(ents), `${dimLayer}_Dimensions.dxf`);
    notify('success', 'DXF Exported', `Downloaded "${dimLayer}_Dimensions.dxf".`);
  };

  const handleExportExcel = () => {
    if (dimensions.length === 0) {
      notify('error', 'No Dimensions', 'Select straight LINE entities first.');
      return;
    }
    ExcelExportService.exportWorkbook('Line_Dimensions_Schedule.xlsx', [
      {
        name: 'Line_Dimensions',
        headers: ['#', 'Handle', 'Source Layer', 'Start X1 (m)', 'Start Y1 (m)', 'End X2 (m)', 'End Y2 (m)', 'Aligned Length (m)', 'Offset (m)', 'Dim Layer'],
        rows: dimensions.map((d, i) => [
          i + 1,
          d.handle,
          d.layer,
          d.x1.toFixed(decimals),
          d.y1.toFixed(decimals),
          d.x2.toFixed(decimals),
          d.y2.toFixed(decimals),
          d.length.toFixed(decimals),
          offsetDistance.toFixed(2),
          dimLayer,
        ]),
      },
    ]);
    notify('success', 'Excel Exported', 'Saved "Line_Dimensions_Schedule.xlsx".');
  };

  // Build preview lines (base LINE + 2 extension lines + offset aligned dimension line with label)
  const previewLines: CadPreviewLine[] = useMemo(() => {
    const out: CadPreviewLine[] = [];
    for (const d of dimensions) {
      // Base straight line
      out.push({ x1: d.x1, y1: d.y1, x2: d.x2, y2: d.y2, color: 'White', strokeWidth: 2.2 });
      // Extension lines
      out.push({ x1: d.x1, y1: d.y1, x2: d.dimX1, y2: d.dimY1, color: 'Blue', dashed: true, strokeWidth: 1 });
      out.push({ x1: d.x2, y1: d.y2, x2: d.dimX2, y2: d.dimY2, color: 'Blue', dashed: true, strokeWidth: 1 });
      // Dimension line
      out.push({
        x1: d.dimX1,
        y1: d.dimY1,
        x2: d.dimX2,
        y2: d.dimY2,
        color: dimColor,
        strokeWidth: 1.7,
        arrowHeads: true,
        label: `${d.length.toFixed(decimals)} m`,
      });
    }
    return out;
  }, [dimensions, dimColor, decimals]);

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      <ToolHeaderBanner toolId="tool-07" variant="highway" />
      <ActiveProjectBar
        toolNumber="07"
        suggestedInputSubfolder="01_Input/DXF"
        suggestedOutputSubfolder="03_Output/DXF"
        onApplyProjectContext={(proj) => {
          setDecimals(proj.coordinatePrecision);
          notify('info', 'Project Precision Applied', `Dimension precision set to ${proj.coordinatePrecision} decimals from "${proj.projectName}".`);
        }}
      />

      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5">
          {/* LEFT 5 COLS: Select Straight LINE Entities + Settings */}
          <div className="xl:col-span-5 flex flex-col gap-2.5">
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between">
                <span className="text-xs font-bold">1. Select Straight LINE Entities</span>
                <span className="text-[11px] font-mono text-sky-200">{dimensions.length} selected</span>
              </div>
              <div className="p-3 space-y-2 text-xs">
                <div className="p-2 rounded bg-amber-50 border border-amber-300 text-[11px] text-amber-950 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>Supported Scope: Straight LINE entities only.</strong> {nonLineCount} non-LINE entities in{' '}
                    <span className="font-mono">{drawing.fileName}</span> (polylines/points/splines) are intentionally excluded.
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <select
                    value={layerFilter}
                    onChange={(e) => setLayerFilter(e.target.value)}
                    className="ess-input flex-1 text-xs"
                  >
                    <option value="ALL">All LINE Layers ({cadLines.length} lines)</option>
                    {availableLayers.map((l) => (
                      <option key={l} value={l}>
                        Layer: {l}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => setSelectedIds(filteredLines.map((l) => l.id))}
                    className="ess-btn-white px-2 py-1 rounded text-xs font-semibold"
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="ess-btn-white px-2 py-1 rounded text-xs font-semibold"
                  >
                    None
                  </button>
                </div>

                <div className="max-h-[155px] overflow-auto border border-blue-200 rounded">
                  <table className="ess-grid">
                    <thead>
                      <tr>
                        <th className="w-8 text-center">Sel</th>
                        <th>Handle</th>
                        <th>Layer</th>
                        <th className="text-right">Length (m)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLines.map((ln) => {
                        const len = Math.hypot((ln.x2 ?? 0) - (ln.x1 ?? 0), (ln.y2 ?? 0) - (ln.y1 ?? 0));
                        const checked = selectedIds.includes(ln.id);
                        return (
                          <tr key={ln.id} onClick={() => toggleLine(ln.id)} className="cursor-pointer">
                            <td className="text-center">
                              <input type="checkbox" checked={checked} onChange={() => {}} />
                            </td>
                            <td className="font-mono font-semibold">{ln.handle}</td>
                            <td className="font-mono text-[11px]">{ln.layer}</td>
                            <td className="text-right font-mono font-bold">{len.toFixed(decimals)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Add Manual Straight LINE (Collapsible) */}
                <div className="pt-1 border-t border-blue-200">
                  <button
                    type="button"
                    onClick={() => setShowManualLine((v) => !v)}
                    className="flex items-center gap-1 text-[11px] font-semibold text-blue-800 hover:underline"
                  >
                    {showManualLine ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    Add Manual Straight LINE
                  </button>
                  {showManualLine && (
                    <div className="mt-2 space-y-1.5">
                      <div className="grid grid-cols-4 gap-1.5">
                        <input type="text" value={manualX1} onChange={(e) => setManualX1(e.target.value)} placeholder="X1" className="ess-input font-mono text-[11px]" />
                        <input type="text" value={manualY1} onChange={(e) => setManualY1(e.target.value)} placeholder="Y1" className="ess-input font-mono text-[11px]" />
                        <input type="text" value={manualX2} onChange={(e) => setManualX2(e.target.value)} placeholder="X2" className="ess-input font-mono text-[11px]" />
                        <input type="text" value={manualY2} onChange={(e) => setManualY2(e.target.value)} placeholder="Y2" className="ess-input font-mono text-[11px]" />
                      </div>
                      <button
                        type="button"
                        onClick={handleAddManualLine}
                        className="ess-btn-blue w-full py-1 rounded text-xs font-semibold flex items-center justify-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Straight LINE
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold flex items-center gap-1.5">
                <Ruler className="w-3.5 h-3.5" /> 2. Dimension Settings
              </div>
              <div className="p-3 space-y-2.5 text-xs">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">Dimension Layer</label>
                    <input type="text" value={dimLayer} onChange={(e) => setDimLayer(e.target.value)} className="ess-input w-full font-mono text-xs" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">Offset (m)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={offsetDistance}
                      onChange={(e) => setOffsetDistance(parseFloat(e.target.value) || 0)}
                      className="ess-input w-full font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">Color</label>
                    <select value={dimColor} onChange={(e) => setDimColor(e.target.value as CadColorName)} className="ess-input w-full text-xs">
                      {(Object.keys(CAD_COLOR_MAP) as CadColorName[]).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="pt-1 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="flex items-center gap-1 text-[11px] font-semibold text-blue-800 hover:underline"
                  >
                    {showAdvanced ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    Advanced Settings
                  </button>
                  {showAdvanced && (
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">Dim Style</label>
                        <select value={dimStyle} onChange={(e) => setDimStyle(e.target.value)} className="ess-input w-full text-xs">
                          <option value="Standard">Standard</option>
                          <option value="ISO-25">ISO-25</option>
                          <option value="Annotative">Annotative</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">Text Height</label>
                        <input
                          type="number"
                          step="0.25"
                          min="0.2"
                          value={textHeight}
                          onChange={(e) => setTextHeight(parseFloat(e.target.value) || 2.5)}
                          className="ess-input w-full font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">Decimals</label>
                        <select value={decimals} onChange={(e) => setDecimals(parseInt(e.target.value, 10))} className="ess-input w-full font-mono text-xs">
                          {[1, 2, 3, 4].map((d) => (
                            <option key={d} value={d}>
                              {d}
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

          {/* RIGHT 7 COLS: Dimension Preview + Results */}
          <div className="xl:col-span-7 flex flex-col gap-2.5">
            <CadCanvas
              title="Dimension Preview (AutoCAD Aligned Dimensions)"
              lines={previewLines}
              heightClass="h-[265px]"
              emptyMessage="Select one or more straight LINE entities to preview aligned dimensions."
            />

            <div className="ess-panel flex flex-col overflow-hidden">
              <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between">
                <span className="text-xs font-bold">Calculated Aligned Dimensions ({dimensions.length})</span>
                <span className="text-[11px] font-mono text-amber-200">
                  Total Length: {dimensions.reduce((a, b) => a + b.length, 0).toFixed(decimals)} m
                </span>
              </div>
              <div className="overflow-auto h-[210px]">
                <table className="ess-grid">
                  <thead>
                    <tr>
                      <th className="w-8 text-center">#</th>
                      <th>Handle</th>
                      <th>Layer</th>
                      <th className="text-right">Start (X1, Y1)</th>
                      <th className="text-right">End (X2, Y2)</th>
                      <th className="text-right">Length (m)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dimensions.map((d, i) => (
                      <tr key={d.id}>
                        <td className="text-center font-mono text-[11px]">{i + 1}</td>
                        <td className="font-mono font-semibold">{d.handle}</td>
                        <td className="font-mono text-[11px]">{d.layer}</td>
                        <td className="text-right font-mono text-[11px]">
                          {d.x1.toFixed(2)}, {d.y1.toFixed(2)}
                        </td>
                        <td className="text-right font-mono text-[11px]">
                          {d.x2.toFixed(2)}, {d.y2.toFixed(2)}
                        </td>
                        <td className="text-right font-mono font-bold text-blue-900">{d.length.toFixed(decimals)}</td>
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
            onClick={handleCreateDimensions}
            disabled={dimensions.length === 0}
            className="ess-btn-green px-4 py-2 rounded-md text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 fill-white" />
            Create Dimensions (SCR)
          </button>
          <button
            type="button"
            onClick={handleExportDxf}
            disabled={dimensions.length === 0}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export DXF
          </button>
          <button
            type="button"
            onClick={() =>
              setCodeModal({
                title: 'Automatic Line Dimensioning — SCR Preview',
                subtitle: `${dimensions.length} aligned dimensions`,
                content: buildScr(),
                fileName: `${dimLayer}_Dimensions.scr`,
                language: 'SCR',
              })
            }
            disabled={dimensions.length === 0}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            Preview SCR
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => setSelectedIds([])}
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
