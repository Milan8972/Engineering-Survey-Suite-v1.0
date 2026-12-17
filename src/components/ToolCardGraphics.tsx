import React from 'react';
import { ToolId } from '../types/survey';

/**
 * Authentic mini AutoCAD-style preview thumbnails for the 10 Dashboard Tool Cards,
 * matching the supplied Engineering Survey Suite v1.0 dashboard reference image.
 */
export const ToolCardGraphic: React.FC<{ toolId: ToolId }> = ({ toolId }) => {
  switch (toolId) {
    case 'tool-01':
      return (
        <svg viewBox="0 0 220 76" className="w-full h-[68px] rounded-md bg-[#091526] border border-[#1d3a63]">
          <g stroke="#173052" strokeWidth="0.6">
            <line x1="0" y1="25" x2="220" y2="25" />
            <line x1="0" y1="50" x2="220" y2="50" />
            <line x1="55" y1="0" x2="55" y2="76" />
            <line x1="110" y1="0" x2="110" y2="76" />
            <line x1="165" y1="0" x2="165" y2="76" />
          </g>
          <polyline points="35,62 66,40 98,18" fill="none" stroke="#9333ea" strokeWidth="1.5" strokeDasharray="3 2" />
          {[
            { x: 98, y: 18, lbl: 'P1  100.000' },
            { x: 66, y: 40, lbl: 'P2  200.000' },
            { x: 35, y: 62, lbl: 'P3  300.000' },
          ].map((p) => (
            <g key={p.lbl}>
              <line x1={p.x - 4} y1={p.y} x2={p.x + 4} y2={p.y} stroke="#e879f9" strokeWidth="1.6" />
              <line x1={p.x} y1={p.y - 4} x2={p.x} y2={p.y + 4} stroke="#e879f9" strokeWidth="1.6" />
              <text x={p.x + 10} y={p.y + 4} fill="#f8fafc" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                {p.lbl}
              </text>
            </g>
          ))}
        </svg>
      );

    case 'tool-02':
      return (
        <svg viewBox="0 0 220 76" className="w-full h-[68px] rounded-md bg-[#091526] border border-[#1d3a63]">
          <polyline
            points="22,56 64,34 106,46 144,24 182,30 202,14"
            fill="none"
            stroke="#facc15"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          {[
            [22, 56],
            [64, 34],
            [106, 46],
            [144, 24],
            [182, 30],
            [202, 14],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="3.6" fill="#facc15" stroke="#ffffff" strokeWidth="1.2" />
          ))}
        </svg>
      );

    case 'tool-03':
      return (
        <svg viewBox="0 0 220 76" className="w-full h-[68px] rounded-md bg-[#091526] border border-[#1d3a63]">
          <line x1="28" y1="56" x2="188" y2="56" stroke="#38bdf8" strokeWidth="1.3" strokeDasharray="4 3" />
          <line x1="188" y1="56" x2="188" y2="20" stroke="#38bdf8" strokeWidth="1.3" strokeDasharray="4 3" />
          <line x1="28" y1="56" x2="188" y2="20" stroke="#f8fafc" strokeWidth="2.2" />
          <circle cx="28" cy="56" r="4.5" fill="#ef4444" stroke="#fff" strokeWidth="1.2" />
          <circle cx="188" cy="20" r="4.5" fill="#ef4444" stroke="#fff" strokeWidth="1.2" />
          <text x="18" y="45" fill="#f87171" fontSize="10" fontWeight="700">P1</text>
          <text x="178" y="13" fill="#f87171" fontSize="10" fontWeight="700">P2</text>
          <text x="108" y="31" textAnchor="middle" fill="#fde047" fontSize="10" fontWeight="700" fontFamily="JetBrains Mono, monospace" transform="rotate(-12.5 108 31)">
            D = 250.764 m
          </text>
          <text x="108" y="69" textAnchor="middle" fill="#7dd3fc" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
            ΔE &nbsp;·&nbsp; ΔN
          </text>
        </svg>
      );

    case 'tool-04':
      return (
        <svg viewBox="0 0 220 76" className="w-full h-[68px] rounded-md bg-[#091526] border border-[#1d3a63]">
          <path d="M 36 22 C 20 26, 20 50, 36 56" fill="none" stroke="#22c55e" strokeWidth="3" />
          <polygon points="36,16 44,22 36,28" fill="#22c55e" />
          <polygon points="36,50 44,56 36,62" fill="#22c55e" />
          <rect x="64" y="10" width="136" height="24" rx="5" fill="#e2e8f0" />
          <text x="132" y="25" textAnchor="middle" fill="#0f172a" fontSize="10.5" fontWeight="800" fontFamily="JetBrains Mono, monospace">
            UTM (E, N)
          </text>
          <rect x="64" y="42" width="136" height="24" rx="5" fill="#e2e8f0" />
          <text x="132" y="57" textAnchor="middle" fill="#0f172a" fontSize="10" fontWeight="800" fontFamily="JetBrains Mono, monospace">
            Lat / Long (WGS84)
          </text>
        </svg>
      );

    case 'tool-05':
      return (
        <svg viewBox="0 0 220 76" className="w-full h-[68px] rounded-md bg-[#091526] border border-[#1d3a63]">
          <rect x="24" y="14" width="60" height="48" rx="6" fill="#1d4ed8" stroke="#60a5fa" strokeWidth="1.5" />
          <text x="54" y="43" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="800">KML</text>
          <path d="M 96 38 L 122 38" stroke="#22d3ee" strokeWidth="3.5" />
          <polygon points="120,31 130,38 120,45" fill="#22d3ee" />
          <rect x="136" y="14" width="60" height="48" rx="6" fill="#6d28d9" stroke="#a78bfa" strokeWidth="1.5" />
          <text x="166" y="43" textAnchor="middle" fill="#ffffff" fontSize="13" fontWeight="800">KMZ</text>
        </svg>
      );

    case 'tool-06':
      return (
        <svg viewBox="0 0 220 76" className="w-full h-[68px] rounded-md bg-[#091526] border border-[#1d3a63]">
          <path d="M 16 56 Q 80 34, 140 32 T 206 16" fill="none" stroke="#f8fafc" strokeWidth="2.2" />
          {[
            { x: 24, y: 53, lbl: '0+000' },
            { x: 80, y: 38, lbl: '0+100' },
            { x: 136, y: 31, lbl: '0+200' },
            { x: 190, y: 20, lbl: '0+300' },
          ].map((s) => (
            <g key={s.lbl}>
              <line x1={s.x - 2} y1={s.y - 7} x2={s.x + 2} y2={s.y + 7} stroke="#e879f9" strokeWidth="1.8" />
              <circle cx={s.x} cy={s.y} r="2.8" fill="#facc15" />
              <text x={s.x} y={s.y + 18} textAnchor="middle" fill="#f8fafc" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
                {s.lbl}
              </text>
            </g>
          ))}
        </svg>
      );

    case 'tool-07':
      return (
        <svg viewBox="0 0 220 76" className="w-full h-[68px] rounded-md bg-[#091526] border border-[#1d3a63]">
          <line x1="28" y1="30" x2="28" y2="62" stroke="#94a3b8" strokeWidth="1.4" />
          <line x1="192" y1="30" x2="192" y2="62" stroke="#94a3b8" strokeWidth="1.4" />
          <line x1="28" y1="46" x2="192" y2="46" stroke="#22d3ee" strokeWidth="2" />
          <polygon points="28,46 38,41 38,51" fill="#22d3ee" />
          <polygon points="192,46 182,41 182,51" fill="#22d3ee" />
          <text x="110" y="34" textAnchor="middle" fill="#facc15" fontSize="13.5" fontWeight="800" fontFamily="JetBrains Mono, monospace">
            45.000 m
          </text>
        </svg>
      );

    case 'tool-08':
      return (
        <svg viewBox="0 0 220 76" className="w-full h-[68px] rounded-md bg-[#091526] border border-[#1d3a63]">
          <polyline points="18,56 46,32 76,46 104,22" fill="none" stroke="#facc15" strokeWidth="2.2" />
          {[
            [18, 56],
            [46, 32],
            [76, 46],
            [104, 22],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="3.2" fill="#22c55e" stroke="#fff" strokeWidth="1" />
          ))}
          <path d="M 116 38 L 138 38" stroke="#22c55e" strokeWidth="3" />
          <polygon points="136,32 145,38 136,44" fill="#22c55e" />
          <rect x="152" y="16" width="48" height="44" rx="5" fill="#15803d" stroke="#4ade80" strokeWidth="1.5" />
          <text x="176" y="44" textAnchor="middle" fill="#ffffff" fontSize="16" fontWeight="800">X</text>
        </svg>
      );

    case 'tool-09':
      return (
        <svg viewBox="0 0 220 76" className="w-full h-[68px] rounded-md bg-[#091526] border border-[#1d3a63]">
          <path d="M 16 54 Q 65 20, 114 38 T 204 22" fill="none" stroke="#475569" strokeWidth="1.4" />
          <path
            d="M 16 54 Q 65 20, 114 38 T 204 22"
            fill="none"
            stroke="#facc15"
            strokeWidth="5"
            strokeDasharray="14 8"
            strokeLinecap="round"
          />
          <text x="110" y="68" textAnchor="middle" fill="#f472b6" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
            ZIGZAG · CIRCLE · GAS · HV
          </text>
        </svg>
      );

    case 'tool-10':
      return (
        <svg viewBox="0 0 220 76" className="w-full h-[68px] rounded-md bg-[#091526] border border-[#1d3a63]">
          <polygon points="56,16 94,28 56,40 18,28" fill="#1d4ed8" stroke="#60a5fa" strokeWidth="1.5" />
          <polygon points="56,28 94,40 56,52 18,40" fill="#0369a1" stroke="#38bdf8" strokeWidth="1.5" />
          <polygon points="56,40 94,52 56,64 18,52" fill="#0f766e" stroke="#2dd4bf" strokeWidth="1.5" />
          <path d="M 106 38 L 132 38" stroke="#22c55e" strokeWidth="3" />
          <polygon points="130,32 140,38 130,44" fill="#22c55e" />
          <rect x="148" y="16" width="52" height="44" rx="5" fill="#15803d" stroke="#4ade80" strokeWidth="1.5" />
          <text x="174" y="44" textAnchor="middle" fill="#ffffff" fontSize="16" fontWeight="800">X</text>
        </svg>
      );

    case 'tool-11':
      return (
        <svg viewBox="0 0 220 76" className="w-full h-[68px] rounded-md bg-[#091526] border border-[#1d3a63]">
          <line x1="18" y1="20" x2="112" y2="20" stroke="#4ade80" strokeWidth="1.5" strokeDasharray="4 3" />
          <line x1="112" y1="28" x2="202" y2="28" stroke="#4ade80" strokeWidth="1.5" strokeDasharray="4 3" />
          <line x1="28" y1="20" x2="28" y2="54" stroke="#38bdf8" strokeWidth="1.4" />
          <line x1="112" y1="20" x2="112" y2="46" stroke="#f87171" strokeWidth="1.4" />
          <line x1="196" y1="28" x2="196" y2="50" stroke="#f87171" strokeWidth="1.4" />
          <polyline points="28,54 70,40 112,46 154,36 196,50" fill="none" stroke="#facc15" strokeWidth="2.2" />
          {[
            [28, 54],
            [70, 40],
            [112, 46],
            [154, 36],
            [196, 50],
          ].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="3" fill={i === 0 || i === 4 ? '#f97316' : '#38bdf8'} stroke="#fff" strokeWidth="1" />
          ))}
          <text x="110" y="68" textAnchor="middle" fill="#7dd3fc" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
            HI · RISE/FALL · ±12√K ADJ
          </text>
        </svg>
      );

    case 'tool-12':
      return (
        <svg viewBox="0 0 220 76" className="w-full h-[68px] rounded-md bg-[#091526] border border-[#1d3a63]">
          <rect x="16" y="14" width="56" height="40" rx="5" fill="#0f766e" stroke="#2dd4bf" strokeWidth="1.4" />
          <text x="44" y="38" textAnchor="middle" fill="#ffffff" fontSize="9.5" fontWeight="800" fontFamily="JetBrains Mono, monospace">01_IN</text>
          <path d="M 74 34 L 90 34" stroke="#2dd4bf" strokeWidth="2" />
          <rect x="92" y="14" width="56" height="40" rx="5" fill="#1d4ed8" stroke="#60a5fa" strokeWidth="1.4" />
          <text x="120" y="38" textAnchor="middle" fill="#ffffff" fontSize="9.5" fontWeight="800" fontFamily="JetBrains Mono, monospace">02_WRK</text>
          <path d="M 150 34 L 166 34" stroke="#2dd4bf" strokeWidth="2" />
          <rect x="168" y="14" width="38" height="40" rx="5" fill="#15803d" stroke="#4ade80" strokeWidth="1.4" />
          <text x="187" y="38" textAnchor="middle" fill="#ffffff" fontSize="9.5" fontWeight="800" fontFamily="JetBrains Mono, monospace">OUT</text>
          <text x="110" y="68" textAnchor="middle" fill="#5eead4" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
            PROJECT · CRS · DWG · JSON
          </text>
        </svg>
      );

    case 'tool-13':
      return (
        <svg viewBox="0 0 220 76" className="w-full h-[68px] rounded-md bg-[#091526] border border-[#1d3a63]">
          <rect x="18" y="14" width="54" height="36" rx="5" fill="#14532d" stroke="#22c55e" strokeWidth="1.4" />
          <text x="45" y="36" textAnchor="middle" fill="#86efac" fontSize="10" fontWeight="800" fontFamily="JetBrains Mono, monospace">VALID</text>
          <rect x="83" y="14" width="54" height="36" rx="5" fill="#78350f" stroke="#f59e0b" strokeWidth="1.4" />
          <text x="110" y="36" textAnchor="middle" fill="#fde68a" fontSize="10" fontWeight="800" fontFamily="JetBrains Mono, monospace">WARN</text>
          <rect x="148" y="14" width="54" height="36" rx="5" fill="#7f1d1d" stroke="#ef4444" strokeWidth="1.4" />
          <text x="175" y="36" textAnchor="middle" fill="#fca5a5" fontSize="10" fontWeight="800" fontFamily="JetBrains Mono, monospace">ERROR</text>
          <text x="110" y="66" textAnchor="middle" fill="#fcd34d" fontSize="8.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
            QC AUDIT · EDIT · 7-SHEET
          </text>
        </svg>
      );
  }
};
