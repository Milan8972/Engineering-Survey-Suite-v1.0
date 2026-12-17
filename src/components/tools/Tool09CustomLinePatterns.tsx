import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Download,
  EyeOff,
  FileCode2,
  Play,
  Save,
  X,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import {
  downloadTextFile,
  generateDxfFromEntities,
} from '../../services/cadService';
import {
  CustomPatternType,
  generatePatternAlongPolyline,
} from '../../services/coordinateMath';
import { CAD_COLOR_MAP, CadColorName, CadEntity } from '../../types/survey';
import {
  CadCanvas,
  CadPreviewCircle,
  CadPreviewLine,
  CadPreviewPolyline,
  CadPreviewText,
} from '../CadCanvas';
import { ActiveProjectBar } from '../ActiveProjectBar';
import { ToolHeaderBanner } from '../ToolHeaderBanner';

const ALL_PATTERNS: CustomPatternType[] = [
  'Zigzag',
  'Circle Markers',
  'Square Markers',
  'GAS Text',
  'HV Text',
  'Perpendicular Ticks',
];

export const Tool09CustomLinePatterns: React.FC = () => {
  const { drawing, navigate, executeSafeDrawingModification, addReport, notify, setCodeModal } = useSuite();

  const polylines = useMemo(
    () => AutodeskIntegrationManager.autocad.selection.selectLightweightPolylines(drawing).supported,
    [drawing]
  );

  const [selectedPolyId, setSelectedPolyId] = useState<string>(() => polylines[0]?.id || '');
  const [patternType, setPatternType] = useState<CustomPatternType>('Zigzag');
  const [spacing, setSpacing] = useState<number>(35);
  const [patternSize, setPatternSize] = useState<number>(12);
  const [lineWidth, setLineWidth] = useState<number>(0.35);
  const [layer, setLayer] = useState<string>('PATTERN_LINE');
  const [color, setColor] = useState<CadColorName>('Yellow');
  const [startDistance, setStartDistance] = useState<number>(0);
  const [lateralOffset, setLateralOffset] = useState<number>(0);
  const [direction, setDirection] = useState<'Forward' | 'Reverse'>('Forward');
  const [showPreview, setShowPreview] = useState<boolean>(true);
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);

  const activePoly = polylines.find((p) => p.id === selectedPolyId) || polylines[0];

  const patternGeom = useMemo(() => {
    if (!activePoly?.vertices) {
      return { lines: [], circles: [], squares: [], texts: [], elementCount: 0, polylineLength: 0 };
    }
    return generatePatternAlongPolyline(
      activePoly.vertices,
      patternType,
      spacing,
      patternSize,
      startDistance,
      lateralOffset,
      direction,
      Boolean(activePoly.closed)
    );
  }, [activePoly, patternType, spacing, patternSize, startDistance, lateralOffset, direction]);

  const buildScr = () =>
    AutodeskIntegrationManager.autocad.polyline.generatePatternScr(patternGeom, {
      patternName: patternType,
      layer: layer.trim() || 'PATTERN_LINE',
      color,
    });

  const buildPatternCadEntities = (): CadEntity[] =>
    AutodeskIntegrationManager.autocad.creation.buildPatternEntities(patternGeom, {
      layer: layer.trim() || 'PATTERN_LINE',
      color,
      patternName: patternType,
    });

  const handleCreatePattern = () => {
    if (!activePoly || patternGeom.elementCount === 0) {
      notify('error', 'No Pattern Generated', 'Select a polyline and verify spacing/size values.');
      return;
    }

    const targetLayer = layer.trim() || 'PATTERN_LINE';
    const ents = buildPatternCadEntities();
    const scr = buildScr();

    executeSafeDrawingModification(
      {
        operationName: `Create "${patternType}" Line Pattern`,
        toolSource: 'Tool 09 — Custom Line Patterns Along Polyline',
        affectedObjectCount: ents.length,
        targetLayers: [targetLayer],
        details: [
          `Base Polyline: ${activePoly.name || activePoly.layer}`,
          `Spacing: ${spacing} m, Size: ${patternSize} m, Direction: ${direction}`,
        ],
        overwriteRisk: false,
      },
      ents,
      'tool09-pattern',
      () => {
        addReport({
          toolId: 'tool-09',
          toolName: 'Tool 09 — Custom Line Patterns Along Polyline',
          title: `Applied "${patternType}" Pattern along ${activePoly.name || activePoly.layer}`,
          summary: `Generated ${patternGeom.elementCount} pattern elements | Spacing: ${spacing} m | Size: ${patternSize} m | Offset: ${lateralOffset} m.`,
          recordCount: patternGeom.elementCount,
          status: 'Success',
          details: [`Layer: ${targetLayer} (${color}) | Direction: ${direction} | Start Distance: ${startDistance} m`],
          outputFile: `${targetLayer}_${patternType.replace(/\s+/g, '_')}.scr`,
        });

        notify('success', 'Pattern Created', `Added ${ents.length} CAD entities (${patternType}) to workspace.`);
        setCodeModal({
          title: `Custom Line Pattern (${patternType}) — AutoCAD SCR`,
          subtitle: `${patternGeom.elementCount} elements on layer "${targetLayer}"`,
          content: scr,
          fileName: `${targetLayer}_${patternType.replace(/\s+/g, '_')}.scr`,
          language: 'SCR',
        });
      }
    );
  };

  const handleExportSettings = () => {
    const cfg = {
      tool: 'Tool 09 - Custom Line Patterns Along Polyline',
      patternType,
      spacing,
      patternSize,
      lineWidth,
      layer,
      color,
      startDistance,
      lateralOffset,
      direction,
      exportedAt: new Date().toISOString(),
    };
    downloadTextFile(JSON.stringify(cfg, null, 2), `PatternSettings_${patternType.replace(/\s+/g, '_')}.json`, 'application/json');
    notify('success', 'Pattern Settings Exported', 'Downloaded pattern configuration JSON.');
  };

  // Assemble CAD Canvas visual layers
  const previewPolys: CadPreviewPolyline[] = [];
  if (activePoly?.vertices) {
    previewPolys.push({
      points: activePoly.vertices,
      color: 'White',
      closed: Boolean(activePoly.closed),
      dashed: patternType === 'Zigzag' || patternType === 'GAS Text' || patternType === 'HV Text',
      strokeWidth: 1.5,
    });
  }
  if (showPreview && patternGeom.zigzagPolyline && patternGeom.zigzagPolyline.length >= 2) {
    previewPolys.push({
      points: patternGeom.zigzagPolyline,
      color,
      strokeWidth: 2.2,
    });
  }
  if (showPreview && patternGeom.squares.length > 0) {
    patternGeom.squares.forEach((sq) => {
      previewPolys.push({ points: sq.corners, color, closed: true, strokeWidth: 1.8 });
    });
  }

  const previewLines: CadPreviewLine[] = showPreview
    ? patternGeom.lines.map((l) => ({ ...l, color, strokeWidth: 2 }))
    : [];

  const previewCircles: CadPreviewCircle[] = showPreview
    ? patternGeom.circles.map((c) => ({ ...c, color }))
    : [];

  const previewTexts: CadPreviewText[] = showPreview
    ? patternGeom.texts.map((t) => ({
        x: t.x,
        y: t.y,
        text: t.text,
        color,
        angleDeg: t.angleDeg,
        fontSizePx: 11,
      }))
    : [];

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      <ToolHeaderBanner toolId="tool-09" variant="highway" />
      <ActiveProjectBar
        toolNumber="09"
        suggestedInputSubfolder="01_Input/DXF"
        suggestedOutputSubfolder="03_Output/DXF"
      />

      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5">
          {/* LEFT 5 COLS: Polyline & Pattern Controls */}
          <div className="xl:col-span-5 flex flex-col gap-2.5">
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">1. Select Lightweight 2D Polyline</div>
              <div className="p-3 space-y-2 text-xs">
                <select
                  value={selectedPolyId}
                  onChange={(e) => setSelectedPolyId(e.target.value)}
                  className="ess-input w-full text-xs"
                >
                  {polylines.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name || p.layer} ({p.vertices?.length} vertices)
                    </option>
                  ))}
                </select>
                {activePoly && (
                  <div className="flex justify-between text-[11px] font-mono text-slate-700 bg-blue-50 px-2.5 py-1.5 rounded border border-blue-200">
                    <span>Layer: {activePoly.layer}</span>
                    <span>Length: {patternGeom.polylineLength.toFixed(2)} m</span>
                  </div>
                )}
              </div>
            </div>

            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">2. Select Pattern Type (6 Engineering Patterns)</div>
              <div className="p-3 grid grid-cols-2 gap-2 text-xs">
                {ALL_PATTERNS.map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    onClick={() => {
                      setPatternType(pt);
                      setShowPreview(true);
                    }}
                    className={`px-3 py-2 rounded-md border font-bold text-left transition-colors ${
                      patternType === pt
                        ? 'bg-[#1a73e8] text-white border-[#0c489e] shadow-sm'
                        : 'bg-white text-slate-800 border-blue-200 hover:bg-blue-50'
                    }`}
                  >
                    {pt}
                  </button>
                ))}
              </div>
            </div>

            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">3. Pattern Geometry &amp; Layer Settings</div>
              <div className="p-3 space-y-2.5 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">Spacing (m)</label>
                    <input
                      type="number"
                      min="2"
                      step="5"
                      value={spacing}
                      onChange={(e) => setSpacing(Math.max(1, parseFloat(e.target.value) || 20))}
                      className="ess-input w-full font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">Pattern Size (m)</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={patternSize}
                      onChange={(e) => setPatternSize(Math.max(0.5, parseFloat(e.target.value) || 8))}
                      className="ess-input w-full font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">Target Layer</label>
                    <input type="text" value={layer} onChange={(e) => setLayer(e.target.value)} className="ess-input w-full font-mono text-xs" />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700">Color</label>
                    <select value={color} onChange={(e) => setColor(e.target.value as CadColorName)} className="ess-input w-full text-xs">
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
                    Advanced Pattern Options
                  </button>

                  {showAdvanced && (
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">Start Distance (m)</label>
                        <input
                          type="number"
                          min="0"
                          step="5"
                          value={startDistance}
                          onChange={(e) => setStartDistance(Math.max(0, parseFloat(e.target.value) || 0))}
                          className="ess-input w-full font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">Lateral Offset (m)</label>
                        <input
                          type="number"
                          step="1"
                          value={lateralOffset}
                          onChange={(e) => setLateralOffset(parseFloat(e.target.value) || 0)}
                          className="ess-input w-full font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">Line Width (mm)</label>
                        <input
                          type="number"
                          step="0.05"
                          min="0.1"
                          value={lineWidth}
                          onChange={(e) => setLineWidth(parseFloat(e.target.value) || 0.3)}
                          className="ess-input w-full font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">Direction</label>
                        <select
                          value={direction}
                          onChange={(e) => setDirection(e.target.value as 'Forward' | 'Reverse')}
                          className="ess-input w-full text-xs"
                        >
                          <option value="Forward">Forward (Start → End)</option>
                          <option value="Reverse">Reverse (End → Start)</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT 7 COLS: Pattern CAD Preview + Summary */}
          <div className="xl:col-span-7 flex flex-col gap-2.5">
            <CadCanvas
              title={`Pattern Preview (${showPreview ? patternType : 'Preview Cleared'})`}
              polylines={previewPolys}
              lines={previewLines}
              circles={previewCircles}
              texts={previewTexts}
              heightClass="h-[345px]"
            />

            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">Pattern Generation Summary</div>
              <div className="p-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-white border border-blue-200 rounded p-2">
                  <div className="text-[10px] text-slate-500">Active Pattern</div>
                  <div className="font-bold text-blue-900">{patternType}</div>
                </div>
                <div className="bg-white border border-blue-200 rounded p-2">
                  <div className="text-[10px] text-slate-500">Pattern Elements</div>
                  <div className="font-mono font-extrabold text-slate-900">{patternGeom.elementCount}</div>
                </div>
                <div className="bg-white border border-blue-200 rounded p-2">
                  <div className="text-[10px] text-slate-500">Polyline Length</div>
                  <div className="font-mono font-bold text-emerald-700">{patternGeom.polylineLength.toFixed(2)} m</div>
                </div>
                <div className="bg-white border border-blue-200 rounded p-2">
                  <div className="text-[10px] text-slate-500">Offset / Direction</div>
                  <div className="font-mono font-bold text-slate-900">
                    {lateralOffset} m · {direction}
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
            onClick={handleCreatePattern}
            disabled={patternGeom.elementCount === 0}
            className="ess-btn-green px-4 py-2 rounded-md text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5 fill-white" />
            Create Pattern (SCR)
          </button>
          <button
            type="button"
            onClick={() => {
              const ents = buildPatternCadEntities();
              if (ents.length === 0) return;
              downloadTextFile(generateDxfFromEntities(ents), `${layer}_${patternType.replace(/\s+/g, '_')}.dxf`);
              notify('success', 'DXF Exported', 'Downloaded pattern DXF.');
            }}
            disabled={patternGeom.elementCount === 0}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export DXF
          </button>
          <button
            type="button"
            onClick={() =>
              setCodeModal({
                title: `Custom Line Pattern (${patternType}) — SCR Preview`,
                subtitle: `${patternGeom.elementCount} elements along ${activePoly?.layer}`,
                content: buildScr(),
                fileName: `${layer}_${patternType.replace(/\s+/g, '_')}.scr`,
                language: 'SCR',
              })
            }
            disabled={patternGeom.elementCount === 0}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            Preview SCR
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportSettings}
            className="ess-btn-blue px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            Export Settings
          </button>
          <button
            type="button"
            onClick={() => setShowPreview((p) => !p)}
            className="ess-btn-white px-3 py-2 rounded-md text-xs font-semibold flex items-center gap-1.5"
          >
            <EyeOff className="w-3.5 h-3.5" />
            {showPreview ? 'Clear Preview' : 'Show Preview'}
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
