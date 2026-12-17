import React, { useMemo, useRef, useState } from 'react';
import { Crosshair, Grid3X3, Magnet, Maximize2, Move, ZoomIn, ZoomOut } from 'lucide-react';
import { CAD_COLOR_MAP, CadColorName, Point2D } from '../types/survey';

export interface CadPreviewPoint {
  x: number;
  y: number;
  label?: string;
  color?: CadColorName;
  rotation?: number;
  marker?: 'dot' | 'cross' | 'circle' | 'none';
  radiusPx?: number;
}

export interface CadPreviewPolyline {
  points: Point2D[];
  color?: CadColorName;
  closed?: boolean;
  dashed?: boolean;
  strokeWidth?: number;
  showVertices?: boolean;
  vertexLabels?: string[];
  fillOpacity?: number;
}

export interface CadPreviewLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color?: CadColorName;
  dashed?: boolean;
  strokeWidth?: number;
  label?: string;
  arrowHeads?: boolean;
}

export interface CadPreviewCircle {
  x: number;
  y: number;
  r: number; // world units
  color?: CadColorName;
}

export interface CadPreviewText {
  x: number;
  y: number;
  text: string;
  color?: CadColorName;
  angleDeg?: number;
  fontSizePx?: number;
}

interface CadCanvasProps {
  title: string;
  points?: CadPreviewPoint[];
  polylines?: CadPreviewPolyline[];
  lines?: CadPreviewLine[];
  circles?: CadPreviewCircle[];
  texts?: CadPreviewText[];
  heightClass?: string;
  emptyMessage?: string;
  showNorthArrow?: boolean;
  showScaleBar?: boolean;
  externalGrid?: boolean;
  onToggleGrid?: () => void;
  externalSnap?: boolean;
  onToggleSnap?: () => void;
  onSelectEntity?: (selection: { kind: 'polyline' | 'line' | 'point'; index: number }) => void;
  selectedIndex?: { kind: 'polyline' | 'line' | 'point'; index: number } | null;
}

