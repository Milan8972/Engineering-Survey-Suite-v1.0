import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Database,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Layers,
  Play,
  Power,
  RotateCcw,
  Save,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import { useSuite } from '../context/SuiteContext';
import { BANNER_HIGHWAY_IMG, TOOLS_CATALOG } from '../data/toolsCatalog';
import { exportMultiSheetExcel } from '../services/excelService';
import { SuiteSettings, ToolDefinition } from '../types/survey';
import { ToolCardGraphic } from './ToolCardGraphics';

const ToolCard: React.FC<{ tool: ToolDefinition }> = ({ tool }) => {
  const { navigate, favorites, toggleFavorite } = useSuite();
  const isFav = favorites.includes(tool.id);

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
      className="group bg-white hover:bg-[#f7fbff] border border-[#a9c6e8] hover:border-[#2374e1] rounded-xl p-2.5 flex flex-col justify-between shadow-sm hover:shadow-md transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-600"
    >
      <div>
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg ${tool.badgeBg} text-white font-extrabold text-sm flex items-center justify-center shadow-sm shrink-0`}
            >
              {tool.number}
            </div>
            <h3 className="text-[13px] font-extrabold text-[#0b234a] leading-tight line-clamp-2">
              {tool.name}
            </h3>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleFavorite(tool.id);
            }}
            title={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
            className="p-1 rounded hover:bg-blue-100 shrink-0"
          >
            <Star
              className={`w-3.5 h-3.5 ${
                isFav ? 'fill-amber-400 text-amber-500' : 'text-slate-300 group-hover:text-slate-400'
              }`}
            />
          </button>
        </div>

        <ToolCardGraphic toolId={tool.id} />

        <p className="mt-2 text-[11px] leading-snug text-slate-600 min-h-[30px]">
          {tool.cardDescription}
        </p>
      </div>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          navigate(tool.id);
        }}
        className={`mt-2 w-full py-1.5 px-3 rounded-md bg-gradient-to-b ${tool.buttonGradient} text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm group-hover:brightness-110 transition-all`}
      >
        <Play className="w-3 h-3 fill-white" />
        Open Tool
      </button>
    </div>
  );
};

export const MainDashboardView: React.FC = () => {
  const { navigate, setActiveModal, requestConfirm, resetSampleDrawing, notify } = useSuite();

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      {/* Hero Banner matching Reference Image 5 */}
      <div className="relative rounded-xl overflow-hidden border border-[#2a65b8] shadow-md h-[106px] sm:h-[118px] shrink-0">
        <img
          src={BANNER_HIGHWAY_IMG}
          alt="Highway survey alignment with total station"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(6, 28, 66, 0.94) 0%, rgba(10, 44, 98, 0.86) 44%, rgba(12, 56, 122, 0.25) 75%, rgba(8, 34, 76, 0.08) 100%)',
          }}
        />
        <div className="relative z-10 h-full px-6 flex items-center justify-between gap-4">
          <div className="flex flex-col justify-center min-w-0">
            <h1 className="text-2xl sm:text-[28px] font-extrabold text-white tracking-tight leading-tight">
              Engineering Survey Suite
            </h1>
            <p className="text-xs sm:text-sm text-sky-100/95 font-medium mt-0.5">
              13 Powerful Tools for Survey, Road, Levelling, Project &amp; QC Work
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('bulk-processing')}
            className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-b from-[#1e7ae8] to-[#0f4ca8] border border-sky-300/70 text-white text-xs font-extrabold shadow-md hover:brightness-110 transition-all shrink-0"
          >
            <Layers className="w-4 h-4 text-amber-300" />
            Bulk Processing
          </button>
        </div>
      </div>

      {/* All 13 Tool Cards */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2.5">
          {TOOLS_CATALOG.map((tool) => (
            <ToolCard key={tool.id} tool={tool} />
          ))}
        </div>
      </div>

      {/* Bottom Quick Actions Bar matching Reference Image 5 */}
      <div className="ess-quickbar px-4 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <span className="text-xs sm:text-sm font-bold text-white tracking-wide">Quick Actions :</span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveModal('open-dxf')}
            className="ess-btn-blue px-3.5 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <FolderOpen className="w-4 h-4 text-amber-300" />
            Open DWG / DXF
          </button>
          <button
            type="button"
            onClick={() => setActiveModal('open-excel')}
            className="ess-btn-green px-3.5 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Open Excel
          </button>
          <button
            type="button"
            onClick={() => setActiveModal('sample-data')}
            className="ess-btn-blue px-3.5 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Database className="w-4 h-4 text-sky-200" />
            Sample Data
          </button>
          <button
            type="button"
            onClick={() => navigate('bulk-processing')}
            className="px-3.5 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 whitespace-nowrap bg-gradient-to-b from-[#f59e0b] to-[#b45309] border border-amber-300/60 text-white shadow-sm hover:brightness-110 transition-all"
          >
            <Layers className="w-4 h-4" />
            Bulk Processing
          </button>
          <button
            type="button"
            onClick={() => navigate('reports')}
            className="ess-btn-purple px-3.5 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileText className="w-4 h-4" />
            Reports
          </button>
          <button
            type="button"
            onClick={() =>
              requestConfirm({
                title: 'Exit Engineering Survey Suite Session?',
                message: 'Reset active session data and return to a clean workspace state?',
                confirmLabel: 'Reset & Exit Session',
                variant: 'danger',
                onConfirm: () => {
                  resetSampleDrawing();
                  navigate('dashboard');
                  notify('info', 'Session Reset', 'Workspace restored cleanly.');
                },
              })
            }
            className="ess-btn-red px-4 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
          >
            <Power className="w-4 h-4" />
            Exit
          </button>
        </div>
      </div>
    </div>
  );
};

export const AllToolsView: React.FC<{ mode: 'all' | 'favorites' | 'recent' }> = ({ mode }) => {
  const { favorites, recentTools, navigate } = useSuite();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<string>('All');

  const sourceList =
    mode === 'favorites'
      ? TOOLS_CATALOG.filter((t) => favorites.includes(t.id))
      : mode === 'recent'
      ? recentTools
          .map((id) => TOOLS_CATALOG.find((t) => t.id === id))
          .filter((x): x is ToolDefinition => Boolean(x))
      : TOOLS_CATALOG;

  const filtered = sourceList.filter((t) => {
    const matchCat = category === 'All' || t.category === category;
    const matchQ =
      !query.trim() ||
      t.name.toLowerCase().includes(query.toLowerCase()) ||
      t.cardDescription.toLowerCase().includes(query.toLowerCase()) ||
      t.number.includes(query.trim());
    return matchCat && matchQ;
  });

  const heading =
    mode === 'favorites'
      ? 'Favorite Engineering Tools'
      : mode === 'recent'
      ? 'Recently Used Tools'
      : 'All 13 Engineering Survey Tools (01 – 13)';

  return (
    <div className="flex flex-col h-full gap-3 overflow-hidden">
      <div className="ess-tool-header px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-lg font-extrabold text-white">{heading}</h1>
          <p className="text-xs text-sky-200">
            Showing {filtered.length} of {sourceList.length} tools
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search tools..."
              className="ess-input pl-8 pr-3 py-1.5 text-xs w-48"
            />
          </div>
          {mode === 'all' && (
            <div className="flex items-center gap-1 bg-[#082048] p-1 rounded-md border border-blue-400/30">
              {['All', 'AutoCAD', 'Survey', 'GIS', 'Excel', 'Project'].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                    category === cat ? 'bg-blue-600 text-white' : 'text-sky-200 hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <div className="ess-panel p-10 text-center space-y-3">
            <div className="text-slate-600 text-sm font-semibold">
              {mode === 'favorites'
                ? 'No tools marked as favorites yet. Click the star icon on any tool card to pin it here.'
                : mode === 'recent'
                ? 'No recent tools recorded yet.'
                : 'No tools match your search filter.'}
            </div>
            <button
              type="button"
              onClick={() => navigate('dashboard')}
              className="ess-btn-blue px-4 py-2 rounded-md text-xs font-bold"
            >
              Return to Dashboard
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
      <div className="ess-tool-header px-4 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div>
          <h1 className="text-lg font-extrabold text-white">Engineering Reports &amp; Operation Audit Log</h1>
          <p className="text-xs text-sky-200">
            Real generated reports from calculations, CAD exports, KML/KMZ conversions, and Excel extractions
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportLog}
            disabled={reports.length === 0}
            className="ess-btn-green px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export Reports to Excel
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
            className="ess-btn-red px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear Log
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto space-y-2.5 pr-1">
        {reports.length === 0 ? (
          <div className="ess-panel p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700">No reports generated yet.</p>
            <p className="text-xs text-slate-500">Run any of the 13 engineering tools to automatically log operation summaries here.</p>
          </div>
        ) : (
          reports.map((rep) => (
            <div key={rep.id} className="ess-panel p-3.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2
                    className={`w-4 h-4 shrink-0 ${
                      rep.status === 'Success'
                        ? 'text-emerald-600'
                        : rep.status === 'Warning'
                        ? 'text-amber-600'
                        : 'text-red-600'
                    }`}
                  />
                  <span className="text-sm font-extrabold text-blue-950">{rep.title}</span>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-500 font-mono">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" /> {rep.timestamp}
                  </span>
                  {rep.toolId !== 'suite' && (
                    <button
                      type="button"
                      onClick={() => navigate(rep.toolId as ToolDefinition['id'])}
                      className="text-blue-700 font-sans font-bold hover:underline"
                    >
                      Open Tool →
                    </button>
                  )}
                </div>
              </div>
              <div className="text-xs text-slate-700 font-medium">
                {rep.toolName} · {rep.summary}
              </div>
              {rep.details.length > 0 && (
                <ul className="text-[11px] text-slate-600 font-mono list-disc pl-5 space-y-0.5 pt-1">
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
  const { settings, updateSettings, resetSettings } = useSuite();
  const [draft, setDraft] = useState<SuiteSettings>(settings);

  return (
    <div className="flex flex-col h-full gap-3 overflow-hidden">
      <div className="ess-tool-header px-4 py-3 shrink-0">
        <h1 className="text-lg font-extrabold text-white">Engineering Survey Suite — Application Settings</h1>
        <p className="text-xs text-sky-200">
          Persistent default parameters shared across all 13 tools (stored locally in JSON configuration)
        </p>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        <div className="max-w-3xl ess-panel overflow-hidden">
          <div className="ess-panel-header px-4 py-2 text-xs font-bold">Default Engineering &amp; Export Configuration</div>
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <label className="block font-bold text-slate-700 mb-1">Default Coordinate Precision (Decimals)</label>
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
              <label className="block font-bold text-slate-700 mb-1">Default WGS84 UTM Zone (1–60)</label>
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
              <label className="block font-bold text-slate-700 mb-1">Default UTM Hemisphere</label>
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
              <label className="block font-bold text-slate-700 mb-1">Default AutoCAD Text Height</label>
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
              <label className="block font-bold text-slate-700 mb-1">Default AutoCAD Text Style</label>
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
              <label className="block font-bold text-slate-700 mb-1">Default Layer Prefix</label>
              <input
                type="text"
                value={draft.defaultLayerPrefix}
                onChange={(e) => setDraft({ ...draft, defaultLayerPrefix: e.target.value })}
                className="ess-input w-full font-mono"
              />
            </div>

            <div className="sm:col-span-2 pt-2 border-t border-blue-200 space-y-2">
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={draft.confirmDestructiveActions}
                  onChange={(e) => setDraft({ ...draft, confirmDestructiveActions: e.target.checked })}
                />
                Show confirmation dialog before Clear, Delete, and Exit actions
              </label>
              <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={draft.autoSaveReports}
                  onChange={(e) => setDraft({ ...draft, autoSaveReports: e.target.checked })}
                />
                Automatically record engineering operation reports to Reports Center
              </label>
            </div>
          </div>

          <div className="px-4 py-3 bg-[#e2eefb] border-t border-blue-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                resetSettings();
                setDraft(settings);
              }}
              className="ess-btn-white px-3.5 py-2 rounded-md text-xs font-bold flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Restore Defaults
            </button>
            <button
              type="button"
              onClick={() => updateSettings(draft)}
              className="ess-btn-green px-4 py-2 rounded-md text-xs font-bold flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" /> Save Settings
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
