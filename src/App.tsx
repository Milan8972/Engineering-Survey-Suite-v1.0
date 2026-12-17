import React, { useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  Activity,
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  Code2,
  FileSpreadsheet,
  FileText,
  HelpCircle,
  Home,
  Info,
  Keyboard,
  Layers,
  LayoutGrid,
  Maximize2,
  Menu,
  Minus,
  Plug,
  Settings,
  Star,
  X,
} from 'lucide-react';
import { BulkProcessingView } from './components/BulkProcessingView';
import { OperationProgressOverlay } from './components/OperationProgressOverlay';
import { AutodeskIntegrationStatusView } from './components/central/AutodeskIntegrationStatusView';
import { AutoLispManagerView } from './components/central/AutoLispManagerView';
import { BuildStatusDashboardView } from './components/central/BuildStatusDashboardView';
import { CentralImportExportView } from './components/central/CentralImportExportView';
import { ExcelWorkspaceView } from './components/central/ExcelWorkspaceView';
import { AllToolsView, MainDashboardView, ReportsView, SettingsView } from './components/DashboardView';
import { ScrPreviewModal } from './components/ScrPreviewModal';
import { ShortcutHelperModal } from './components/ShortcutHelperModal';
import { SuiteModals } from './components/SuiteModals';
import { ToolAutoLispModal } from './components/ToolAutoLispModal';
import { Tool01TextPlotter } from './components/tools/Tool01TextPlotter';
import { Tool02PolylineCreator } from './components/tools/Tool02PolylineCreator';
import { Tool03DistanceCalculator } from './components/tools/Tool03DistanceCalculator';
import { Tool04CoordinateConverter } from './components/tools/Tool04CoordinateConverter';
import { Tool05KmlKmzConverter } from './components/tools/Tool05KmlKmzConverter';
import { Tool06ChainageGenerator } from './components/tools/Tool06ChainageGenerator';
import { Tool07LineDimensioning } from './components/tools/Tool07LineDimensioning';
import { Tool08PolylineToExcel } from './components/tools/Tool08PolylineToExcel';
import { Tool09CustomLinePatterns } from './components/tools/Tool09CustomLinePatterns';
import { Tool10LayerWiseExport } from './components/tools/Tool10LayerWiseExport';
import { Tool11AutoLevel } from './components/tools/Tool11AutoLevel';
import { Tool12ProjectManager } from './components/tools/Tool12ProjectManager';
import { Tool13SurveyValidator } from './components/tools/Tool13SurveyValidator';
import { SuiteProvider, useSuite } from './context/SuiteContext';
import { TOOLS_CATALOG } from './data/toolsCatalog';

const SurveyorSilhouette: React.FC = () => (
  <svg viewBox="0 0 180 120" className="w-36 h-24 mx-auto opacity-90">
    {/* Winding road */}
    <path d="M 85 112 C 130 100, 165 86, 128 74 C 95 64, 120 52, 162 46" fill="none" stroke="#38bdf8" strokeWidth="3.5" strokeLinecap="round" />
    <path d="M 96 112 C 138 100, 170 86, 134 74 C 102 64, 126 52, 166 46" fill="none" stroke="#93c5fd" strokeWidth="1.2" strokeDasharray="4 4" />
    {/* Surveyor figure */}
    <circle cx="42" cy="28" r="8" fill="#93c5fd" />
    <path d="M 32 42 C 32 37, 52 37, 52 44 L 54 70 L 47 70 L 45 104 L 38 104 L 37 72 L 32 104 L 25 104 L 29 46 Z" fill="#93c5fd" />
    {/* Total station + tripod */}
    <rect x="65" y="42" width="16" height="12" rx="2" fill="#bae6fd" />
    <line x1="73" y1="54" x2="58" y2="104" stroke="#bae6fd" strokeWidth="2.8" strokeLinecap="round" />
    <line x1="73" y1="54" x2="73" y2="106" stroke="#bae6fd" strokeWidth="2.8" strokeLinecap="round" />
    <line x1="73" y1="54" x2="88" y2="104" stroke="#bae6fd" strokeWidth="2.8" strokeLinecap="round" />
  </svg>
);

