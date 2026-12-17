import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FolderOpen,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  PencilRuler,
  RotateCcw,
} from 'lucide-react';
import { useSuite } from '../context/SuiteContext';
import { TOOLS_CATALOG } from '../data/toolsCatalog';
import { downloadTextFile, generateDxfFromEntities } from '../services/cadService';
import { CadEntity } from '../types/survey';
import { CadCanvas, CadPreviewLine, CadPreviewPoint, CadPreviewPolyline, CadPreviewText } from './CadCanvas';

function polylineLength2D(verts?: Array<{ x: number; y: number }>, closed?: boolean): number {
  if (!verts || verts.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < verts.length; i++) {
    total += Math.hypot(verts[i].x - verts[i - 1].x, verts[i].y - verts[i - 1].y);
  }
  if (closed && verts.length > 2) {
    total += Math.hypot(verts[0].x - verts[verts.length - 1].x, verts[0].y - verts[verts.length - 1].y);
  }
  return total;
}

export const CadWorkspaceView: React.FC = () => {
  const {
    drawing,
    civil3dDoc,
    autodeskStatus,
    activeProject,
    navigate,
    setActiveModal,
    resetSampleDrawing,
    cadGridEnabled,
    setCadGridEnabled,
    cadSnapEnabled,
    setCadSnapEnabled,
    notify,
  } = useSuite();

  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [hiddenLayers, setHiddenLayers] = useState<Set<string>>(new Set());
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(drawing.entities[0]?.id ?? null);

  const layersSummary = useMemo(() => {
    const map = new Map<string, number>();
    drawing.entities.forEach((e) => map.set(e.layer, (map.get(e.layer) || 0) + 1));
    return Array.from(map.entries()).map(([layer, count]) => ({ layer, count }));
  }, [drawing.entities]);

  const visibleEntities = useMemo(
    () => drawing.entities.filter((e) => !hiddenLayers.has(e.layer)),
    [drawing.entities, hiddenLayers]
  );

  const canvasData = useMemo(() => {
    const polylines: Array<{ entity: CadEntity; preview: CadPreviewPolyline }> = [];
    const lines: Array<{ entity: CadEntity; preview: CadPreviewLine }> = [];
    const points: Array<{ entity: CadEntity; preview: CadPreviewPoint }> = [];
    const texts: CadPreviewText[] = [];

    visibleEntities.forEach((e) => {
      if ((e.type === 'LWPOLYLINE' || e.type === 'SPLINE') && e.vertices && e.vertices.length >= 2) {
        polylines.push({
          entity: e,
          preview: {
            points: e.vertices.map((v) => ({ x: v.x, y: v.y })),
            color: e.color,
            closed: e.closed,
            dashed: e.type === 'SPLINE',
            showVertices: selectedEntityId === e.id,
          },
        });
      } else if (e.type === 'LINE' && e.x1 !== undefined && e.y1 !== undefined && e.x2 !== undefined && e.y2 !== undefined) {
        const dist = Math.hypot(e.x2 - e.x1, e.y2 - e.y1);
        lines.push({
          entity: e,
          preview: {
            x1: e.x1,
            y1: e.y1,
            x2: e.x2,
            y2: e.y2,
            color: e.color,
            label: selectedEntityId === e.id ? `${dist.toFixed(2)} m` : undefined,
          },
        });
      } else if (e.type === 'POINT' && e.x !== undefined && e.y !== undefined) {
        points.push({
          entity: e,
          preview: {
            x: e.x,
            y: e.y,
            color: e.color,
            marker: 'cross',
            label: e.name || e.handle,
          },
        });
      } else if (e.type === 'TEXT' && e.x !== undefined && e.y !== undefined && e.text) {
        texts.push({
          x: e.x,
          y: e.y,
          text: e.text,
          color: e.color,
          angleDeg: e.rotation,
        });
      }
    });

    return { polylines, lines, points, texts };
  }, [selectedEntityId, visibleEntities]);

  const selectedEntity = useMemo(
    () => drawing.entities.find((e) => e.id === selectedEntityId) || null,
    [drawing.entities, selectedEntityId]
  );

  const selectedCanvasIndex = useMemo(() => {
    if (!selectedEntityId) return null;
    const plIdx = canvasData.polylines.findIndex((p) => p.entity.id === selectedEntityId);
    if (plIdx >= 0) return { kind: 'polyline' as const, index: plIdx };
    const lnIdx = canvasData.lines.findIndex((l) => l.entity.id === selectedEntityId);
    if (lnIdx >= 0) return { kind: 'line' as const, index: lnIdx };
    const ptIdx = canvasData.points.findIndex((p) => p.entity.id === selectedEntityId);
    if (ptIdx >= 0) return { kind: 'point' as const, index: ptIdx };
    return null;
  }, [canvasData, selectedEntityId]);

  const toggleLayer = (layer: string) => {
    setHiddenLayers((prev) => {
      const next = new Set(prev);
      if (next.has(layer)) next.delete(layer);
      else next.add(layer);
      return next;
    });
  };

  const quickCadTools = TOOLS_CATALOG.filter((t) =>
    ['tool-01', 'tool-02', 'tool-06', 'tool-07', 'tool-08', 'tool-09', 'tool-10'].includes(t.id)
  );

  return (
    <div className="flex flex-col h-full gap-2 overflow-hidden">
      {/* Compact CAD Workspace Sub-Ribbon */}
      <div className="ess-panel px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setLeftOpen((o) => !o)}
            className="p-1 rounded border border-[var(--cad-border)] bg-[var(--cad-card-alt)] hover:border-blue-500 text-[var(--cad-text-secondary)]"
            title={leftOpen ? 'Hide Left Tool Panel' : 'Show Left Tool Panel'}
          >
            {leftOpen ? <PanelLeftClose className="w-3.5 h-3.5" /> : <PanelLeftOpen className="w-3.5 h-3.5" />}
          </button>
          <PencilRuler className="w-4 h-4 text-blue-400 shrink-0" />
          <span className="text-xs font-bold truncate">{drawing.fileName}</span>
          <span className="text-[11px] font-mono text-[var(--cad-text-secondary)] hidden sm:inline tabular-nums">
            · {visibleEntities.length}/{drawing.entities.length} objects · {layersSummary.length} layers
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveModal('open-dxf')}
            className="ess-btn-white px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1"
          >
            <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
            Import DXF
          </button>
          <button
            type="button"
            onClick={() => {
              const dxf = generateDxfFromEntities(drawing.entities);
              const fn = drawing.fileName.endsWith('.dxf') ? drawing.fileName : `${drawing.fileName}.dxf`;
              downloadTextFile(dxf, fn);
              notify('success', 'DXF Downloaded', `Exported ${drawing.entities.length} entities to "${fn}".`);
            }}
            className="ess-btn-blue px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" />
            Export DXF
          </button>
          <button
            type="button"
            onClick={() => navigate('excel-workspace')}
            className="ess-btn-white px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
            Excel Studio
          </button>
          <button
            type="button"
            onClick={resetSampleDrawing}
            className="ess-btn-white px-2 py-1 rounded text-[11px] font-semibold flex items-center gap-1"
            title="Restore Sample Corridor DXF"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setRightOpen((o) => !o)}
            className="p-1 rounded border border-[var(--cad-border)] bg-[var(--cad-card-alt)] hover:border-blue-500 text-[var(--cad-text-secondary)]"
            title={rightOpen ? 'Hide Properties Panel' : 'Show Properties Panel'}
          >
            {rightOpen ? <PanelRightClose className="w-3.5 h-3.5" /> : <PanelRightOpen className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Main 3-Pane CAD Split: Left Tool/Layer Panel | Central Canvas | Right Properties */}
      <div className="flex-1 min-h-0 flex gap-2 overflow-hidden">
        {/* Left Collapsible Tool & Layer Panel */}
        {leftOpen && (
          <aside className="w-[220px] shrink-0 ess-panel flex flex-col overflow-hidden">
            <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between text-[11px] font-semibold">
              <span className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-400" />
                CAD Tools &amp; Layers
              </span>
              <button type="button" onClick={() => setLeftOpen(false)} className="text-[var(--cad-text-muted)] hover:text-[var(--cad-text)]">
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-3 text-xs">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--cad-text-muted)] px-1 mb-1">
                  Quick CAD Operations
                </div>
                <div className="space-y-1">
                  {quickCadTools.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => navigate(t.id)}
                      className="w-full px-2 py-1.5 rounded bg-[var(--cad-card-alt)] hover:bg-[var(--cad-card-hover)] border border-[var(--cad-border-subtle)] hover:border-blue-500 text-left flex items-center gap-2 transition-colors"
                    >
                      <span className={`w-5 h-5 rounded ${t.badgeBg} text-white font-mono text-[10px] font-bold flex items-center justify-center shrink-0`}>
                        {t.number}
                      </span>
                      <span className="text-[11px] font-medium truncate">{t.shortName}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-[var(--cad-border)]">
                <div className="flex items-center justify-between px-1 mb-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--cad-text-muted)]">
                    Drawing Layers
                  </span>
                  {hiddenLayers.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setHiddenLayers(new Set())}
                      className="text-[10px] text-blue-400 hover:underline"
                    >
                      Show all
                    </button>
                  )}
                </div>
                <div className="space-y-1">
                  {layersSummary.map((l) => {
                    const visible = !hiddenLayers.has(l.layer);
                    return (
                      <button
                        key={l.layer}
                        type="button"
                        onClick={() => toggleLayer(l.layer)}
                        className="w-full px-2 py-1 rounded hover:bg-[var(--cad-card-hover)] flex items-center justify-between gap-1.5 text-[11px]"
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          {visible ? (
                            <Eye className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                          ) : (
                            <EyeOff className="w-3.5 h-3.5 text-[var(--cad-text-muted)] shrink-0" />
                          )}
                          <span className={`font-mono truncate ${visible ? 'text-[var(--cad-text)]' : 'text-[var(--cad-text-muted)] line-through'}`}>
                            {l.layer}
                          </span>
                        </span>
                        <span className="font-mono text-[10px] text-[var(--cad-text-muted)] tabular-nums">{l.count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </aside>
        )}

        {/* Maximized Central CAD Canvas */}
        <section className="flex-1 min-w-0 h-full">
          <CadCanvas
            title={`Model Space — ${drawing.fileName} (${autodeskStatus.coordinateSystem.code})`}
            polylines={canvasData.polylines.map((p) => p.preview)}
            lines={canvasData.lines.map((l) => l.preview)}
            points={canvasData.points.map((p) => p.preview)}
            texts={canvasData.texts}
            heightClass="h-full"
            externalGrid={cadGridEnabled}
            onToggleGrid={() => setCadGridEnabled((g) => !g)}
            externalSnap={cadSnapEnabled}
            onToggleSnap={() => setCadSnapEnabled((s) => !s)}
            selectedIndex={selectedCanvasIndex}
            onSelectEntity={(sel) => {
              if (sel.kind === 'polyline') setSelectedEntityId(canvasData.polylines[sel.index]?.entity.id ?? null);
              else if (sel.kind === 'line') setSelectedEntityId(canvasData.lines[sel.index]?.entity.id ?? null);
              else if (sel.kind === 'point') setSelectedEntityId(canvasData.points[sel.index]?.entity.id ?? null);
            }}
          />
        </section>

        {/* Right Collapsible Properties Inspector */}
        {rightOpen && (
          <aside className="w-[248px] shrink-0 ess-panel flex flex-col overflow-hidden">
            <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between text-[11px] font-semibold">
              <span>Properties</span>
              <button type="button" onClick={() => setRightOpen(false)} className="text-[var(--cad-text-muted)] hover:text-[var(--cad-text)]">
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-3 text-[11px]">
              {/* Active Project & Coordinate System */}
              <div className="p-2 rounded bg-[var(--cad-card-alt)] border border-[var(--cad-border-subtle)] space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--cad-text-muted)]">
                  Project &amp; Spatial Reference
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--cad-text-secondary)]">Project</span>
                  <span className="font-semibold truncate">{activeProject.projectName}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--cad-text-secondary)]">CRS</span>
                  <span className="font-mono">{autodeskStatus.coordinateSystem.code}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--cad-text-secondary)]">Units</span>
                  <span className="font-mono">{autodeskStatus.drawingUnits}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--cad-text-secondary)]">Civil 3D</span>
                  <span className="font-mono tabular-nums">
                    {civil3dDoc.cogoPoints.length} COGO · {civil3dDoc.surfaces.length} TIN
                  </span>
                </div>
              </div>

              {/* Entity Selector */}
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wider text-[var(--cad-text-muted)] mb-1">
                  Inspect Object ({drawing.entities.length})
                </label>
                <select
                  value={selectedEntityId || ''}
                  onChange={(e) => setSelectedEntityId(e.target.value)}
                  className="ess-input w-full text-[11px] font-mono"
                >
                  {drawing.entities.map((ent) => (
                    <option key={ent.id} value={ent.id}>
                      {ent.handle} · {ent.type} · {ent.layer}
                    </option>
                  ))}
                </select>
              </div>

              {/* Selected Entity Details */}
              {selectedEntity && (
                <div className="p-2.5 rounded bg-[var(--cad-card-alt)] border border-[var(--cad-border-subtle)] space-y-1.5">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-blue-400">
                    Selected {selectedEntity.type}
                  </div>
                  <div className="grid grid-cols-2 gap-y-1 text-[11px]">
                    <span className="text-[var(--cad-text-secondary)]">Handle</span>
                    <span className="font-mono text-right">{selectedEntity.handle}</span>
                    <span className="text-[var(--cad-text-secondary)]">Layer</span>
                    <span className="font-mono text-right truncate">{selectedEntity.layer}</span>
                    <span className="text-[var(--cad-text-secondary)]">Color</span>
                    <span className="font-mono text-right">{selectedEntity.color}</span>

                    {selectedEntity.vertices && (
                      <>
                        <span className="text-[var(--cad-text-secondary)]">Vertices</span>
                        <span className="font-mono text-right tabular-nums">{selectedEntity.vertices.length}</span>
                        <span className="text-[var(--cad-text-secondary)]">Length (2D)</span>
                        <span className="font-mono text-right tabular-nums">
                          {polylineLength2D(selectedEntity.vertices, selectedEntity.closed).toFixed(3)} m
                        </span>
                        <span className="text-[var(--cad-text-secondary)]">Closed</span>
                        <span className="font-mono text-right">{selectedEntity.closed ? 'Yes' : 'No'}</span>
                      </>
                    )}

                    {selectedEntity.type === 'LINE' &&
                      selectedEntity.x1 !== undefined &&
                      selectedEntity.y1 !== undefined &&
                      selectedEntity.x2 !== undefined &&
                      selectedEntity.y2 !== undefined && (
                        <>
                          <span className="text-[var(--cad-text-secondary)]">Length (2D)</span>
                          <span className="font-mono text-right tabular-nums">
                            {Math.hypot(selectedEntity.x2 - selectedEntity.x1, selectedEntity.y2 - selectedEntity.y1).toFixed(3)} m
                          </span>
                        </>
                      )}

                    {selectedEntity.x !== undefined && selectedEntity.y !== undefined && (
                      <>
                        <span className="text-[var(--cad-text-secondary)]">Easting</span>
                        <span className="font-mono text-right tabular-nums">{selectedEntity.x.toFixed(3)}</span>
                        <span className="text-[var(--cad-text-secondary)]">Northing</span>
                        <span className="font-mono text-right tabular-nums">{selectedEntity.y.toFixed(3)}</span>
                        {selectedEntity.z !== undefined && (
                          <>
                            <span className="text-[var(--cad-text-secondary)]">Elevation</span>
                            <span className="font-mono text-right tabular-nums">{selectedEntity.z.toFixed(3)}</span>
                          </>
                        )}
                      </>
                    )}
                  </div>

                  {selectedEntity.name && (
                    <div className="pt-1 border-t border-[var(--cad-border-subtle)] text-[11px] text-[var(--cad-text-secondary)]">
                      {selectedEntity.name}
                    </div>
                  )}
                </div>
              )}

              {/* Contextual Quick Actions */}
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => navigate('tool-06')}
                  className="w-full ess-btn-white px-2.5 py-1.5 rounded text-[11px] font-semibold text-left"
                >
                  Generate Chainage Along Alignment →
                </button>
                <button
                  type="button"
                  onClick={() => navigate('tool-08')}
                  className="w-full ess-btn-white px-2.5 py-1.5 rounded text-[11px] font-semibold text-left"
                >
                  Extract Vertices to Excel →
                </button>
                <button
                  type="button"
                  onClick={() => navigate('tool-10')}
                  className="w-full ess-btn-white px-2.5 py-1.5 rounded text-[11px] font-semibold text-left"
                >
                  Layer-Wise Excel Export →
                </button>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
