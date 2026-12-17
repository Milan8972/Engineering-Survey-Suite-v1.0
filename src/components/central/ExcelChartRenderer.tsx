import React from 'react';
import { ExcelChartService } from '../../services/excel';
import { ExcelChartSpec, ExcelWorkbookModel, ExcelWorksheetModel } from '../../services/excel/types';

interface ExcelChartRendererProps {
  workbook: ExcelWorkbookModel;
  sheet: ExcelWorksheetModel;
  chart: ExcelChartSpec;
  onRemove?: () => void;
}

export const ExcelChartRenderer: React.FC<ExcelChartRendererProps> = ({
  workbook,
  sheet,
  chart,
  onRemove,
}) => {
  const { categories, seriesData } = ExcelChartService.extractChartSeriesData(workbook, sheet, chart);
  const count = Math.max(1, categories.length);
  const allVals = seriesData.flatMap((s) => s.values);
  const minVal = Math.min(0, ...allVals);
  const maxVal = Math.max(1, ...allVals);
  const span = Math.max(1e-6, maxVal - minVal);

  const W = 460;
  const H = 220;
  const padL = 48;
  const padR = 16;
  const padT = 26;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const yPos = (v: number) => padT + plotH - ((v - minVal) / span) * plotH;

  return (
    <div className="bg-white border border-blue-200 rounded-lg overflow-hidden shadow-sm">
      <div className="px-3 py-1.5 bg-[#e7f0fc] border-b border-blue-200 flex items-center justify-between gap-2 text-xs">
        <div className="font-extrabold text-blue-950 truncate">
          {chart.title} <span className="font-mono text-[10px] text-slate-600">({chart.type.toUpperCase()})</span>
        </div>
        {onRemove && (
          <button
            type="button"
            onClick={onRemove}
            className="text-[10px] font-bold text-red-700 hover:underline shrink-0"
          >
            Remove Chart
          </button>
        )}
      </div>

      <div className="p-2">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[195px]">
          {/* Horizontal grid lines */}
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = padT + t * plotH;
            const v = maxVal - t * span;
            return (
              <g key={t}>
                <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#e2e8f0" strokeWidth="1" />
                {chart.type !== 'pie' && chart.type !== 'doughnut' && (
                  <text x={padL - 5} y={y + 3} textAnchor="end" fontSize="9" fill="#64748b" fontFamily="JetBrains Mono, monospace">
                    {v.toFixed(1)}
                  </text>
                )}
              </g>
            );
          })}

          {chart.type === 'pie' || chart.type === 'doughnut' ? (
            (() => {
              const vals = seriesData[0]?.values || [1];
              const total = vals.reduce((a, b) => a + Math.max(0, b), 0) || 1;
              let startAngle = -Math.PI / 2;
              const cx = W / 2;
              const cy = H / 2 - 4;
              const rOuter = 74;
              const rInner = chart.type === 'doughnut' ? 38 : 0;
              const palette = ['#1D4ED8', '#16A34A', '#D97706', '#DC2626', '#7C3AED', '#0891B2'];
              return vals.map((v, i) => {
                const slice = (Math.max(0, v) / total) * Math.PI * 2;
                const endAngle = startAngle + slice;
                const x1 = cx + rOuter * Math.cos(startAngle);
                const y1 = cy + rOuter * Math.sin(startAngle);
                const x2 = cx + rOuter * Math.cos(endAngle);
                const y2 = cy + rOuter * Math.sin(endAngle);
                const xi1 = cx + rInner * Math.cos(endAngle);
                const yi1 = cy + rInner * Math.sin(endAngle);
                const xi2 = cx + rInner * Math.cos(startAngle);
                const yi2 = cy + rInner * Math.sin(startAngle);
                const large = slice > Math.PI ? 1 : 0;
                const d =
                  rInner > 0
                    ? `M ${x1} ${y1} A ${rOuter} ${rOuter} 0 ${large} 1 ${x2} ${y2} L ${xi1} ${yi1} A ${rInner} ${rInner} 0 ${large} 0 ${xi2} ${yi2} Z`
                    : `M ${cx} ${cy} L ${x1} ${y1} A ${rOuter} ${rOuter} 0 ${large} 1 ${x2} ${y2} Z`;
                startAngle = endAngle;
                return <path key={i} d={d} fill={palette[i % palette.length]} stroke="#ffffff" strokeWidth="1.5" />;
              });
            })()
          ) : chart.type === 'line' || chart.type === 'area' || chart.type === 'scatter' ? (
            seriesData.map((ser) => {
              const pts = ser.values.map((v, idx) => {
                const x = padL + ((idx + 0.5) / count) * plotW;
                const y = yPos(v);
                return { x, y, v };
              });
              const poly = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
              const areaPath =
                chart.type === 'area' && pts.length > 0
                  ? `M ${pts[0].x} ${yPos(minVal)} ${pts.map((p) => `L ${p.x} ${p.y}`).join(' ')} L ${pts[pts.length - 1].x} ${yPos(minVal)} Z`
                  : '';
              return (
                <g key={ser.name}>
                  {areaPath && <path d={areaPath} fill={ser.color} fillOpacity="0.18" />}
                  {chart.type !== 'scatter' && (
                    <polyline points={poly} fill="none" stroke={ser.color} strokeWidth="2.2" strokeLinejoin="round" />
                  )}
                  {pts.map((p, idx) => (
                    <circle key={idx} cx={p.x} cy={p.y} r="3.2" fill={ser.color} stroke="#ffffff" strokeWidth="1" />
                  ))}
                </g>
              );
            })
          ) : (
            // Column / Bar / Combo
            categories.map((_, idx) => {
              const groupW = plotW / count;
              const barW = Math.max(6, (groupW * 0.72) / Math.max(1, seriesData.length));
              const xBase = padL + idx * groupW + groupW * 0.14;
              return seriesData.map((ser, sIdx) => {
                const v = ser.values[idx] ?? 0;
                const yTop = Math.min(yPos(v), yPos(0));
                const h = Math.max(2, Math.abs(yPos(0) - yPos(v)));
                return (
                  <rect
                    key={`${idx}-${sIdx}`}
                    x={xBase + sIdx * barW}
                    y={yTop}
                    width={Math.max(4, barW - 2)}
                    height={h}
                    fill={ser.color}
                    rx="1.5"
                  />
                );
              });
            })
          )}

          {/* Category labels */}
          {chart.type !== 'pie' &&
            chart.type !== 'doughnut' &&
            categories.slice(0, 12).map((cat, idx) => {
              const x = padL + ((idx + 0.5) / count) * plotW;
              return (
                <text
                  key={idx}
                  x={x}
                  y={H - 16}
                  textAnchor="middle"
                  fontSize="8.5"
                  fill="#334155"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {cat.slice(0, 10)}
                </text>
              );
            })}
        </svg>

        {chart.showLegend && (
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-[10px] text-slate-700">
            {seriesData.map((s) => (
              <span key={s.name} className="inline-flex items-center gap-1.5 font-semibold">
                <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: s.color }} />
                {s.name}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