const SuiteShell: React.FC = () => {
  const {
    route,
    navigate,
    activeProject,
    drawing,
    autodeskStatus,
    favorites,
    reports,
    statusMessage,
    activeModal,
    setActiveModal,
    requestConfirm,
    resetSampleDrawing,
    notify,
  } = useSuite();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [compactChrome, setCompactChrome] = useState(false);
  const isToolRoute = route.startsWith('tool-');
  const isSubWorkspace =
    isToolRoute ||
    route === 'bulk-processing' ||
    route === 'autodesk-status' ||
    route === 'autolisp-manager' ||
    route === 'excel-workspace' ||
    route === 'import-export' ||
    route === 'build-status';

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {
        notify('info', 'Layout Maximized', 'Window expanded to full viewport.');
      });
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const renderMainContent = () => {
    switch (route) {
      case 'dashboard':
        return <MainDashboardView />;
      case 'all-tools':
        return <AllToolsView mode="all" />;
      case 'bulk-processing':
        return <BulkProcessingView />;
      case 'autodesk-status':
        return <AutodeskIntegrationStatusView />;
      case 'autolisp-manager':
        return <AutoLispManagerView />;
      case 'excel-workspace':
        return <ExcelWorkspaceView />;
      case 'import-export':
        return <CentralImportExportView />;
      case 'build-status':
        return <BuildStatusDashboardView />;
      case 'favorites':
        return <AllToolsView mode="favorites" />;
      case 'recent':
        return <AllToolsView mode="recent" />;
      case 'reports':
        return <ReportsView />;
      case 'settings':
        return <SettingsView />;
      case 'tool-01':
        return <Tool01TextPlotter />;
      case 'tool-02':
        return <Tool02PolylineCreator />;
      case 'tool-03':
        return <Tool03DistanceCalculator />;
      case 'tool-04':
        return <Tool04CoordinateConverter />;
      case 'tool-05':
        return <Tool05KmlKmzConverter />;
      case 'tool-06':
        return <Tool06ChainageGenerator />;
      case 'tool-07':
        return <Tool07LineDimensioning />;
      case 'tool-08':
        return <Tool08PolylineToExcel />;
      case 'tool-09':
        return <Tool09CustomLinePatterns />;
      case 'tool-10':
        return <Tool10LayerWiseExport />;
      case 'tool-11':
        return <Tool11AutoLevel />;
      case 'tool-12':
        return <Tool12ProjectManager />;
      case 'tool-13':
        return <Tool13SurveyValidator />;
      default:
        return <MainDashboardView />;
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#061833] text-slate-900 select-none">
      {/* TOP WINDOWS DESKTOP TITLE BAR matching Reference Screenshots */}
      <header className="ess-titlebar px-3 sm:px-4 py-2 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((s) => !s)}
            className="lg:hidden p-1.5 rounded bg-white/10 text-white hover:bg-white/20"
            aria-label="Toggle sidebar"
          >
            <Menu className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="flex items-center gap-2.5 text-left min-w-0 group"
          >
            <div className="w-9 h-9 rounded-lg bg-gradient-to-b from-[#ef3b3b] to-[#b81111] border border-red-400/60 shadow-md flex items-center justify-center text-white font-black text-xl shrink-0">
              A
            </div>
            <div className="min-w-0">
              <div className="text-base sm:text-lg font-extrabold text-white leading-tight tracking-tight truncate">
                Engineering Survey Suite v1.0
              </div>
              {!compactChrome && (
                <div className="text-[11px] sm:text-xs text-sky-200/90 font-medium truncate">
                  AutoCAD | Survey | GIS | Road | Excel Tools
                </div>
              )}
            </div>
          </button>
        </div>

        {/* Top Header Actions: Home, Help, Settings, About + Window Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className={`px-2.5 py-1.5 rounded-md text-xs font-bold flex flex-col items-center justify-center min-w-[54px] transition-colors ${
              route === 'dashboard'
                ? 'bg-[#1a66cc] text-white border border-sky-400/60 shadow-inner'
                : 'text-sky-100 hover:bg-white/10'
            }`}
          >
            <Home className="w-4 h-4 mb-0.5" />
            <span className="text-[10px]">Home</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('help')}
            className="px-2.5 py-1.5 rounded-md text-xs font-bold flex flex-col items-center justify-center min-w-[54px] text-sky-100 hover:bg-white/10 transition-colors"
          >
            <HelpCircle className="w-4 h-4 mb-0.5" />
            <span className="text-[10px]">Help</span>
          </button>

          <button
            type="button"
            onClick={() => navigate('settings')}
            className={`px-2.5 py-1.5 rounded-md text-xs font-bold flex flex-col items-center justify-center min-w-[54px] transition-colors ${
              route === 'settings'
                ? 'bg-[#1a66cc] text-white border border-sky-400/60 shadow-inner'
                : 'text-sky-100 hover:bg-white/10'
            }`}
          >
            <Settings className="w-4 h-4 mb-0.5" />
            <span className="text-[10px]">Settings</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('shortcuts')}
            title="Keyboard Shortcuts (? or Alt+K)"
            className={`px-2.5 py-1.5 rounded-md text-xs font-bold flex flex-col items-center justify-center min-w-[54px] transition-colors ${
              activeModal === 'shortcuts'
                ? 'bg-[#1a66cc] text-white border border-sky-400/60 shadow-inner'
                : 'text-sky-100 hover:bg-white/10'
            }`}
          >
            <Keyboard className="w-4 h-4 mb-0.5" />
            <span className="text-[10px]">Keys</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('about')}
            className="px-2.5 py-1.5 rounded-md text-xs font-bold flex flex-col items-center justify-center min-w-[54px] text-sky-100 hover:bg-white/10 transition-colors"
          >
            <Info className="w-4 h-4 mb-0.5" />
            <span className="text-[10px]">About</span>
          </button>

          <div className="hidden sm:flex items-center gap-1 ml-2 pl-2 border-l border-blue-400/30">
            <button
              type="button"
              onClick={() => setCompactChrome((c) => !c)}
              title="Toggle Compact Title Bar"
              className="p-1.5 rounded text-sky-200 hover:bg-white/15"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleToggleFullscreen}
              title="Maximize / Restore Fullscreen"
              className="p-1.5 rounded text-sky-200 hover:bg-white/15"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                requestConfirm({
                  title: isSubWorkspace ? 'Close Active Workspace?' : 'Reset Session?',
                  message: isSubWorkspace
                    ? 'Close the active workspace and return safely to the main dashboard?'
                    : 'Reset the active workspace session?',
                  confirmLabel: isSubWorkspace ? 'Return to Dashboard' : 'Reset Workspace',
                  variant: 'danger',
                  onConfirm: () => {
                    if (isSubWorkspace) {
                      navigate('dashboard');
                    } else {
                      resetSampleDrawing();
                    }
                  },
                })
              }
              title="Close Window / Active Tool"
              className="p-1.5 rounded text-sky-200 hover:bg-red-600 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* BODY: Left Dark Navy Sidebar + Main Rounded Light-Blue Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Mobile Sidebar Overlay */}
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden fixed inset-0 z-30 bg-black/50"
          />
        )}

        {/* LEFT NAVIGATION SIDEBAR */}
        <aside
          className={`ess-sidebar w-[228px] shrink-0 flex flex-col justify-between overflow-y-auto z-40 transition-transform duration-200 ${
            sidebarOpen ? 'fixed inset-y-0 left-0 translate-x-0' : 'hidden lg:flex'
          }`}
        >
          <div className="p-2.5 space-y-1">
            {(
              [
                ['dashboard', 'Dashboard', Home, null],
                ['all-tools', 'All Tools', LayoutGrid, '13'],
                ['bulk-processing', 'Bulk Processing', Layers, 'Batch'],
                ['favorites', 'Favorites', Star, favorites.length > 0 ? String(favorites.length) : null],
                ['recent', 'Recent', Clock, null],
                ['reports', 'Reports', FileText, reports.length > 0 ? String(reports.length) : null],
                ['settings', 'Settings', Settings, null],
              ] as const
            ).map(([key, label, Icon, count]) => {
              const active = route === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    navigate(key);
                    setSidebarOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-between transition-colors ${
                    active
                      ? 'bg-gradient-to-r from-[#1c74e8] to-[#1152b5] text-white shadow-md border border-sky-400/50'
                      : 'text-sky-100 hover:bg-[#10346b]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 shrink-0" />
                    {label}
                  </span>
                  {count && (
                    <span className="text-[10px] font-mono opacity-80">{count}</span>
                  )}
                </button>
              );
            })}

            {/* Central Shared Capabilities (Non-Numbered Autodesk, AutoLISP & Excel Engines) */}
            <div className="pt-2 mt-1.5 border-t border-[#1c4b8a]">
              <div className="px-2 pb-1 text-[10px] font-bold text-amber-300 uppercase tracking-wider">
                Central Engines
              </div>
              <div className="space-y-0.5">
                {(
                  [
                    ['autodesk-status', 'Autodesk Status', Plug],
                    ['autolisp-manager', 'AutoLISP (.LSP) Engine', Code2],
                    ['excel-workspace', 'Microsoft Excel Studio', FileSpreadsheet],
                    ['import-export', 'Import / Export', ArrowRightLeft],
                    ['build-status', 'CI/CD & Build Status', Activity],
                  ] as const
                ).map(([key, label, Icon]) => {
                  const active = route === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        navigate(key);
                        setSidebarOpen(false);
                      }}
                      className={`w-full px-2.5 py-1.5 rounded-md text-left text-[11px] font-semibold flex items-center gap-2 transition-colors ${
                        active
                          ? 'bg-gradient-to-r from-[#1b74e8] to-[#0f52b3] text-white shadow border border-sky-300/60'
                          : 'text-sky-100/90 hover:bg-[#0f3369]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tools (01 - 13) Direct Switcher */}
            <div className="pt-2.5 mt-2 border-t border-[#1c4b8a]">
              <div className="px-2 pb-1.5 text-[11px] font-bold text-sky-300 tracking-wide">
                Tools (01 – 13)
              </div>
              <div className="space-y-0.5">
                {TOOLS_CATALOG.map((tool) => {
                  const active = route === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => {
                        navigate(tool.id);
                        setSidebarOpen(false);
                      }}
                      className={`w-full px-2 py-1.5 rounded-md text-left text-[11px] font-semibold flex items-center gap-2 transition-colors ${
                        active
                          ? 'bg-gradient-to-r from-[#1b74e8] to-[#0f52b3] text-white shadow border border-sky-300/60'
                          : 'text-sky-100/90 hover:bg-[#0f3369]'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded ${tool.badgeBg} text-white font-mono font-bold text-[10px] flex items-center justify-center shrink-0`}
                      >
                        {tool.number}
                      </span>
                      <span className="truncate">{tool.shortName}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Bottom Sidebar Branding (matches Dashboard Reference Image 5) */}
          {!isToolRoute && (
            <div className="p-3 pt-1 border-t border-[#163f78] space-y-2">
              <SurveyorSilhouette />
              <div>
                <div className="text-sm font-extrabold text-white leading-tight">Engineering Survey Suite</div>
                <div className="text-xs font-bold text-sky-300">v1.0</div>
              </div>
              <ul className="space-y-1 text-[11px] text-sky-100/90">
                {[
                  'AutoCAD SCR & DXF Engine',
                  'Survey & Road Alignment',
                  'Excel XLSX Processing',
                  'WGS84 UTM & KML/KMZ',
                ].map((item) => (
                  <li key={item} className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>

        {/* MAIN CONTENT WORKSPACE */}
        <main className="flex-1 min-w-0 p-2 sm:p-2.5 bg-[#071c3d] overflow-hidden">
          <div className="ess-canvas-shell h-full w-full rounded-xl border border-[#3a74c4] p-2.5 sm:p-3 overflow-hidden shadow-inner">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={route}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="h-full w-full"
              >
                {renderMainContent()}
              </motion.div>
            </AnimatePresence>
          </div>
        </main>
      </div>

      {/* BOTTOM STATUS BAR matching Reference Screenshots */}
      <footer className="ess-statusbar px-3 sm:px-4 py-1.5 flex items-center justify-between gap-3 text-[11px] text-sky-100 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300 shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Ready
          </span>
          <span className="text-blue-400/50">|</span>
          <span className="truncate text-sky-100/90">{statusMessage}</span>
        </div>

        <div className="hidden md:flex items-center gap-3 shrink-0 font-mono text-[11px]">
          <button
            type="button"
            onClick={() => navigate('tool-12')}
            className="text-teal-300 hover:text-white hover:underline font-bold"
            title="Open Tool 12 — Project Manager"
          >
            Project: {activeProject.projectId}
          </button>
          <span className="text-blue-400/50">|</span>
          <button
            type="button"
            onClick={() => setActiveModal('open-dxf')}
            className="text-sky-200 hover:text-white hover:underline"
          >
            Drawing: {drawing.fileName} ({drawing.entities.length} ents · {autodeskStatus.drawingUnits} · {autodeskStatus.coordinateSystem.code})
          </button>
          <span className="text-blue-400/50">|</span>
          <button
            type="button"
            onClick={() => navigate('autodesk-status')}
            className={`font-semibold hover:underline ${
              autodeskStatus.autocadConnected ? 'text-emerald-300' : 'text-amber-300'
            }`}
          >
            Autodesk: {autodeskStatus.autocadConnected ? 'Connected' : 'Host Req.'}
          </button>
        </div>
      </footer>

      {/* Global Progress Indicator & Modals */}
      <OperationProgressOverlay />
      <ScrPreviewModal />
      <ToolAutoLispModal />
      <ShortcutHelperModal />
      <SuiteModals />
    </div>
  );
};

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <SuiteProvider>
        <SuiteShell />
      </SuiteProvider>
    </MotionConfig>
  );
}
