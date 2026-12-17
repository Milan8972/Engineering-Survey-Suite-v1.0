import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Layers,
  Moon,
  Play,
  RotateCcw,
  Save,
  Search,
  Sun,
  Trash2,
} from 'lucide-react';
import { useSuite } from '../context/SuiteContext';
import { BANNER_HIGHWAY_IMG, DEFAULT_SETTINGS, TOOLS_CATALOG } from '../data/toolsCatalog';
import { exportMultiSheetExcel } from '../services/excelService';
import { exportTableToPdf } from '../services/pdfExportService';
import { SuiteSettings, ToolDefinition } from '../types/survey';
import { ToolCardGraphic } from './ToolCardGraphics';



const ToolCard: React.FC<{ tool: ToolDefinition }> = ({ tool }) => {
  const { navigate } = useSuite();

  return (
    <div
      onClick={() => navigate(tool.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          navigate(tool.id);
        }
      }}
      className="group bg-[var(--cad-card)] hover:bg-[var(--cad-card-hover)] border border-[var(--cad-border)] hover:border-blue-500 rounded-md p-2.5 flex flex-col justify-between transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500"
    >
      <div>
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`w-6 h-6 rounded ${tool.badgeBg} text-white font-mono font-bold text-[11px] flex items-center justify-center shrink-0`}
            >
              {tool.number}
            </div>
            <h3 className="text-[12.5px] font-bold text-[var(--cad-text)] leading-tight line-clamp-2">
              {tool.name}
            </h3>
          </div>
        </div>

        <ToolCardGraphic toolId={tool.id} />

        <p className="mt-2 text-[11px] leading-snug text-[var(--cad-text-secondary)] min-h-[28px]">
          {tool.cardDescription}
        </p>
      </div>

      <div className="mt-2 pt-1.5 border-t border-[var(--cad-border-subtle)] flex items-center justify-between text-[11px]">
        <span className="font-mono text-[10px] text-[var(--cad-text-muted)] uppercase">{tool.category}</span>
        <span className="font-semibold text-blue-400 group-hover:text-blue-300 flex items-center gap-1">
          Open <Play className="w-3 h-3 fill-current" />
        </span>
      </div>
    </div>
  );
};

