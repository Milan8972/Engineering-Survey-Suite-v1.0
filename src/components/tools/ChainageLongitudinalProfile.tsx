import React from 'react';
import {
  Area,
  Brush,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, AlertCircle, RotateCcw } from 'lucide-react';
import {
  formatChainage,
  LongitudinalProfilePoint,
  LongitudinalProfileResult,
} from '../../services/coordinateMath';

interface ChainageLongitudinalProfileProps {
  profile: LongitudinalProfileResult;
  alignmentTitle: string;
  heightPx: number;
  selectedStationIndex: number | null;
  onSelectStationIndex: (index: number | null) => void;
  showDesignLine: boolean;
  onToggleDesignLine: (enabled: boolean) => void;
  designStartRlInput: string;
  onDesignStartRlChange: (val: string) => void;
  designGradePctInput: string;
  onDesignGradePctChange: (val: string) => void;
  onSyncDesignToGroundStart: () => void;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: LongitudinalProfilePoint }>;
  showDesignLine: boolean;
}

const LongitudinalProfileTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  showDesignLine,
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  const gradeStr =
    pt.gradePct === null
      ? 'Start Station'
      : `${pt.gradePct >= 0 ? '+' : ''}${pt.gradePct.toFixed(2)}%`;

  return (
    <div className="bg-slate-950/95 text-white border border-slate-700 rounded-md shadow-lg px-3 py-2 text-[11px] min-w-[215px]">
      <div className="flex items-center justify-between gap-3 border-b border-slate-700/80 pb-1 mb-1.5">
        <span className="font-mono font-bold text-amber-300">{pt.chainageLabel}</span>
        <span className="font-mono text-slate-300">Stn #{pt.index}</span>
      </div>

      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-sky-300 font-sans">Ground RL (EG):</span>
          <span className="font-bold text-white">{pt.groundElevation.toFixed(3)} m</span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-300 font-sans">Segment Grade:</span>
          <span
            className={
              pt.gradePct === null
                ? 'text-slate-400'
                : pt.gradePct > 0
                ? 'text-emerald-300'
                : pt.gradePct < 0
                ? 'text-rose-300'
                : 'text-slate-200'
            }
          >
            {gradeStr}
          </span>
        </div>

        {pt.index > 1 && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-300 font-sans">Step ΔZ / Dist:</span>
            <span className="text-slate-200">
              {pt.deltaElevation >= 0 ? '+' : ''}
              {pt.deltaElevation.toFixed(3)} m / {pt.segmentLength.toFixed(1)} m
            </span>
          </div>
        )}

        {showDesignLine && pt.designElevation !== null && pt.cutFillDelta !== null && (
          <>
            <div className="flex items-center justify-between gap-4 border-t border-slate-800 pt-1 mt-1">
              <span className="text-amber-300 font-sans">Design RL (FG):</span>
              <span className="font-semibold text-amber-200">
                {pt.designElevation.toFixed(3)} m
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-slate-300 font-sans">Offset (FG − EG):</span>
              <span
                className={
                  pt.cutFillDelta >= 0 ? 'font-bold text-emerald-300' : 'font-bold text-rose-300'
                }
              >
                {pt.cutFillDelta >= 0 ? 'Fill +' : 'Cut '}
                {pt.cutFillDelta.toFixed(3)} m
              </span>
            </div>
          </>
        )}

        <div className="flex items-center justify-between gap-3 border-t border-slate-800 pt-1 mt-1 text-[10px] text-slate-400">
          <span>E {pt.easting.toFixed(2)}</span>
          <span>N {pt.northing.toFixed(2)}</span>
        </div>
      </div>
    </div>
  );
};