export const CadCanvas: React.FC<CadCanvasProps> = ({
  title,
  points = [],
  polylines = [],
  lines = [],
  circles = [],
  texts = [],
  heightClass = 'h-[320px]',
  emptyMessage = 'No geometry loaded. Enter or import coordinates to render CAD preview.',
  showNorthArrow = true,
  showScaleBar = true,
  externalGrid,
  onToggleGrid,
  externalSnap,
  onToggleSnap,
  onSelectEntity,
  selectedIndex = null,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragOrigin, setDragOrigin] = useState({ x: 0, y: 0 });
  const [localGrid, setLocalGrid] = useState(true);
  const [localSnap, setLocalSnap] = useState(true);
  const [showCrosshair, setShowCrosshair] = useState(false);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(null);
  const [cursorSvg, setCursorSvg] = useState<{ x: number; y: number } | null>(null);

  const showGrid = externalGrid ?? localGrid;
  const snapEnabled = externalSnap ?? localSnap;

  const handleToggleGrid = () => {
    if (onToggleGrid) onToggleGrid();
    else setLocalGrid((g) => !g);
  };

  const handleToggleSnap = () => {
    if (onToggleSnap) onToggleSnap();
    else setLocalSnap((s) => !s);
  };

  const W = 680;
  const H = 390;
  const PAD = 48;

  const bounds = useMemo(() => {
    const xs: number[] = [];
    const ys: number[] = [];

    points.forEach((p) => {
      if (Number.isFinite(p.x) && Number.isFinite(p.y)) {
        xs.push(p.x);
        ys.push(p.y);
      }
    });
    polylines.forEach((pl) =>
      pl.points.forEach((p) => {
        if (Number.isFinite(p.x) && Number.isFinite(p.y)) {
          xs.push(p.x);
          ys.push(p.y);
        }
      })
    );
    lines.forEach((l) => {
      if (Number.isFinite(l.x1) && Number.isFinite(l.y1) && Number.isFinite(l.x2) && Number.isFinite(l.y2)) {
        xs.push(l.x1, l.x2);
        ys.push(l.y1, l.y2);
      }
    });
    circles.forEach((c) => {
      if (Number.isFinite(c.x) && Number.isFinite(c.y)) {
        xs.push(c.x - c.r, c.x + c.r);
        ys.push(c.y - c.r, c.y + c.r);
      }
    });
    texts.forEach((t) => {
      if (Number.isFinite(t.x) && Number.isFinite(t.y)) {
        xs.push(t.x);
        ys.push(t.y);
      }
    });

    if (xs.length === 0) return null;

    let minX = Math.min(...xs);
    let maxX = Math.max(...xs);
    let minY = Math.min(...ys);
    let maxY = Math.max(...ys);

    const spanX = maxX - minX;
    const spanY = maxY - minY;
    const minSpan = Math.max(spanX, spanY, 10);

    if (spanX < 1e-6) {
      minX -= minSpan * 0.5;
      maxX += minSpan * 0.5;
    }
    if (spanY < 1e-6) {
      minY -= minSpan * 0.5;
      maxY += minSpan * 0.5;
    }

    const padX = (maxX - minX) * 0.12;
    const padY = (maxY - minY) * 0.14;
    minX -= padX;
    maxX += padX;
    minY -= padY;
    maxY += padY;

    const worldW = maxX - minX;
    const worldH = maxY - minY;
    const scale = Math.min((W - PAD * 2) / worldW, (H - PAD * 2) / worldH);

    const offsetX = (W - worldW * scale) / 2;
    const offsetY = (H - worldH * scale) / 2;

    return { minX, maxX, minY, maxY, worldW, worldH, scale, offsetX, offsetY };
  }, [points, polylines, lines, circles, texts]);

  const toScreen = (wx: number, wy: number) => {
    if (!bounds) return { sx: W / 2, sy: H / 2 };
    const baseX = bounds.offsetX + (wx - bounds.minX) * bounds.scale;
    const baseY = H - (bounds.offsetY + (wy - bounds.minY) * bounds.scale);
    const sx = (baseX - W / 2) * zoom + W / 2 + pan.x;
    const sy = (baseY - H / 2) * zoom + H / 2 + pan.y;
    return { sx, sy };
  };

  const toWorld = (sx: number, sy: number) => {
    if (!bounds) return null;
    const baseX = (sx - W / 2 - pan.x) / zoom + W / 2;
    const baseY = (sy - H / 2 - pan.y) / zoom + H / 2;
    const wx = bounds.minX + (baseX - bounds.offsetX) / bounds.scale;
    const wy = bounds.minY + (H - baseY - bounds.offsetY) / bounds.scale;
    if (snapEnabled) {
      return {
        x: Math.round(wx * 2) / 2,
        y: Math.round(wy * 2) / 2,
      };
    }
    return { x: wx, y: wy };
  };

  const handleFit = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const sx = ((e.clientX - rect.left) / rect.width) * W;
    const sy = ((e.clientY - rect.top) / rect.height) * H;
    setCursorSvg({ x: sx, y: sy });
    setCursorWorld(toWorld(sx, sy));

    if (isDragging) {
      const dx = ((e.clientX - dragOrigin.x) / rect.width) * W;
      const dy = ((e.clientY - dragOrigin.y) / rect.height) * H;
      setPan((prev) => ({ x: prev.x + dx, y: prev.y + dy }));
      setDragOrigin({ x: e.clientX, y: e.clientY });
    }
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.87;
    setZoom((z) => Math.min(12, Math.max(0.3, z * factor)));
  };

  const scaleBar = useMemo(() => {
    if (!bounds) return null;
    const pxPerUnit = bounds.scale * zoom;
    const targetWorld = 120 / pxPerUnit;
    const pow10 = Math.pow(10, Math.floor(Math.log10(Math.max(targetWorld, 1e-6))));
    const norm = targetWorld / pow10;
    const nice = norm >= 5 ? 5 : norm >= 2 ? 2 : 1;
    const worldLen = nice * pow10;
    const pxLen = worldLen * pxPerUnit;
    return { worldLen, pxLen };
  }, [bounds, zoom]);

  const colorHex = (c?: CadColorName) => (c ? CAD_COLOR_MAP[c]?.hex ?? '#facc15' : '#facc15');

  return (
    <div className="ess-panel flex flex-col overflow-hidden h-full">
      <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between gap-2 shrink-0">
        <span className="text-xs font-semibold tracking-tight truncate">{title}</span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(12, z * 1.25))}
            title="Zoom In"
            className="p-1 rounded border border-[var(--cad-border)] bg-[var(--cad-card-alt)] hover:border-blue-500 text-[var(--cad-text)] transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.3, z * 0.8))}
            title="Zoom Out"
            className="p-1 rounded border border-[var(--cad-border)] bg-[var(--cad-card-alt)] hover:border-blue-500 text-[var(--cad-text)] transition-colors"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleFit}
            title="Zoom Extents (Fit)"
            className="p-1 rounded border border-[var(--cad-border)] bg-[var(--cad-card-alt)] hover:border-blue-500 text-[var(--cad-text)] transition-colors"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleGrid}
            title="Toggle CAD Grid"
            className={`p-1 rounded border transition-colors ${
              showGrid
                ? 'bg-blue-600 border-blue-500 text-white'
                : 'border-[var(--cad-border)] bg-[var(--cad-card-alt)] text-[var(--cad-text-secondary)] hover:border-blue-500'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleToggleSnap}
            title="Toggle Grid/Object Snap (0.5 m)"
            className={`p-1 rounded border transition-colors ${
              snapEnabled
                ? 'bg-blue-600 border-blue-500 text-white'
                : 'border-[var(--cad-border)] bg-[var(--cad-card-alt)] text-[var(--cad-text-secondary)] hover:border-blue-500'
            }`}
          >
            <Magnet className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowCrosshair((c) => !c)}
            title="Toggle Full Crosshair"
            className={`p-1 rounded border transition-colors ${
              showCrosshair
                ? 'bg-blue-600 border-blue-500 text-white'
                : 'border-[var(--cad-border)] bg-[var(--cad-card-alt)] text-[var(--cad-text-secondary)] hover:border-blue-500'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className={`relative bg-[#151A22] select-none overflow-hidden flex-1 min-h-0 ${heightClass}`}>
        {!bounds ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-400 px-6 text-center">
            <Move className="w-7 h-7 mb-2 text-blue-400/60" />
            <p className="text-xs">{emptyMessage}</p>
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className={`w-full h-full ${isDragging ? 'cursor-grabbing' : 'cursor-crosshair'}`}
            onMouseDown={(e) => {
              setIsDragging(true);
              setDragOrigin({ x: e.clientX, y: e.clientY });
            }}
            onMouseUp={() => setIsDragging(false)}
            onMouseLeave={() => {
              setIsDragging(false);
              setCursorSvg(null);
            }}
            onMouseMove={handleMouseMove}
            onWheel={handleWheel}
          >
            <defs>
              <pattern id="cadSmallGrid" width="24" height="24" patternUnits="userSpaceOnUse">
                <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#1E2633" strokeWidth="0.65" />
              </pattern>
              <pattern id="cadBigGrid" width="96" height="96" patternUnits="userSpaceOnUse">
                <rect width="96" height="96" fill="url(#cadSmallGrid)" />
                <path d="M 96 0 L 0 0 0 96" fill="none" stroke="#283344" strokeWidth="1" />
              </pattern>
            </defs>

            {/* Dark AutoCAD Model Space Viewport */}
            <rect width={W} height={H} fill="#151A22" />
            {showGrid && <rect width={W} height={H} fill="url(#cadBigGrid)" />}

            {/* Polylines */}
            {polylines.map((pl, idx) => {
              if (pl.points.length < 2) return null;
              const screenPts = pl.points.map((p) => toScreen(p.x, p.y));
              const d =
                screenPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.sx.toFixed(1)} ${p.sy.toFixed(1)}`).join(' ') +
                (pl.closed ? ' Z' : '');
              const col = colorHex(pl.color);
              const isSelected = selectedIndex?.kind === 'polyline' && selectedIndex.index === idx;
              return (
                <g
                  key={`pl-${idx}`}
                  onClick={onSelectEntity ? () => onSelectEntity({ kind: 'polyline', index: idx }) : undefined}
                  className={onSelectEntity ? 'cursor-pointer' : undefined}
                >
                  {isSelected && (
                    <path
                      d={d}
                      fill="none"
                      stroke="#3B82F6"
                      strokeOpacity={0.45}
                      strokeWidth={(pl.strokeWidth ?? 2) + 5}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                  )}
                  <path
                    d={d}
                    fill={pl.closed && pl.fillOpacity ? col : 'none'}
                    fillOpacity={pl.closed && pl.fillOpacity ? pl.fillOpacity : 0}
                    stroke={col}
                    strokeWidth={pl.strokeWidth ?? 2}
                    strokeDasharray={pl.dashed ? '6 4' : undefined}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                  {pl.showVertices &&
                    screenPts.map((sp, vIdx) => (
                      <g key={`v-${vIdx}`}>
                        <circle cx={sp.sx} cy={sp.sy} r={3.5} fill="#ef4444" stroke="#ffffff" strokeWidth={1.2} />
                        {pl.vertexLabels && pl.vertexLabels[vIdx] && (
                          <text
                            x={sp.sx + 6}
                            y={sp.sy - 6}
                            fill="#f8fafc"
                            fontSize="11"
                            fontWeight="600"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {pl.vertexLabels[vIdx]}
                          </text>
                        )}
                      </g>
                    ))}
                </g>
              );
            })}

            {/* Straight Lines & Dimensions */}
            {lines.map((ln, idx) => {
              const p1 = toScreen(ln.x1, ln.y1);
              const p2 = toScreen(ln.x2, ln.y2);
              const col = colorHex(ln.color);
              const mx = (p1.sx + p2.sx) / 2;
              const my = (p1.sy + p2.sy) / 2;
              const dx = p2.sx - p1.sx;
              const dy = p2.sy - p1.sy;
              const len = Math.hypot(dx, dy);
              let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
              if (angle > 90) angle -= 180;
              if (angle < -90) angle += 180;
              const isSelected = selectedIndex?.kind === 'line' && selectedIndex.index === idx;

              return (
                <g
                  key={`ln-${idx}`}
                  onClick={onSelectEntity ? () => onSelectEntity({ kind: 'line', index: idx }) : undefined}
                  className={onSelectEntity ? 'cursor-pointer' : undefined}
                >
                  {isSelected && (
                    <line
                      x1={p1.sx}
                      y1={p1.sy}
                      x2={p2.sx}
                      y2={p2.sy}
                      stroke="#3B82F6"
                      strokeOpacity={0.45}
                      strokeWidth={(ln.strokeWidth ?? 1.8) + 5}
                    />
                  )}
                  <line
                    x1={p1.sx}
                    y1={p1.sy}
                    x2={p2.sx}
                    y2={p2.sy}
                    stroke={col}
                    strokeWidth={ln.strokeWidth ?? 1.8}
                    strokeDasharray={ln.dashed ? '5 4' : undefined}
                  />
                  {ln.arrowHeads && len > 12 && (
                    <>
                      <circle cx={p1.sx} cy={p1.sy} r={2.5} fill={col} />
                      <circle cx={p2.sx} cy={p2.sy} r={2.5} fill={col} />
                    </>
                  )}
                  {ln.label && (
                    <text
                      x={mx}
                      y={my - 5}
                      textAnchor="middle"
                      fill={col}
                      fontSize="10.5"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                      transform={`rotate(${angle.toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)})`}
                    >
                      {ln.label}
                    </text>
                  )}
                </g>
              );
            })}

            {/* World-scaled Circles */}
            {circles.map((c, idx) => {
              const sp = toScreen(c.x, c.y);
              const rPx = Math.max(2.5, c.r * bounds.scale * zoom);
              return (
                <circle
                  key={`circ-${idx}`}
                  cx={sp.sx}
                  cy={sp.sy}
                  r={rPx}
                  fill="none"
                  stroke={colorHex(c.color)}
                  strokeWidth={1.6}
                />
              );
            })}

            {/* Points & Labels */}
            {points.map((pt, idx) => {
              const sp = toScreen(pt.x, pt.y);
              const col = colorHex(pt.color);
              const r = pt.radiusPx ?? 3.2;
              const isSelected = selectedIndex?.kind === 'point' && selectedIndex.index === idx;
              return (
                <g
                  key={`pt-${idx}`}
                  onClick={onSelectEntity ? () => onSelectEntity({ kind: 'point', index: idx }) : undefined}
                  className={onSelectEntity ? 'cursor-pointer' : undefined}
                >
                  {isSelected && <circle cx={sp.sx} cy={sp.sy} r={r + 5} fill="none" stroke="#3B82F6" strokeWidth={1.6} />}
                  {pt.marker === 'cross' ? (
                    <g stroke={col} strokeWidth={1.4}>
                      <line x1={sp.sx - 4} y1={sp.sy} x2={sp.sx + 4} y2={sp.sy} />
                      <line x1={sp.sx} y1={sp.sy - 4} x2={sp.sx} y2={sp.sy + 4} />
                    </g>
                  ) : pt.marker === 'circle' ? (
                    <circle cx={sp.sx} cy={sp.sy} r={r} fill="none" stroke={col} strokeWidth={1.6} />
                  ) : pt.marker !== 'none' ? (
                    <circle cx={sp.sx} cy={sp.sy} r={r} fill={col} stroke="#151A22" strokeWidth={1} />
                  ) : null}

                  {pt.label && (
                    <text
                      x={sp.sx + 6}
                      y={sp.sy - 5}
                      fill={col}
                      fontSize="11"
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                      transform={
                        pt.rotation
                          ? `rotate(${(-pt.rotation).toFixed(1)} ${(sp.sx + 6).toFixed(1)} ${(sp.sy - 5).toFixed(1)})`
                          : undefined
                      }
                    >
                      {pt.label}
                    </text>
                  )}
                </g>
              );
            })}

            {/* Standalone Texts */}
            {texts.map((t, idx) => {
              const sp = toScreen(t.x, t.y);
              return (
                <text
                  key={`txt-${idx}`}
                  x={sp.sx}
                  y={sp.sy}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={colorHex(t.color)}
                  fontSize={t.fontSizePx ?? 11}
                  fontWeight="700"
                  fontFamily="JetBrains Mono, monospace"
                  transform={
                    t.angleDeg
                      ? `rotate(${(-t.angleDeg).toFixed(1)} ${sp.sx.toFixed(1)} ${sp.sy.toFixed(1)})`
                      : undefined
                  }
                >
                  {t.text}
                </text>
              );
            })}

            {/* AutoCAD Crosshair */}
            {showCrosshair && cursorSvg && (
              <g pointerEvents="none" stroke="#60a5fa" strokeOpacity={0.55} strokeWidth={0.8} strokeDasharray="4 4">
                <line x1={0} y1={cursorSvg.y} x2={W} y2={cursorSvg.y} />
                <line x1={cursorSvg.x} y1={0} x2={cursorSvg.x} y2={H} />
              </g>
            )}

            {/* North Arrow */}
            {showNorthArrow && (
              <g transform="translate(30, 36)" pointerEvents="none">
                <text x="0" y="-16" textAnchor="middle" fill="#cbd5e1" fontSize="11" fontWeight="700">
                  N
                </text>
                <polygon points="0,-12 5,6 0,2 -5,6" fill="#e2e8f0" />
              </g>
            )}

            {/* UCS X/Y Triad */}
            <g transform={`translate(${W - 44}, ${H - 22})`} pointerEvents="none" stroke="#94a3b8" strokeWidth="1.3">
              <line x1="0" y1="0" x2="26" y2="0" />
              <line x1="0" y1="0" x2="0" y2="-26" />
              <rect x="-3" y="-3" width="6" height="6" fill="#151A22" />
              <text x="30" y="3" fill="#94a3b8" fontSize="10" stroke="none">
                X
              </text>
              <text x="-3" y="-30" fill="#94a3b8" fontSize="10" stroke="none">
                Y
              </text>
            </g>

            {/* Dynamic Scale Bar */}
            {showScaleBar && scaleBar && (
              <g transform={`translate(22, ${H - 18})`} pointerEvents="none">
                <line x1="0" y1="0" x2={scaleBar.pxLen} y2="0" stroke="#e2e8f0" strokeWidth="2" />
                <line x1="0" y1="-4" x2="0" y2="4" stroke="#e2e8f0" strokeWidth="1.5" />
                <line x1={scaleBar.pxLen / 2} y1="-3" x2={scaleBar.pxLen / 2} y2="3" stroke="#e2e8f0" strokeWidth="1.2" />
                <line x1={scaleBar.pxLen} y1="-4" x2={scaleBar.pxLen} y2="4" stroke="#e2e8f0" strokeWidth="1.5" />
                <text x="0" y="-6" fill="#cbd5e1" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                  0
                </text>
                <text
                  x={scaleBar.pxLen}
                  y="-6"
                  textAnchor="end"
                  fill="#cbd5e1"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {scaleBar.worldLen >= 1 ? `${scaleBar.worldLen.toFixed(0)} m` : `${scaleBar.worldLen.toFixed(2)} m`}
                </text>
              </g>
            )}
          </svg>
        )}

        {/* Live Cursor Coordinate Readout */}
        {cursorWorld && (
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded bg-[#20252D]/90 border border-[#414B59] text-[11px] font-mono text-[#F1F5F9] pointer-events-none whitespace-nowrap tabular-nums">
            E: {cursorWorld.x.toFixed(3)} &nbsp;|&nbsp; N: {cursorWorld.y.toFixed(3)} &nbsp;|&nbsp; Snap: {snapEnabled ? 'ON' : 'OFF'} &nbsp;|&nbsp; Zoom: {(zoom * 100).toFixed(0)}%
          </div>
        )}
      </div>
    </div>
  );
};