export const MainDashboardView: React.FC = () => {
  const { navigate, openProjectManager } = useSuite();

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0C223A] flex flex-col items-center justify-center px-6 py-8">
      {/* 1. Background Highway, Mountain & Total Station Photo Blended in Engineering Navy */}
      <img
        src={BANNER_HIGHWAY_IMG}
        alt=""
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-right pointer-events-none select-none opacity-75"
        style={{ filter: 'brightness(0.56) contrast(1.2) saturate(0.75)' }}
      />
      {/* Cool Deep Navy Color-Grading Overlay */}
      <div
        className="absolute inset-0 pointer-events-none mix-blend-color"
        style={{ background: '#0E396B' }}
      />
      {/* Atmospheric Vignette Scrim preserving left contrast & right total station */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(95deg, #091B30 0%, rgba(12, 34, 58, 0.94) 38%, rgba(12, 34, 58, 0.62) 66%, rgba(9, 25, 44, 0.35) 100%)',
        }}
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(9, 25, 44, 0.65) 0%, transparent 25%, transparent 65%, rgba(8, 22, 38, 0.92) 100%)',
        }}
      />

      {/* 2. Subtle Blue Surveying Measurement Reticle SVG */}
      <svg
        viewBox="0 0 320 320"
        className="absolute right-[13%] top-[24%] w-[260px] h-[260px] pointer-events-none select-none opacity-35"
        fill="none"
      >
        <circle cx="160" cy="160" r="82" stroke="#2D8FEF" strokeWidth="1" />
        <circle cx="160" cy="160" r="56" stroke="#2D8FEF" strokeWidth="0.9" strokeDasharray="4 4" />
        <circle cx="160" cy="160" r="24" stroke="#38A5FF" strokeWidth="1.1" />
        <circle cx="160" cy="160" r="4" stroke="#60B6FF" strokeWidth="1.2" />
        <line x1="25" y1="160" x2="295" y2="160" stroke="#2D8FEF" strokeWidth="0.9" />
        <line x1="160" y1="25" x2="160" y2="295" stroke="#2D8FEF" strokeWidth="0.9" />
        <line x1="102" y1="102" x2="122" y2="122" stroke="#2D8FEF" strokeWidth="0.9" />
        <line x1="218" y1="102" x2="198" y2="122" stroke="#2D8FEF" strokeWidth="0.9" />
        <line x1="102" y1="218" x2="122" y2="198" stroke="#2D8FEF" strokeWidth="0.9" />
        <line x1="218" y1="218" x2="198" y2="198" stroke="#2D8FEF" strokeWidth="0.9" />
      </svg>

      {/* 3. Topographic Wireframe Contour Mesh Along Bottom */}
      <svg
        viewBox="0 0 1200 170"
        preserveAspectRatio="none"
        className="absolute bottom-0 left-0 right-0 w-full h-[135px] sm:h-[160px] pointer-events-none select-none"
        fill="none"
      >
        <defs>
          <linearGradient id="essContourStroke" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#1D68B8" stopOpacity="0.25" />
            <stop offset="35%" stopColor="#2A8BE5" stopOpacity="0.55" />
            <stop offset="70%" stopColor="#257CD1" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#1A5BA3" stopOpacity="0.3" />
          </linearGradient>
          <linearGradient id="essContourFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#154D8C" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#071321" stopOpacity="0.85" />
          </linearGradient>
        </defs>
        <path
          d="M0,120 C140,85 240,145 390,110 C530,78 650,142 810,98 C960,58 1080,112 1200,72 L1200,170 L0,170 Z"
          fill="url(#essContourFill)"
        />
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          const yOffset = i * 11;
          const amp = (i % 2 === 0 ? 1 : -1) * (6 + i * 2);
          return (
            <path
              key={i}
              d={`M-20,${98 + yOffset} C160,${60 + amp + yOffset} 280,${138 - amp + yOffset} 460,${94 + yOffset} C640,${52 + amp + yOffset} 820,${135 - amp + yOffset} 1020,${82 + yOffset} C1110,${64 + yOffset} 1165,${74 + yOffset} 1220,${66 + yOffset}`}
              stroke="url(#essContourStroke)"
              strokeWidth={i === 0 ? '1.35' : '0.85'}
            />
          );
        })}
        {[120, 260, 410, 560, 720, 880, 1040].map((x, idx) => (
          <path
            key={x}
            d={`M${x},170 Q${x + (idx % 2 === 0 ? 18 : -18)},122 ${x + (idx % 2 === 0 ? 34 : -26)},88`}
            stroke="#2270BF"
            strokeOpacity="0.22"
            strokeWidth="0.75"
          />
        ))}
      </svg>

      {/* 4. CENTERED HERO BRAND LOCKUP + 4 QUICK-ACCESS CARDS */}
      <div className="relative z-10 w-full max-w-[820px] flex flex-col items-center -mt-6">
        {/* E-Logo + Vertical Divider + Title + v1.0 Badge */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6">
          {/* Dynamic Geometric Blue E Logo with Curved Orbital Swoosh */}
          <svg viewBox="0 0 110 100" className="w-[82px] h-[76px] sm:w-[92px] sm:h-[84px] shrink-0 drop-shadow-[0_6px_18px_rgba(7,139,238,0.35)]" fill="none">
            <defs>
              <linearGradient id="essHeroBlue" x1="15" y1="10" x2="90" y2="85" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#35A8FF" />
                <stop offset="100%" stopColor="#077CE3" />
              </linearGradient>
              <linearGradient id="essSwoosh" x1="8" y1="78" x2="96" y2="38" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#E2E8F0" />
                <stop offset="65%" stopColor="#93C5FD" />
                <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.1" />
              </linearGradient>
            </defs>
            {/* Geometric slanted bold E */}
            <path
              d="M36 16H82L77.5 29H46.5L43.5 39H71L66.8 52H39.2L35.8 63.5H70.5L66 76.5H20L36 16Z"
              fill="url(#essHeroBlue)"
            />
            {/* Orbital curved arc */}
            <path
              d="M16 42C8 56 12 78 36 82C58 86 84 68 96 42C80 65 55 77 35 73C19 70 15 56 20 42Z"
              fill="url(#essSwoosh)"
            />
          </svg>

          <div className="hidden sm:block w-px h-[86px] bg-white/25 shrink-0" />

          <div className="text-center sm:text-left">
            <h1 className="text-[34px] sm:text-[46px] font-bold text-[#F5F7FA] leading-[1.04] tracking-tight">
              Engineering
            </h1>
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 mt-0.5">
              <span className="text-[34px] sm:text-[46px] font-bold text-[#148EF8] leading-[1.04] tracking-tight">
                Survey Suite
              </span>
              <span className="inline-flex items-center px-3 py-0.5 rounded-full border border-[#94A3B8]/65 text-[#E2E8F0] text-sm font-medium bg-[#0E2744]/65">
                v1.0
              </span>
            </div>
          </div>
        </div>

        {/* Tracked Horizontal Subtitle Divider */}
        <div className="w-full max-w-[740px] flex items-center justify-center gap-3 sm:gap-4 mt-5">
          <div className="flex-1 h-px bg-gradient-to-r from-transparent to-[#2079D0]" />
          <div className="text-[10.5px] sm:text-xs font-medium tracking-[0.2em] text-[#D8E3EE] whitespace-nowrap">
            SURVEY &nbsp;|&nbsp; ALIGNMENT &nbsp;|&nbsp; CALCULATION &nbsp;|&nbsp; AUTODESK INTEGRATION
          </div>
          <div className="flex-1 h-px bg-gradient-to-l from-transparent to-[#2079D0]" />
        </div>

        {/* 5. EXACTLY FOUR QUICK ACCESS CARDS IN ONE HORIZONTAL ROW */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 w-full max-w-[780px] mt-8">
          {/* Card 1: New Project (Highlighted Blue) */}
          <button
            type="button"
            onClick={() => openProjectManager('create')}
            className="h-[126px] rounded-lg px-4 py-4 bg-gradient-to-b from-[#134E8E]/88 to-[#0B3569]/92 border border-[#248FF5] hover:brightness-110 shadow-[0_0_24px_rgba(7,139,238,0.24)] flex flex-col items-center justify-center gap-3 transition-all cursor-pointer"
          >
            <FilePlus2 className="w-8 h-8 text-[#A6D3FF]" strokeWidth={1.6} />
            <span className="text-[14px] font-semibold text-white tracking-tight">New Project</span>
          </button>

          {/* Card 2: Open Project */}
          <button
            type="button"
            onClick={() => openProjectManager('dashboard')}
            className="h-[126px] rounded-lg px-4 py-4 bg-[#10243A]/78 hover:bg-[#17324F]/88 border border-[#34495C] hover:border-[#078BEE] backdrop-blur-xs flex flex-col items-center justify-center gap-3 transition-all cursor-pointer"
          >
            <FolderOpen className="w-8 h-8 text-[#A6D3FF]" strokeWidth={1.6} />
            <span className="text-[14px] font-semibold text-[#F5F7FA] tracking-tight">Open Project</span>
          </button>

          {/* Card 3: Excel Data Sheet */}
          <button
            type="button"
            onClick={() => navigate('excel-workspace')}
            className="h-[126px] rounded-lg px-4 py-4 bg-[#10243A]/78 hover:bg-[#17324F]/88 border border-[#34495C] hover:border-[#078BEE] backdrop-blur-xs flex flex-col items-center justify-center gap-3 transition-all cursor-pointer"
          >
            <FileSpreadsheet className="w-8 h-8 text-[#249AF3]" strokeWidth={1.75} />
            <span className="text-[14px] font-semibold text-[#F5F7FA] tracking-tight">Excel Data Sheet</span>
          </button>

          {/* Card 4: All Survey Tools */}
          <button
            type="button"
            onClick={() => navigate('all-tools')}
            className="h-[126px] rounded-lg px-4 py-4 bg-[#10243A]/78 hover:bg-[#17324F]/88 border border-[#34495C] hover:border-[#078BEE] backdrop-blur-xs flex flex-col items-center justify-center gap-2.5 transition-all cursor-pointer"
          >
            <Layers className="w-8 h-8 text-[#A6D3FF]" strokeWidth={1.6} />
            <span className="text-[14px] font-semibold text-[#F5F7FA] leading-tight text-center tracking-tight">
              All Survey<br />Tools (01–10)
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const AllToolsView: React.FC = () => {
  const { navigate } = useSuite();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('All');

  const sourceList = TOOLS_CATALOG;

  const filtered = sourceList.filter((t) => {
    const matchCat = category === 'All' || t.category === category;
    const matchQ =
      !query.trim() ||
      t.name.toLowerCase().includes(query.toLowerCase()) ||
      t.cardDescription.toLowerCase().includes(query.toLowerCase()) ||
      t.number.includes(query.trim());
    return matchCat && matchQ;
  });

  return (
    <div className="flex flex-col h-full gap-3 overflow-hidden">
      <div className="ess-tool-header px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-base font-bold text-[var(--cad-text)]">All Engineering Tools (01 – 10)</h1>
          <p className="text-xs text-[var(--cad-text-secondary)]">
            Showing {filtered.length} of {sourceList.length} tools
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--cad-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools..."
              className="ess-input pl-8 pr-3 py-1 text-xs w-48"
            />
          </div>
          <div className="flex items-center gap-1 bg-[var(--cad-card-alt)] p-0.5 rounded border border-[var(--cad-border)]">
            {['All', 'AutoCAD', 'Survey', 'GIS', 'Excel'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  category === cat ? 'bg-blue-600 text-white' : 'text-[var(--cad-text-secondary)] hover:text-[var(--cad-text)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <div className="ess-panel p-10 text-center space-y-3">
            <div className="text-[var(--cad-text-secondary)] text-sm font-medium">
              No tools match your search filter.
            </div>
            <button
              type="button"
              onClick={() => navigate('dashboard')}
              className="ess-btn-blue px-4 py-1.5 rounded text-xs font-semibold"
            >
              Return to Start Screen
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2.5">
            {filtered.map((tool) => (
              <ToolCard key={tool.id} tool={tool} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const ReportsView: React.FC = () => {
  const { reports, clearReports, navigate, notify, requestConfirm } = useSuite();
  const [expandedReportIds, setExpandedReportIds] = useState<Record<string, boolean>>({});

  const toggleReportDetails = (id: string) => {
    setExpandedReportIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleExportLog = () => {
    if (reports.length === 0) return;
    exportMultiSheetExcel('Engineering_Survey_Suite_Reports.xlsx', [
      {
        name: 'Operation_Reports',
        headers: ['Timestamp', 'Tool', 'Title', 'Status', 'Records', 'Output File', 'Summary'],
        rows: reports.map((r) => [
          r.timestamp,
          r.toolName,
          r.title,
          r.status,
          r.recordCount,
          r.outputFile || '-',
          r.summary,
        ]),
      },
    ]);
    notify('success', 'Report Log Exported', 'Saved "Engineering_Survey_Suite_Reports.xlsx".');
  };

  return (
    <div className="flex flex-col h-full gap-3 overflow-hidden">
      <div className="ess-tool-header px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div>
          <h1 className="text-base font-bold text-[var(--cad-text)]">Engineering Reports &amp; Audit Log</h1>
          <p className="text-xs text-[var(--cad-text-secondary)]">
            Operation logs from CAD generation, GIS conversion, Coordinate calculation, and Excel exports
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportLog}
            disabled={reports.length === 0}
            className="ess-btn-green px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export Reports to Excel
          </button>
          <button
            type="button"
            onClick={() => {
              if (reports.length === 0) return;
              exportTableToPdf({
                fileName: 'Engineering_Survey_Suite_Reports.pdf',
                title: 'Engineering Survey Suite v1.0 — Operation Reports',
                subtitle: `${reports.length} Logged Operation(s)`,
                headers: ['Timestamp', 'Tool', 'Title', 'Status', 'Records', 'Summary'],
                rows: reports.map((r) => [r.timestamp, r.toolName, r.title, r.status, r.recordCount, r.summary]),
              });
              notify('success', 'PDF Report Exported', 'Saved "Engineering_Survey_Suite_Reports.pdf".');
            }}
            disabled={reports.length === 0}
            className="ess-btn-blue px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5" /> Export PDF
          </button>
          <button
            type="button"
            onClick={() =>
              requestConfirm({
                title: 'Clear All Generated Reports?',
                message: `Permanently clear all ${reports.length} logged report entries?`,
                confirmLabel: 'Clear Reports',
                variant: 'danger',
                onConfirm: clearReports,
              })
            }
            disabled={reports.length === 0}
            className="ess-btn-red px-3 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear Log
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
        {reports.length === 0 ? (
          <div className="ess-panel p-10 text-center space-y-2">
            <p className="text-sm font-medium text-[var(--cad-text)]">No reports generated yet.</p>
            <p className="text-xs text-[var(--cad-text-secondary)]">
              Run any of the 10 engineering tools to automatically log operation summaries here.
            </p>
          </div>
        ) : (
          reports.map((rep) => (
            <div key={rep.id} className="ess-panel p-3 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${
                      rep.status === 'Success'
                        ? 'text-emerald-500'
                        : rep.status === 'Warning'
                        ? 'text-amber-500'
                        : 'text-red-500'
                    }`}
                  />
                  <span className="text-xs font-bold text-[var(--cad-text)]">{rep.title}</span>
                </div>
                <div className="flex items-center gap-3 text-xs text-[var(--cad-text-muted)] font-mono">
                  <span className="flex items-center gap-1 tabular-nums">
                    <Clock className="w-3.5 h-3.5" /> {rep.timestamp}
                  </span>
                  {rep.toolId !== 'suite' && TOOLS_CATALOG.some((t) => t.id === rep.toolId) && (
                    <button
                      type="button"
                      onClick={() => navigate(rep.toolId as ToolDefinition['id'])}
                      className="text-blue-400 font-sans font-semibold hover:underline"
                    >
                      Open Tool →
                    </button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--cad-text-secondary)]">
                <span>
                  {rep.toolName} · {rep.summary}
                </span>
                {rep.details.length > 0 && (
                  <button
                    type="button"
                    onClick={() => toggleReportDetails(rep.id)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-400 hover:underline shrink-0"
                  >
                    {expandedReportIds[rep.id] ? (
                      <>
                        <ChevronDown className="w-3.5 h-3.5" /> Hide Details
                      </>
                    ) : (
                      <>
                        <ChevronRight className="w-3.5 h-3.5" /> Details ({rep.details.length})
                      </>
                    )}
                  </button>
                )}
              </div>
              {rep.details.length > 0 && expandedReportIds[rep.id] && (
                <ul className="text-[11px] text-[var(--cad-text-muted)] font-mono list-disc pl-5 space-y-0.5 pt-1">
                  {rep.details.map((d, idx) => (
                    <li key={idx}>{d}</li>
                  ))}
                </ul>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export const SettingsView: React.FC = () => {
  const { settings, updateSettings, resetSettings, theme, setTheme } = useSuite();
  const [draft, setDraft] = useState<SuiteSettings>(settings);

  return (
    <div className="flex flex-col h-full gap-3 overflow-hidden">
      <div className="ess-tool-header px-4 py-2.5 shrink-0">
        <h1 className="text-base font-bold text-[var(--cad-text)]">Application Settings</h1>
        <p className="text-xs text-[var(--cad-text-secondary)]">
          Interface theme, coordinate precision, WGS84 UTM defaults, and persistent engineering options
        </p>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        <div className="max-w-3xl ess-panel overflow-hidden">
          <div className="ess-panel-header px-4 py-2 text-xs font-bold">
            Appearance &amp; Engineering Defaults
          </div>
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            {/* Theme Selector */}
            <div>
              <label className="block font-semibold text-[var(--cad-text-secondary)] mb-1.5">Interface Theme</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTheme('dark');
                    setDraft({ ...draft, theme: 'dark' });
                  }}
                  className={`px-3 py-2 rounded border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                    theme === 'dark'
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : 'bg-[var(--cad-card-alt)] border-[var(--cad-border)] text-[var(--cad-text)]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" /> Dark CAD (Default)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTheme('light');
                    setDraft({ ...draft, theme: 'light' });
                  }}
                  className={`px-3 py-2 rounded border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                    theme === 'light'
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : 'bg-[var(--cad-card-alt)] border-[var(--cad-border)] text-[var(--cad-text)]'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" /> Light Theme
                </button>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[var(--cad-text-secondary)] mb-1">Default Coordinate Precision (Decimals)</label>
              <select
                value={draft.defaultPrecision}
                onChange={(e) => setDraft({ ...draft, defaultPrecision: parseInt(e.target.value, 10) })}
                className="ess-input w-full font-mono"
              >
                {[1, 2, 3, 4, 5, 6].map((d) => (
                  <option key={d} value={d}>
                    {d} decimal places
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[var(--cad-text-secondary)] mb-1">Default WGS84 UTM Zone (1–60)</label>
              <select
                value={draft.defaultUtmZone}
                onChange={(e) => setDraft({ ...draft, defaultUtmZone: parseInt(e.target.value, 10) })}
                className="ess-input w-full font-mono"
              >
                {Array.from({ length: 60 }, (_, i) => i + 1).map((z) => (
                  <option key={z} value={z}>
                    UTM Zone {z}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[var(--cad-text-secondary)] mb-1">Default UTM Hemisphere</label>
              <select
                value={draft.defaultHemisphere}
                onChange={(e) => setDraft({ ...draft, defaultHemisphere: e.target.value as 'N' | 'S' })}
                className="ess-input w-full"
              >
                <option value="N">Northern Hemisphere (N)</option>
                <option value="S">Southern Hemisphere (S)</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[var(--cad-text-secondary)] mb-1">Default AutoCAD Text Height</label>
              <input
                type="number"
                step="0.25"
                min="0.25"
                value={draft.defaultTextHeight}
                onChange={(e) => setDraft({ ...draft, defaultTextHeight: parseFloat(e.target.value) || 2.5 })}
                className="ess-input w-full font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-[var(--cad-text-secondary)] mb-1">Default AutoCAD Text Style</label>
              <select
                value={draft.defaultTextStyle}
                onChange={(e) => setDraft({ ...draft, defaultTextStyle: e.target.value })}
                className="ess-input w-full"
              >
                <option value="Standard">Standard</option>
                <option value="Annotative">Annotative</option>
                <option value="RomanS">RomanS</option>
                <option value="Arial">Arial</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-[var(--cad-text-secondary)] mb-1">Default Layer Prefix</label>
              <input
                type="text"
                value={draft.defaultLayerPrefix}
                onChange={(e) => setDraft({ ...draft, defaultLayerPrefix: e.target.value })}
                className="ess-input w-full font-mono"
              />
            </div>

            <div className="sm:col-span-2 pt-2 border-t border-[var(--cad-border-subtle)] space-y-2">
              <label className="flex items-center gap-2 cursor-pointer font-medium text-[var(--cad-text)]">
                <input
                  type="checkbox"
                  checked={draft.confirmDestructiveActions}
                  onChange={(e) => setDraft({ ...draft, confirmDestructiveActions: e.target.checked })}
                />
                Show confirmation dialog before Clear, Delete, and Reset actions
              </label>
              <label className="flex items-center gap-2 cursor-pointer font-medium text-[var(--cad-text)]">
                <input
                  type="checkbox"
                  checked={draft.autoSaveReports}
                  onChange={(e) => setDraft({ ...draft, autoSaveReports: e.target.checked })}
                />
                Automatically record engineering operation reports to Reports Center
              </label>
            </div>
          </div>

          <div className="px-4 py-3 bg-[var(--cad-card-alt)] border-t border-[var(--cad-border)] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setDraft(DEFAULT_SETTINGS);
                resetSettings();
              }}
              className="ess-btn-white px-3.5 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Restore Defaults
            </button>
            <button
              type="button"
              onClick={() => updateSettings(draft)}
              className="ess-btn-blue px-4 py-1.5 rounded text-xs font-semibold flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" /> Save Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