export const ChainageLongitudinalProfile: React.FC<ChainageLongitudinalProfileProps> = ({
  profile,
  alignmentTitle,
  heightPx,
  selectedStationIndex,
  onSelectStationIndex,
  showDesignLine,
  onToggleDesignLine,
  designStartRlInput,
  onDesignStartRlChange,
  designGradePctInput,
  onDesignGradePctChange,
  onSyncDesignToGroundStart,
}) => {
  const { points, summary, yDomain } = profile;
  const selectedPoint =
    selectedStationIndex !== null
      ? points.find((p) => p.index === selectedStationIndex) || null
      : null;

  return (
    <div className="ess-panel flex flex-col overflow-hidden">
      {/* Header Bar */}
      <div className="ess-panel-header px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Activity className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span className="text-xs font-bold">
            Ground Profile &amp; Longitudinal Section ({alignmentTitle})
          </span>
        </div>
        {points.length > 0 && (
          <div className="text-[11px] font-mono tabular-nums text-amber-200 flex items-center gap-2">
            <span>Min {summary.minElevation.toFixed(3)} m</span>
            <span className="text-sky-300">·</span>
            <span>Max {summary.maxElevation.toFixed(3)} m</span>
            <span className="text-sky-300">·</span>
            <span>
              ΔZ {summary.netElevationChange >= 0 ? '+' : ''}
              {summary.netElevationChange.toFixed(3)} m
            </span>
            <span className="text-sky-300">·</span>
            <span>Max Grade {summary.maxAbsGradePct.toFixed(2)}%</span>
          </div>
        )}
      </div>

      {/* Controls & Inline Legend Strip */}
      <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={showDesignLine}
              onChange={(e) => onToggleDesignLine(e.target.checked)}
            />
            <span>Overlay Design FG Line</span>
          </label>

          {showDesignLine && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1 text-slate-700">
                <span>Start RL (m):</span>
                <input
                  type="number"
                  step="0.1"
                  value={designStartRlInput}
                  onChange={(e) => onDesignStartRlChange(e.target.value)}
                  className="ess-input w-20 px-1.5 py-0.5 text-[11px] font-mono tabular-nums"
                />
              </label>
              <label className="flex items-center gap-1 text-slate-700">
                <span>Grade (%):</span>
                <input
                  type="number"
                  step="0.05"
                  value={designGradePctInput}
                  onChange={(e) => onDesignGradePctChange(e.target.value)}
                  className="ess-input w-16 px-1.5 py-0.5 text-[11px] font-mono tabular-nums"
                />
              </label>
              <button
                type="button"
                onClick={onSyncDesignToGroundStart}
                title="Match Start RL to first station Ground Elevation"
                className="ess-btn-white px-2 py-0.5 rounded text-[10px] font-semibold flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                Match EG
              </button>
            </div>
          )}
        </div>

        {/* Inline Legend (No pills) */}
        <div className="flex items-center gap-3 text-[11px] text-slate-700">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block w-3 h-0.5 bg-[#0f4c81]" />
            <span>Ground RL (EG)</span>
          </span>
          {showDesignLine && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-3 h-0.5 border-t-2 border-dashed border-[#d97706]" />
              <span>Design FG</span>
            </span>
          )}
          {selectedPoint && (
            <button
              type="button"
              onClick={() => onSelectStationIndex(null)}
              className="font-mono font-semibold text-blue-800 hover:underline"
              title="Clear selected station marker"
            >
              Stn {selectedPoint.chainageLabel} ×
            </button>
          )}
        </div>
      </div>

      {/* Zero-Elevation Flat Datum Notice */}
      {points.length > 0 && !summary.hasNonZeroElevation && (
        <div className="px-3 py-1 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-950 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          <span>
            Active 2D alignment vertices have Z = 0.000 m across all stations. Load or paste alignment coordinates with an Elevation (Z/RL) column from the Data Sheet, or select an alignment with 3D ground levels to view terrain relief.
          </span>
        </div>
      )}

      {/* Recharts Canvas */}
      <div className="px-2 pt-2 pb-1 bg-white">
        {points.length < 2 ? (
          <div
            style={{ height: heightPx }}
            className="w-full flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-300 rounded bg-slate-50"
          >
            Generate at least 2 chainage stations along a valid alignment to render the longitudinal section profile.
          </div>
        ) : (
          <div style={{ width: '100%', height: heightPx }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={points}
                margin={{ top: 10, right: 18, left: 4, bottom: 8 }}
                onClick={(state) => {
                  const idx = state?.activeTooltipIndex;
                  if (typeof idx === 'number' && points[idx]) {
                    const stnIdx = points[idx].index;
                    onSelectStationIndex(selectedStationIndex === stnIdx ? null : stnIdx);
                  }
                }}
              >
                <defs>
                  <linearGradient id="groundElevationFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0f4c81" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#0f4c81" stopOpacity={0.04} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                <XAxis
                  dataKey="chainageMeters"
                  type="number"
                  domain={['dataMin', 'dataMax']}
                  tickCount={Math.min(8, points.length)}
                  tickFormatter={(val) => formatChainage(Number(val), 0)}
                  tick={{
                    fontSize: 10.5,
                    fill: '#334155',
                    fontFamily: 'JetBrains Mono, ui-monospace, monospace',
                  }}
                  stroke="#64748b"
                />
                <YAxis
                  domain={yDomain}
                  width={62}
                  tickFormatter={(val) => Number(val).toFixed(2)}
                  tick={{
                    fontSize: 10.5,
                    fill: '#334155',
                    fontFamily: 'JetBrains Mono, ui-monospace, monospace',
                  }}
                  stroke="#64748b"
                  label={{
                    value: 'RL (m)',
                    angle: -90,
                    position: 'insideLeft',
                    offset: 6,
                    style: { fontSize: 10.5, fill: '#475569', fontWeight: 600 },
                  }}
                />
                <Tooltip content={<LongitudinalProfileTooltip showDesignLine={showDesignLine} />} />

                {selectedPoint && (
                  <ReferenceLine
                    x={selectedPoint.chainageMeters}
                    stroke="#d97706"
                    strokeWidth={1.75}
                    strokeDasharray="4 2"
                  />
                )}

                <Area
                  type="monotone"
                  dataKey="groundElevation"
                  name="Ground RL (EG)"
                  stroke="#0f4c81"
                  strokeWidth={2.25}
                  fill="url(#groundElevationFill)"
                  isAnimationActive={false}
                  dot={
                    points.length <= 45
                      ? { r: 2.8, fill: '#0f4c81', stroke: '#ffffff', strokeWidth: 1.2 }
                      : false
                  }
                  activeDot={{ r: 5, fill: '#d97706', stroke: '#ffffff', strokeWidth: 2 }}
                />

                {showDesignLine && (
                  <Line
                    type="linear"
                    dataKey="designElevation"
                    name="Design FG"
                    stroke="#d97706"
                    strokeWidth={2}
                    strokeDasharray="6 3"
                    dot={false}
                    activeDot={{ r: 4.5, fill: '#d97706', stroke: '#ffffff', strokeWidth: 1.5 }}
                    isAnimationActive={false}
                  />
                )}

                {points.length > 24 && (
                  <Brush
                    dataKey="chainageLabel"
                    height={18}
                    stroke="#0f4c81"
                    fill="#f1f5f9"
                    travellerWidth={8}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Engineering Section Telemetry Strip */}
      {points.length >= 2 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-slate-200 border-t border-slate-200 bg-slate-50/90 text-[11px]">
          <div className="px-3 py-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Start → End RL
            </div>
            <div className="font-mono tabular-nums font-bold text-slate-900">
              {summary.startElevation.toFixed(3)} → {summary.endElevation.toFixed(3)} m
            </div>
          </div>
          <div className="px-3 py-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Relief Span (ΔZ)
            </div>
            <div className="font-mono tabular-nums font-bold text-slate-900">
              {summary.elevationSpan.toFixed(3)} m ({summary.minElevation.toFixed(2)}–
              {summary.maxElevation.toFixed(2)})
            </div>
          </div>
          <div className="px-3 py-1.5">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Climb / Drop
            </div>
            <div className="font-mono tabular-nums font-bold text-slate-900">
              <span className="text-emerald-700">+{summary.totalClimb.toFixed(3)}</span>
              {' / '}
              <span className="text-rose-700">-{summary.totalDrop.toFixed(3)} m</span>
            </div>
          </div>
          <div className="px-3 py-1.5">
            {showDesignLine ? (
              <>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Section Cut / Fill Area
                </div>
                <div className="font-mono tabular-nums font-bold text-slate-900">
                  <span className="text-rose-700">C {summary.totalCutAreaApprox.toFixed(1)}</span>
                  {' / '}
                  <span className="text-emerald-700">F {summary.totalFillAreaApprox.toFixed(1)} m²</span>
                </div>
              </>
            ) : (
              <>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Max Segment Grade
                </div>
                <div className="font-mono tabular-nums font-bold text-blue-900">
                  {summary.maxAbsGradePct.toFixed(2)}%
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
