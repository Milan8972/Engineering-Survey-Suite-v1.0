import React, { useMemo, useState } from 'react';
import { Globe2, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { KmlFeaturePoint } from '../services/kmlService';

interface GeoMapPreviewProps {
  points: KmlFeaturePoint[];
  showPoints: boolean;
  showLine: boolean;
  showPolygon: boolean;
  pointColor: string;
  lineColor: string;
  polygonFill: string;
  heightClass?: string;
}

export const GeoMapPreview: React.FC<GeoMapPreviewProps> = ({
  points,
  showPoints,
  showLine,
  showPolygon,
  pointColor,
  lineColor,
  polygonFill,
  heightClass = 'h-[320px]',
}) => {
  const [zoom, setZoom] = useState(1);
  const [hovered, setHovered] = useState<KmlFeaturePoint | null>(null);

  const W = 520;
  const H = 360;
  const PAD = 46;

  const validPoints = useMemo(
    () => points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon)),
    [points]
  );

  const bounds = useMemo(() => {
    if (validPoints.length === 0) return null;
    let minLon = Math.min(...validPoints.map((p) => p.lon));
    let maxLon = Math.max(...validPoints.map((p) => p.lon));
    let minLat = Math.min(...validPoints.map((p) => p.lat));
    let maxLat = Math.max(...validPoints.map((p) => p.lat));

    const spanLon = Math.max(maxLon - minLon, 0.002);
    const spanLat = Math.max(maxLat - minLat, 0.002);
    minLon -= spanLon * 0.16;
    maxLon += spanLon * 0.16;
    minLat -= spanLat * 0.16;
    maxLat += spanLat * 0.16;

    const avgLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
    const lonScaleFactor = Math.cos(avgLatRad);

    const effW = (maxLon - minLon) * lonScaleFactor;
    const effH = maxLat - minLat;
    const scale = Math.min((W - PAD * 2) / effW, (H - PAD * 2) / effH);

    const ox = (W - effW * scale) / 2;
    const oy = (H - effH * scale) / 2;

    return { minLon, maxLon, minLat, maxLat, lonScaleFactor, scale, ox, oy };
  }, [validPoints]);

  const project = (lat: number, lon: number) => {
    if (!bounds) return { sx: W / 2, sy: H / 2 };
    const bx = bounds.ox + (lon - bounds.minLon) * bounds.lonScaleFactor * bounds.scale;
    const by = H - (bounds.oy + (lat - bounds.minLat) * bounds.scale);
    return {
      sx: (bx - W / 2) * zoom + W / 2,
      sy: (by - H / 2) * zoom + H / 2,
    };
  };

  return (
    <div className="ess-panel flex flex-col overflow-hidden">
      <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between">
        <span className="text-xs font-bold flex items-center gap-1.5">
          <Globe2 className="w-3.5 h-3.5" />
          Preview (WGS84 Geographic Map)
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(6, z * 1.25))}
            className="p-1 rounded bg-[#0c2d61] hover:bg-[#1a52a8] border border-blue-400/40 text-white"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, z * 0.8))}
            className="p-1 rounded bg-[#0c2d61] hover:bg-[#1a52a8] border border-blue-400/40 text-white"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="p-1 rounded bg-[#0c2d61] hover:bg-[#1a52a8] border border-blue-400/40 text-white"
            title="Fit Extent"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className={`relative overflow-hidden bg-[#132a23] ${heightClass}`}>
        {!bounds ? (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-emerald-100/70 px-4 text-center">
            No valid WGS84 geographic coordinates loaded for KML preview.
          </div>
        ) : (
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full">
            <defs>
              <radialGradient id="terrainBg" cx="50%" cy="50%" r="75%">
                <stop offset="0%" stopColor="#1e4033" />
                <stop offset="60%" stopColor="#163026" />
                <stop offset="100%" stopColor="#0d1e19" />
              </radialGradient>
              <pattern id="geoGraticule" width="65" height="60" patternUnits="userSpaceOnUse">
                <path d="M 65 0 L 0 0 0 60" fill="none" stroke="#3c6e5b" strokeWidth="0.6" strokeDasharray="3 3" />
              </pattern>
            </defs>

            <rect width={W} height={H} fill="url(#terrainBg)" />
            {/* Subtle topographic contour sweeps */}
            <path d="M -20 90 Q 140 50, 290 120 T 560 80" fill="none" stroke="#2c5947" strokeWidth="1.2" opacity="0.55" />
            <path d="M -20 185 Q 190 130, 340 215 T 560 190" fill="none" stroke="#2c5947" strokeWidth="1.2" opacity="0.55" />
            <path d="M -20 275 Q 170 245, 310 295 T 560 265" fill="none" stroke="#2c5947" strokeWidth="1.2" opacity="0.55" />
            <rect width={W} height={H} fill="url(#geoGraticule)" />

            {/* Graticule Lat/Lon boundary labels */}
            <text x="8" y="16" fill="#a7f3d0" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              {bounds.maxLat.toFixed(5)}°N
            </text>
            <text x="8" y={H - 8} fill="#a7f3d0" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              {bounds.minLat.toFixed(5)}°N
            </text>
            <text x={W - 8} y={H - 8} textAnchor="end" fill="#a7f3d0" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              {bounds.maxLon.toFixed(5)}°E
            </text>

            {/* Polygon */}
            {showPolygon && validPoints.length >= 3 && (
              <polygon
                points={validPoints
                  .map((p) => {
                    const sp = project(p.lat, p.lon);
                    return `${sp.sx.toFixed(1)},${sp.sy.toFixed(1)}`;
                  })
                  .join(' ')}
                fill={polygonFill}
                fillOpacity={0.32}
                stroke={lineColor}
                strokeWidth={2}
              />
            )}

            {/* Polyline Route */}
            {showLine && validPoints.length >= 2 && (
              <polyline
                fill="none"
                stroke={lineColor}
                strokeWidth={3}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={validPoints
                  .map((p) => {
                    const sp = project(p.lat, p.lon);
                    return `${sp.sx.toFixed(1)},${sp.sy.toFixed(1)}`;
                  })
                  .join(' ')}
              />
            )}

            {/* Pins */}
            {showPoints &&
              validPoints.map((pt) => {
                const sp = project(pt.lat, pt.lon);
                return (
                  <g
                    key={pt.id}
                    transform={`translate(${sp.sx.toFixed(1)}, ${sp.sy.toFixed(1)})`}
                    className="cursor-pointer"
                    onMouseEnter={() => setHovered(pt)}
                    onMouseLeave={() => setHovered(null)}
                  >
                    <path
                      d="M 0 0 C -5 -6, -7 -11, -7 -15 A 7 7 0 1 1 7 -15 C 7 -11, 5 -6, 0 0 Z"
                      fill={pointColor}
                      stroke="#ffffff"
                      strokeWidth="1.2"
                    />
                    <circle cx="0" cy="-15" r="2.4" fill="#ffffff" />
                    <text
                      x="9"
                      y="-7"
                      fill="#ffffff"
                      fontSize="10"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                      style={{ textShadow: '0 1px 2px #000' }}
                    >
                      {pt.name}
                    </text>
                  </g>
                );
              })}
          </svg>
        )}

        {/* CRS label */}
        <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/70 text-[10px] font-mono text-emerald-200 border border-emerald-500/30">
          CRS: WGS84 (EPSG:4326)
        </div>

        {/* Hover tooltip */}
        {hovered && (
          <div className="absolute top-2 right-2 px-2.5 py-1.5 rounded bg-[#071830]/95 border border-blue-400/50 text-[11px] text-white shadow-lg">
            <div className="font-bold text-amber-300">{hovered.name}</div>
            <div className="font-mono text-[10px] text-sky-200">
              Lat: {hovered.lat.toFixed(6)}° | Lon: {hovered.lon.toFixed(6)}°
            </div>
            {hovered.description && <div className="text-[10px] text-slate-300 mt-0.5">{hovered.description}</div>}
          </div>
        )}
      </div>
    </div>
  );
};
