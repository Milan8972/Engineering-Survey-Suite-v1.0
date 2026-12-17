import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  Activity,
  BarChart3,
  Bell,
  Calculator,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FilePlus2,
  FileSpreadsheet,
  FolderOpen,
  HelpCircle,
  Home,
  Layers,
  Menu,
  Minus,
  PencilLine,
  RotateCcw,
  Save,
  Search,
  Settings,
  Square,
  Upload,
  X,
} from 'lucide-react';
import { BulkProcessingView } from './components/BulkProcessingView';
import { CadWorkspaceView } from './components/CadWorkspaceView';
import { OperationProgressOverlay } from './components/OperationProgressOverlay';
import { AutodeskIntegrationStatusView } from './components/central/AutodeskIntegrationStatusView';
import { CentralImportExportView } from './components/central/CentralImportExportView';
import { ExcelWorkspaceView } from './components/central/ExcelWorkspaceView';
import { AllToolsView, MainDashboardView, ReportsView, SettingsView } from './components/DashboardView';
import { ScrPreviewModal } from './components/ScrPreviewModal';
import { ShortcutHelperModal } from './components/ShortcutHelperModal';
import { SuiteModals } from './components/SuiteModals';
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
import { SuiteProvider, useSuite } from './context/SuiteContext';
import { TOOLS_CATALOG } from './data/toolsCatalog';
import { downloadTextFile, generateDxfFromEntities } from './services/cadService';
import { exportProjectJsonFile } from './services/projectManagerService';
import { AppRoute } from './types/survey';

/** Geometric slanted blue E emblem matching desktop brand mark */
export const EssBrandMark: React.FC<{ size?: number }> = ({ size = 26 }) => (
  <div
    style={{ width: size, height: size }}
    className="rounded-[5px] bg-[#0B7BE8] flex items-center justify-center shrink-0 shadow-sm"
  >
    <svg viewBox="0 0 24 24" className="w-[70%] h-[70%]" fill="none">
      <path d="M7.5 5.5H18.5L17.6 8.4H10.5L9.9 10.6H16.4L15.6 13.4H9.1L8.4 15.8H16.2L15.3 18.7H4.8L7.5 5.5Z" fill="#FFFFFF" />
    </svg>
  </div>
);

/** Autodesk AutoCAD red square 'A' icon */
const AutoCadSquareIcon: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <div
    className={`${className} rounded-[5px] bg-gradient-to-b from-[#DC2626] to-[#991B1B] border border-[#F87171]/40 flex flex-col items-center justify-center shrink-0 shadow-sm`}
  >
    <span className="text-white font-extrabold text-[13px] leading-none tracking-tight">A</span>
    <span className="text-[5.5px] font-bold text-white/80 leading-none tracking-wider mt-[1px]">ACAD</span>
  </div>
);

/** Autodesk Civil 3D blue square 'C' icon */
const Civil3DSquareIcon: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <div
    className={`${className} rounded-[5px] bg-gradient-to-b from-[#1D78E0] to-[#0E4FA8] border border-[#60A5FA]/45 flex flex-col items-center justify-center shrink-0 shadow-sm`}
  >
    <span className="text-white font-extrabold text-[13px] leading-none tracking-tight">C</span>
    <span className="text-[5.5px] font-bold text-white/85 leading-none tracking-wider mt-[1px]">C3D</span>
  </div>
);

/** Microsoft Excel green workbook icon */
const ExcelGreenIcon: React.FC<{ className?: string }> = ({ className = 'w-7 h-7' }) => (
  <div className={`${className} relative flex items-center justify-center shrink-0`}>
    <div className="w-[82%] h-[86%] rounded-[3px] bg-[#1D8F4E] border border-[#4ADE80]/30 ml-auto grid grid-cols-2 grid-rows-3 gap-[1px] p-[2px]">
      <div className="bg-[#27A85E] rounded-[1px]" />
      <div className="bg-[#166D3B] rounded-[1px]" />
      <div className="bg-[#27A85E] rounded-[1px]" />
      <div className="bg-[#166D3B] rounded-[1px]" />
      <div className="bg-[#27A85E] rounded-[1px]" />
      <div className="bg-[#166D3B] rounded-[1px]" />
    </div>
    <div className="absolute left-0 w-[56%] h-[58%] rounded-[3px] bg-[#146B3A] border border-[#4ADE80]/40 flex items-center justify-center shadow">
      <span className="text-white font-extrabold text-[11px] leading-none">X</span>
    </div>
  </div>
);

/** Perspective highway alignment icon matching left sidebar */
const AlignmentRoadIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className={className}>
    <path d="M6 20L10 4" />
    <path d="M18 20L14 4" />
    <path d="M12 5V8" />
    <path d="M12 11V14" />
    <path d="M12 17V20" />
  </svg>
);

type RibbonMenuId = 'project' | 'management' | 'data-group' | 'import' | 'export' | 'autodesk' | 'output' | null;

const SuiteShell: React.FC = () => {
  const {
    route,
    navigate,
    projects,
    activeProject,
    openProjectById,
    openProjectManager,
    createProjectsBackupNow,
    updateEngineeringProject,
    drawing,
    autodeskStatus,
    reports,
    statusMessage,
    setActiveModal,
    notify,
  } = useSuite();

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [ribbonCollapsed, setRibbonCollapsed] = useState(false);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [ribbonDropdown, setRibbonDropdown] = useState<RibbonMenuId>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  // Expandable sidebar accordion sections (collapsed cleanly on Home)
  const [expandedSidebarSection, setExpandedSidebarSection] = useState<'survey' | 'calc' | 'autodesk' | null>(null);

  const titleDropdownRef = useRef<HTMLDivElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const notifBoxRef = useRef<HTMLDivElement | null>(null);
  const ribbonRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (titleDropdownRef.current && !titleDropdownRef.current.contains(target)) setProjectMenuOpen(false);
      if (searchBoxRef.current && !searchBoxRef.current.contains(target)) setSearchFocused(false);
      if (notifBoxRef.current && !notifBoxRef.current.contains(target)) setNotifMenuOpen(false);
      if (ribbonRef.current && !ribbonRef.current.contains(target)) setRibbonDropdown(null);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const commands: Array<{ label: string; category: string; action: () => void }> = [
      ...TOOLS_CATALOG.map((t) => ({
        label: `Tool ${t.number}: ${t.name}`,
        category: t.category,
        action: () => navigate(t.id),
      })),
      { label: 'New Project (Create)', category: 'Project', action: () => openProjectManager('create') },
      { label: 'Open / Switch Project', category: 'Project', action: () => openProjectManager('dashboard') },
      { label: 'Excel Data Manager (.XLSX Studio)', category: 'Excel', action: () => navigate('excel-workspace') },
      { label: 'Autodesk Integration (AutoCAD & Civil 3D)', category: 'Autodesk', action: () => navigate('autodesk-status') },
      { label: 'Import / Export Data Exchange', category: 'Data', action: () => navigate('import-export') },
      { label: 'Global Batch Processing (01–10)', category: 'Tools', action: () => navigate('bulk-processing') },
      { label: 'Reports Center', category: 'Reports', action: () => navigate('reports') },
      { label: 'Application Settings', category: 'Settings', action: () => navigate('settings') },
      { label: 'CAD Drawing Workspace', category: 'View', action: () => navigate('cad-workspace') },
    ];
    return commands.filter((c) => c.label.toLowerCase().includes(q) || c.category.toLowerCase().includes(q)).slice(0, 8);
  }, [navigate, openProjectManager, searchQuery]);

  const handleSaveProject = () => {
    updateEngineeringProject(activeProject);
    createProjectsBackupNow();
  };

  const handleSaveAsProject = () => {
    exportProjectJsonFile(activeProject);
    notify('success', 'Project Saved As', `Downloaded "${activeProject.projectId}_Project.json".`);
  };

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {
        notify('info', 'Window Maximize', 'Press F11 to toggle full-screen desktop view.');
      });
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const topNavTabs: Array<{ id: string; label: string; activeMatch: (r: AppRoute) => boolean; onClick: () => void }> = [
    { id: 'Home', label: 'Home', activeMatch: (r) => r === 'dashboard', onClick: () => navigate('dashboard') },
    { id: 'Project', label: 'Project', activeMatch: () => false, onClick: () => openProjectManager('dashboard') },
    {
      id: 'Survey',
      label: 'Survey',
      activeMatch: (r) => ['tool-01', 'tool-02', 'tool-09'].includes(r),
      onClick: () => navigate('tool-01'),
    },
    {
      id: 'Calculation',
      label: 'Calculation',
      activeMatch: (r) => ['tool-03', 'tool-04', 'tool-05', 'tool-07'].includes(r),
      onClick: () => navigate('tool-03'),
    },
    {
      id: 'Alignment',
      label: 'Alignment',
      activeMatch: (r) => ['tool-06', 'tool-08'].includes(r),
      onClick: () => navigate('tool-06'),
    },
    {
      id: 'Excel',
      label: 'Excel',
      activeMatch: (r) => r === 'excel-workspace' || r === 'tool-10' || r === 'import-export',
      onClick: () => navigate('excel-workspace'),
    },
    {
      id: 'Autodesk',
      label: 'Autodesk',
      activeMatch: (r) => r === 'autodesk-status',
      onClick: () => navigate('autodesk-status'),
    },
    { id: 'Reports', label: 'Reports', activeMatch: (r) => r === 'reports', onClick: () => navigate('reports') },
    {
      id: 'Tools',
      label: 'Tools',
      activeMatch: (r) => r === 'all-tools' || r === 'bulk-processing',
      onClick: () => navigate('all-tools'),
    },
    { id: 'View', label: 'View', activeMatch: (r) => r === 'cad-workspace', onClick: () => navigate('cad-workspace') },
    { id: 'Help', label: 'Help', activeMatch: () => false, onClick: () => setActiveModal('help') },
  ];

  const renderMainContent = () => {
    switch (route) {
      case 'dashboard':
        return <MainDashboardView />;
      case 'cad-workspace':
        return <CadWorkspaceView />;
      case 'all-tools':
        return <AllToolsView />;
      case 'bulk-processing':
        return <BulkProcessingView />;
      case 'autodesk-status':
        return <AutodeskIntegrationStatusView />;
      case 'excel-workspace':
        return <ExcelWorkspaceView />;
      case 'import-export':
        return <CentralImportExportView />;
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
      default:
        return <MainDashboardView />;
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#111B28] text-[#F5F7FA] select-none">
      {/* 1. TITLE BAR (#172330) */}
      <header className="ess-titlebar h-[44px] px-3.5 flex items-center justify-between gap-3 shrink-0 relative z-40">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileSidebarOpen((v) => !v)}
            className="lg:hidden p-1.5 rounded border border-[#34495C] bg-[#1E2D3C] text-[#F5F7FA]"
            aria-label="Toggle navigation sidebar"
          >
            <Menu className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="flex items-center gap-2.5 shrink-0 text-left"
          >
            <EssBrandMark size={26} />
            <span className="text-[15px] font-bold tracking-tight text-[#F5F7FA] whitespace-nowrap">
              Engineering Survey Suite <span className="font-normal text-[#CBD5E1]">v1.0</span>
            </span>
          </button>

          <span className="hidden md:inline-block h-4 w-px bg-[#34495C] mx-1.5 shrink-0" />

          {/* Active Project Selector */}
          <div ref={titleDropdownRef} className="hidden md:block relative">
            <button
              type="button"
              onClick={() => setProjectMenuOpen((o) => !o)}
              className="flex items-center gap-1.5 px-2 py-1 rounded hover:bg-[#1E2D3C] text-[12.5px] text-[#CBD5E1] hover:text-[#F5F7FA] transition-colors max-w-[280px]"
            >
              <span className="truncate">
                Project: {activeProject.projectName}{autodeskStatus.isReadOnly ? ' (Read Only)' : ''}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-[#8499AE] shrink-0" />
            </button>

            {projectMenuOpen && (
              <div className="absolute left-0 top-full mt-1 w-72 rounded-md border border-[#34495C] bg-[#192837] shadow-2xl py-1 z-50">
                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#8499AE]">
                  Switch Active Project
                </div>
                <div className="max-h-56 overflow-y-auto">
                  {projects.map((p) => {
                    const isCurrent = p.id === activeProject.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          openProjectById(p.id);
                          setProjectMenuOpen(false);
                        }}
                        className="w-full px-3 py-1.5 text-left text-xs hover:bg-[#078BEE] hover:text-white flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate">{p.projectName}</div>
                          <div className="text-[10.5px] opacity-75">{p.location} · {p.status}</div>
                        </div>
                        {isCurrent && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
                <div className="border-t border-[#2E4255] mt-1 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setProjectMenuOpen(false);
                      openProjectManager('create');
                    }}
                    className="w-full px-3 py-1.5 text-left text-xs text-[#38A5FF] hover:bg-[#1E2D3C] font-semibold"
                  >
                    + New Project...
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProjectMenuOpen(false);
                      openProjectManager('dashboard');
                    }}
                    className="w-full px-3 py-1.5 text-left text-xs text-[#CBD5E1] hover:bg-[#1E2D3C]"
                  >
                    Switch / Manage Projects...
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Title Bar Controls: Global Search, Notifications, Settings, Help, Window Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Global Search */}
          <div ref={searchBoxRef} className="relative hidden sm:block">
            <div className="flex items-center bg-[#213142] border border-[#34495C] focus-within:border-[#078BEE] rounded-full h-[29px] px-3 w-[210px] lg:w-[255px]">
              <input
                type="text"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchFocused(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchResults.length > 0) {
                    searchResults[0].action();
                    setSearchQuery('');
                    setSearchFocused(false);
                  } else if (e.key === 'Escape') {
                    setSearchFocused(false);
                  }
                }}
                placeholder="Search commands or tools..."
                className="bg-transparent text-xs text-[#F5F7FA] placeholder:text-[#8FA5BA] focus:outline-none w-full pr-2"
              />
              <Search className="w-3.5 h-3.5 text-[#9BB0C4] shrink-0" />
            </div>

            {searchFocused && searchQuery.trim() && (
              <div className="absolute right-0 top-full mt-1 w-80 rounded-md border border-[#34495C] bg-[#192837] shadow-2xl py-1 z-50">
                {searchResults.length === 0 ? (
                  <div className="px-3 py-2 text-xs text-[#8499AE]">No matching commands or tools found.</div>
                ) : (
                  searchResults.map((res) => (
                    <button
                      key={res.label}
                      type="button"
                      onClick={() => {
                        res.action();
                        setSearchQuery('');
                        setSearchFocused(false);
                      }}
                      className="w-full px-3 py-1.5 text-left text-xs text-[#F5F7FA] hover:bg-[#078BEE] flex items-center justify-between gap-2"
                    >
                      <span className="truncate">{res.label}</span>
                      <span className="text-[10px] font-mono opacity-75 shrink-0">{res.category}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Notifications Bell */}
          <div ref={notifBoxRef} className="relative">
            <button
              type="button"
              onClick={() => setNotifMenuOpen((o) => !o)}
              title="Notifications"
              aria-label="Notifications"
              className="relative p-1.5 rounded hover:bg-[#1E2D3C] text-[#CBD5E1] hover:text-white transition-colors"
            >
              <Bell className="w-4 h-4" />
              {reports.length > 0 && (
                <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#078BEE]" />
              )}
            </button>

            {notifMenuOpen && (
              <div className="absolute right-0 top-full mt-1 w-80 rounded-md border border-[#34495C] bg-[#192837] shadow-2xl py-1.5 z-50">
                <div className="px-3 pb-1 border-b border-[#2E4255] flex items-center justify-between text-xs font-semibold">
                  <span>Suite Notifications &amp; Activity</span>
                  <span className="text-[10px] font-mono text-[#8499AE]">{reports.length}</span>
                </div>
                <div className="max-h-56 overflow-y-auto divide-y divide-[#25384B]">
                  {reports.slice(0, 5).map((r) => (
                    <div key={r.id} className="px-3 py-2 text-xs">
                      <div className="font-semibold text-[#F5F7FA] truncate">{r.title}</div>
                      <div className="text-[11px] text-[#9EB2C5] line-clamp-2">{r.summary}</div>
                    </div>
                  ))}
                  {reports.length === 0 && (
                    <div className="px-3 py-3 text-xs text-[#8499AE]">No recent alerts.</div>
                  )}
                </div>
                <div className="px-3 pt-1.5 border-t border-[#2E4255]">
                  <button
                    type="button"
                    onClick={() => {
                      setNotifMenuOpen(false);
                      navigate('reports');
                    }}
                    className="w-full py-1 rounded bg-[#078BEE] hover:bg-[#0677CD] text-white text-xs font-semibold"
                  >
                    View All Reports
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => navigate('settings')}
            title="Settings"
            aria-label="Settings"
            className="p-1.5 rounded hover:bg-[#1E2D3C] text-[#CBD5E1] hover:text-white transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setActiveModal('help')}
            title="Help & Documentation"
            aria-label="Help"
            className="p-1.5 rounded hover:bg-[#1E2D3C] text-[#CBD5E1] hover:text-white transition-colors"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          {/* Window Controls */}
          <div className="hidden md:flex items-center gap-0.5 ml-1 pl-2 border-l border-[#2B3E52]">
            <button
              type="button"
              onClick={() => setRibbonCollapsed((c) => !c)}
              title={ribbonCollapsed ? 'Restore Ribbon' : 'Minimize Ribbon'}
              aria-label="Minimize Ribbon"
              className="p-1.5 rounded hover:bg-[#1E2D3C] text-[#CBD5E1] hover:text-white"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleToggleFullscreen}
              title="Maximize / Fullscreen"
              aria-label="Maximize Window"
              className="p-1.5 rounded hover:bg-[#1E2D3C] text-[#CBD5E1] hover:text-white"
            >
              <Square className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => navigate('dashboard')}
              title="Return to Home Screen"
              aria-label="Return Home"
              className="p-1.5 rounded hover:bg-red-600/80 text-[#CBD5E1] hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* 2. TOP NAVIGATION BAR (#192837) */}
      <nav className="ess-menubar h-[38px] px-3.5 flex items-center gap-4 lg:gap-6 overflow-x-auto shrink-0">
        {topNavTabs.map((tab) => {
          const isActive = tab.activeMatch(route);
          return (
            <button
              key={tab.id}
              type="button"
              onClick={tab.onClick}
              className={`relative h-full px-1.5 flex items-center text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                isActive ? 'text-[#F5F7FA] font-semibold' : 'text-[#CBD5E1] hover:text-[#F5F7FA]'
              }`}
            >
              <span>{tab.label}</span>
              {isActive && (
                <span className="absolute left-0 right-0 bottom-0 h-[2.5px] bg-[#078BEE] rounded-t" />
              )}
            </button>
          );
        })}
      </nav>

      {/* 3. RIBBON TOOLBAR (#1E2D3C) */}
      {!ribbonCollapsed && (
        <div
          ref={ribbonRef}
          className="ess-ribbon px-3 py-1.5 flex items-stretch gap-2 overflow-x-auto shrink-0 relative z-30"
        >
          {/* GROUP 1: PROJECT */}
          <div className="flex flex-col justify-between pr-3 border-r border-[#34495C] shrink-0 relative">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openProjectManager('create')}
                className="px-2 py-1 rounded hover:bg-[#273B4E] flex flex-col items-center gap-1 min-w-[66px] transition-colors"
              >
                <FilePlus2 className="w-[22px] h-[22px] text-[#E2E8F0]" strokeWidth={1.6} />
                <span className="text-[11px] font-medium text-[#E2E8F0] whitespace-nowrap">New Project</span>
              </button>
              <button
                type="button"
                onClick={() => openProjectManager('dashboard')}
                className="px-2 py-1 rounded hover:bg-[#273B4E] flex flex-col items-center gap-1 min-w-[66px] transition-colors"
              >
                <FolderOpen className="w-[22px] h-[22px] text-[#E2E8F0]" strokeWidth={1.6} />
                <span className="text-[11px] font-medium text-[#E2E8F0] whitespace-nowrap">Open Project</span>
              </button>

              <div className="h-9 w-px bg-[#2F4458] mx-0.5" />

              <button
                type="button"
                onClick={handleSaveProject}
                className="px-2 py-1 rounded hover:bg-[#273B4E] flex flex-col items-center gap-1 min-w-[48px] transition-colors"
              >
                <Save className="w-[22px] h-[22px] text-[#E2E8F0]" strokeWidth={1.6} />
                <span className="text-[11px] font-medium text-[#E2E8F0] whitespace-nowrap">Save</span>
              </button>
              <button
                type="button"
                onClick={handleSaveAsProject}
                className="px-2 py-1 rounded hover:bg-[#273B4E] flex flex-col items-center gap-1 min-w-[54px] transition-colors"
              >
                <div className="relative">
                  <Save className="w-[22px] h-[22px] text-[#E2E8F0]" strokeWidth={1.6} />
                  <PencilLine className="w-2.5 h-2.5 text-[#38A5FF] absolute -right-1 -bottom-0.5 bg-[#1E2D3C] rounded-sm" />
                </div>
                <span className="text-[11px] font-medium text-[#E2E8F0] whitespace-nowrap">Save As</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setRibbonDropdown(ribbonDropdown === 'project' ? null : 'project')}
              className="mt-0.5 flex items-center justify-center gap-0.5 text-[11px] text-[#A9BCCF] hover:text-white"
            >
              <span>Project</span>
              <ChevronDown className="w-3 h-3" />
            </button>

            {ribbonDropdown === 'project' && (
              <div className="absolute left-0 top-full mt-1 w-52 rounded-md border border-[#34495C] bg-[#192837] shadow-2xl py-1 z-50 text-xs">
                <button type="button" onClick={() => { setRibbonDropdown(null); openProjectManager('create'); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">New Project...</button>
                <button type="button" onClick={() => { setRibbonDropdown(null); openProjectManager('dashboard'); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">Open Project...</button>
                <button type="button" onClick={() => { setRibbonDropdown(null); handleSaveProject(); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">Save Project Snapshot</button>
                <button type="button" onClick={() => { setRibbonDropdown(null); handleSaveAsProject(); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">Save As Project.json</button>
              </div>
            )}
          </div>

          {/* GROUP 2: TOOLS */}
          <div className="flex flex-col justify-between px-2 pr-3 border-r border-[#34495C] shrink-0 relative">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => navigate('all-tools')}
                className="px-2 py-1 rounded hover:bg-[#273B4E] flex flex-col items-center gap-1 min-w-[72px] transition-colors"
              >
                <Layers className="w-[22px] h-[22px] text-[#28A0F6]" strokeWidth={1.8} />
                <span className="text-[11px] font-medium text-[#E2E8F0] whitespace-nowrap">All Tools</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('bulk-processing')}
                className="px-2 py-1 rounded hover:bg-[#273B4E] flex flex-col items-center gap-1 min-w-[74px] transition-colors"
              >
                <Activity className="w-[22px] h-[22px] text-[#E2E8F0]" strokeWidth={1.6} />
                <span className="text-[11px] font-medium text-[#E2E8F0] whitespace-nowrap">Batch Tools</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setRibbonDropdown(ribbonDropdown === 'management' ? null : 'management')}
              className="mt-0.5 flex items-center justify-center gap-0.5 text-[11px] text-[#A9BCCF] hover:text-white"
            >
              <span>Tools</span>
              <ChevronDown className="w-3 h-3" />
            </button>

            {ribbonDropdown === 'management' && (
              <div className="absolute left-0 top-full mt-1 w-56 rounded-md border border-[#34495C] bg-[#192837] shadow-2xl py-1 z-50 text-xs">
                <button type="button" onClick={() => { setRibbonDropdown(null); navigate('all-tools'); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">All Survey Tools (01–10)</button>
                <button type="button" onClick={() => { setRibbonDropdown(null); navigate('bulk-processing'); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">Batch Bulk Processing (01–10)</button>
                <button type="button" onClick={() => { setRibbonDropdown(null); navigate('cad-workspace'); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">CAD Drawing Workspace</button>
              </div>
            )}
          </div>

          {/* GROUP 3: DATA */}
          <div className="flex flex-col justify-between px-2 pr-3 border-r border-[#34495C] shrink-0 relative">
            <div className="flex items-center gap-1.5">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setRibbonDropdown(ribbonDropdown === 'import' ? null : 'import')}
                  className="px-2.5 py-1 rounded hover:bg-[#273B4E] flex flex-col items-center gap-1 min-w-[60px] transition-colors"
                >
                  <Download className="w-[22px] h-[22px] text-[#E2E8F0]" strokeWidth={1.6} />
                  <span className="text-[11px] font-medium text-[#E2E8F0] flex items-center gap-0.5 whitespace-nowrap">
                    Import <ChevronDown className="w-3 h-3 opacity-75" />
                  </span>
                </button>

                {ribbonDropdown === 'import' && (
                  <div className="absolute left-0 top-full mt-1 w-64 rounded-md border border-[#34495C] bg-[#192837] shadow-2xl py-1 z-50 text-xs">
                    <button type="button" onClick={() => { setRibbonDropdown(null); navigate('excel-workspace'); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">Enter / Paste Spreadsheet Data...</button>
                    <button type="button" onClick={() => { setRibbonDropdown(null); setActiveModal('open-dxf'); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">Import ASCII .DXF Drawing...</button>
                    <button type="button" onClick={() => { setRibbonDropdown(null); navigate('import-export'); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">Central Import / Export Engine</button>
                  </div>
                )}
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setRibbonDropdown(ribbonDropdown === 'export' ? null : 'export')}
                  className="px-2.5 py-1 rounded hover:bg-[#273B4E] flex flex-col items-center gap-1 min-w-[60px] transition-colors"
                >
                  <Upload className="w-[22px] h-[22px] text-[#E2E8F0]" strokeWidth={1.6} />
                  <span className="text-[11px] font-medium text-[#E2E8F0] flex items-center gap-0.5 whitespace-nowrap">
                    Export <ChevronDown className="w-3 h-3 opacity-75" />
                  </span>
                </button>

                {ribbonDropdown === 'export' && (
                  <div className="absolute left-0 top-full mt-1 w-60 rounded-md border border-[#34495C] bg-[#192837] shadow-2xl py-1 z-50 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setRibbonDropdown(null);
                        downloadTextFile(generateDxfFromEntities(drawing.entities), drawing.fileName.endsWith('.dxf') ? drawing.fileName : `${drawing.fileName}.dxf`);
                        notify('success', 'DXF Exported', `Exported "${drawing.fileName}".`);
                      }}
                      className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]"
                    >
                      Export Current Drawing (.DXF)
                    </button>
                    <button type="button" onClick={() => { setRibbonDropdown(null); navigate('excel-workspace'); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">Export via Excel Studio (.XLSX)</button>
                    <button type="button" onClick={() => { setRibbonDropdown(null); navigate('import-export'); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">Open Central Import / Export</button>
                  </div>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('import-export')}
              className="mt-0.5 flex items-center justify-center gap-0.5 text-[11px] text-[#A9BCCF] hover:text-white"
            >
              <span>Data</span>
              <ChevronDown className="w-3 h-3" />
            </button>
          </div>

          {/* GROUP 4: AUTODESK INTEGRATION */}
          <div className="flex flex-col justify-between px-2 pr-3 border-r border-[#34495C] shrink-0 relative">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigate('autodesk-status')}
                className="px-2 py-1 rounded hover:bg-[#273B4E] flex flex-col items-center gap-1 min-w-[56px] transition-colors"
              >
                <AutoCadSquareIcon className="w-[24px] h-[24px]" />
                <span className="text-[11px] font-medium text-[#E2E8F0] whitespace-nowrap">AutoCAD</span>
              </button>

              <div className="h-9 w-px bg-[#2F4458]" />

              <button
                type="button"
                onClick={() => navigate('autodesk-status')}
                className="px-2 py-1 rounded hover:bg-[#273B4E] flex flex-col items-center gap-1 min-w-[56px] transition-colors"
              >
                <Civil3DSquareIcon className="w-[24px] h-[24px]" />
                <span className="text-[11px] font-medium text-[#E2E8F0] whitespace-nowrap">Civil 3D</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setRibbonDropdown(ribbonDropdown === 'autodesk' ? null : 'autodesk')}
              className="mt-0.5 flex items-center justify-center gap-0.5 text-[11px] text-[#A9BCCF] hover:text-white"
            >
              <span>Autodesk Integration</span>
              <ChevronDown className="w-3 h-3" />
            </button>

            {ribbonDropdown === 'autodesk' && (
              <div className="absolute left-0 top-full mt-1 w-60 rounded-md border border-[#34495C] bg-[#192837] shadow-2xl py-1 z-50 text-xs">
                <button type="button" onClick={() => { setRibbonDropdown(null); navigate('autodesk-status'); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">AutoCAD &amp; Civil 3D Bridge Status</button>
                <button type="button" onClick={() => { setRibbonDropdown(null); setActiveModal('open-dxf'); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">Open DXF Workspace</button>
              </div>
            )}
          </div>

          {/* GROUP 5: OUTPUT */}
          <div className="flex flex-col justify-between px-2 pr-3 border-r border-[#34495C] shrink-0 relative">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => navigate('excel-workspace')}
                className="px-2 py-1 rounded hover:bg-[#273B4E] flex flex-col items-center gap-1 min-w-[56px] transition-colors"
              >
                <ExcelGreenIcon className="w-[24px] h-[24px]" />
                <span className="text-[11px] font-medium text-[#E2E8F0] whitespace-nowrap">Excel</span>
              </button>
              <button
                type="button"
                onClick={() => navigate('reports')}
                className="px-2 py-1 rounded hover:bg-[#273B4E] flex flex-col items-center gap-1 min-w-[56px] transition-colors"
              >
                <BarChart3 className="w-[22px] h-[22px] text-[#E2E8F0]" strokeWidth={1.6} />
                <span className="text-[11px] font-medium text-[#E2E8F0] whitespace-nowrap">Reports</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setRibbonDropdown(ribbonDropdown === 'output' ? null : 'output')}
              className="mt-0.5 flex items-center justify-center gap-0.5 text-[11px] text-[#A9BCCF] hover:text-white"
            >
              <span>Output</span>
              <ChevronDown className="w-3 h-3" />
            </button>

            {ribbonDropdown === 'output' && (
              <div className="absolute left-0 top-full mt-1 w-56 rounded-md border border-[#34495C] bg-[#192837] shadow-2xl py-1 z-50 text-xs">
                <button type="button" onClick={() => { setRibbonDropdown(null); navigate('excel-workspace'); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">Excel Data Manager (.XLSX)</button>
                <button type="button" onClick={() => { setRibbonDropdown(null); navigate('reports'); }} className="w-full px-3 py-1.5 text-left hover:bg-[#078BEE]">Survey &amp; Audit Reports</button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* BODY: FIXED LEFT SIDEBAR + MAIN VIEWPORT */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {mobileSidebarOpen && (
          <div
            onClick={() => setMobileSidebarOpen(false)}
            className="lg:hidden fixed inset-0 z-30 bg-black/60"
          />
        )}

        {/* 4. LEFT SIDEBAR (#192A39, fixed 228px) */}
        <aside
          className={`ess-sidebar w-[228px] shrink-0 flex flex-col justify-between overflow-y-auto z-40 transition-transform duration-150 ${
            mobileSidebarOpen ? 'fixed inset-y-0 left-0 translate-x-0' : 'hidden lg:flex'
          }`}
        >
          <div className="p-2.5 space-y-1">
            {/* Home */}
            <button
              type="button"
              onClick={() => {
                navigate('dashboard');
                setMobileSidebarOpen(false);
              }}
              className={`w-full px-3 py-2 rounded-md text-left text-[13px] font-medium flex items-center gap-3 transition-colors ${
                route === 'dashboard'
                  ? 'bg-gradient-to-r from-[#1A70D6] to-[#175BB3] text-white border border-[#3894F6]/60 shadow-sm font-semibold'
                  : 'text-[#DCE5EE] hover:bg-[#22364A] hover:text-white'
              }`}
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>Home</span>
            </button>

            {/* Projects */}
            <button
              type="button"
              onClick={() => {
                openProjectManager('dashboard');
                setMobileSidebarOpen(false);
              }}
              className="w-full px-3 py-2 rounded-md text-left text-[13px] font-medium flex items-center gap-3 transition-colors text-[#DCE5EE] hover:bg-[#22364A] hover:text-white"
            >
              <FolderOpen className="w-4 h-4 shrink-0 text-[#CBD5E1]" />
              <span>Projects</span>
            </button>

            {/* Survey Tools > */}
            <div>
              <button
                type="button"
                onClick={() => setExpandedSidebarSection(expandedSidebarSection === 'survey' ? null : 'survey')}
                className={`w-full px-3 py-2 rounded-md text-left text-[13px] font-medium flex items-center justify-between transition-colors ${
                  ['tool-01', 'tool-02', 'tool-09', 'all-tools'].includes(route)
                    ? 'bg-[#22364A] text-white'
                    : 'text-[#DCE5EE] hover:bg-[#22364A] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Layers className="w-4 h-4 shrink-0 text-[#CBD5E1]" />
                  <span>Survey Tools</span>
                </span>
                <ChevronRight
                  className={`w-3.5 h-3.5 text-[#8FA5BA] transition-transform ${
                    expandedSidebarSection === 'survey' ? 'rotate-90' : ''
                  }`}
                />
              </button>
              {expandedSidebarSection === 'survey' && (
                <div className="ml-6 pl-2.5 border-l border-[#2E4255] mt-1 mb-1 space-y-0.5">
                  {(
                    [
                      ['tool-01', '01 · Text Plotter'],
                      ['tool-02', '02 · Polyline Creator'],
                      ['tool-09', '09 · Custom Line Patterns'],
                      ['all-tools', 'All Tools (01–10)'],
                    ] as Array<[AppRoute, string]>
                  ).map(([targetRoute, title]) => (
                    <button
                      key={targetRoute}
                      type="button"
                      onClick={() => {
                        navigate(targetRoute);
                        setMobileSidebarOpen(false);
                      }}
                      className={`w-full px-2 py-1 rounded text-left text-[11.5px] truncate ${
                        route === targetRoute
                          ? 'bg-[#078BEE] text-white font-semibold'
                          : 'text-[#B9C7D6] hover:bg-[#22364A] hover:text-white'
                      }`}
                    >
                      {title}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Calculations > */}
            <div>
              <button
                type="button"
                onClick={() => setExpandedSidebarSection(expandedSidebarSection === 'calc' ? null : 'calc')}
                className={`w-full px-3 py-2 rounded-md text-left text-[13px] font-medium flex items-center justify-between transition-colors ${
                  ['tool-03', 'tool-04', 'tool-05', 'tool-07'].includes(route)
                    ? 'bg-[#22364A] text-white'
                    : 'text-[#DCE5EE] hover:bg-[#22364A] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Calculator className="w-4 h-4 shrink-0 text-[#CBD5E1]" />
                  <span>Calculations</span>
                </span>
                <ChevronRight
                  className={`w-3.5 h-3.5 text-[#8FA5BA] transition-transform ${
                    expandedSidebarSection === 'calc' ? 'rotate-90' : ''
                  }`}
                />
              </button>
              {expandedSidebarSection === 'calc' && (
                <div className="ml-6 pl-2.5 border-l border-[#2E4255] mt-1 mb-1 space-y-0.5">
                  {(
                    [
                      ['tool-03', '03 · Distance Calculator'],
                      ['tool-04', '04 · Coordinate Converter'],
                      ['tool-05', '05 · KML / KMZ Converter'],
                      ['tool-07', '07 · Line Dimensioning'],
                    ] as Array<[AppRoute, string]>
                  ).map(([targetRoute, title]) => (
                    <button
                      key={targetRoute}
                      type="button"
                      onClick={() => {
                        navigate(targetRoute);
                        setMobileSidebarOpen(false);
                      }}
                      className={`w-full px-2 py-1 rounded text-left text-[11.5px] truncate ${
                        route === targetRoute
                          ? 'bg-[#078BEE] text-white font-semibold'
                          : 'text-[#B9C7D6] hover:bg-[#22364A] hover:text-white'
                      }`}
                    >
                      {title}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Alignment */}
            <button
              type="button"
              onClick={() => {
                navigate('tool-06');
                setMobileSidebarOpen(false);
              }}
              className={`w-full px-3 py-2 rounded-md text-left text-[13px] font-medium flex items-center gap-3 transition-colors ${
                route === 'tool-06'
                  ? 'bg-gradient-to-r from-[#1A70D6] to-[#175BB3] text-white border border-[#3894F6]/60 shadow-sm font-semibold'
                  : 'text-[#DCE5EE] hover:bg-[#22364A] hover:text-white'
              }`}
            >
              <AlignmentRoadIcon className="w-4 h-4 shrink-0 text-[#CBD5E1]" />
              <span>Alignment</span>
            </button>

            {/* Excel Data */}
            <button
              type="button"
              onClick={() => {
                navigate('excel-workspace');
                setMobileSidebarOpen(false);
              }}
              className={`w-full px-3 py-2 rounded-md text-left text-[13px] font-medium flex items-center gap-3 transition-colors ${
                route === 'excel-workspace'
                  ? 'bg-gradient-to-r from-[#1A70D6] to-[#175BB3] text-white border border-[#3894F6]/60 shadow-sm font-semibold'
                  : 'text-[#DCE5EE] hover:bg-[#22364A] hover:text-white'
              }`}
            >
              <ExcelGreenIcon className="w-[18px] h-[18px]" />
              <span>Excel Data</span>
            </button>

            {/* Autodesk > */}
            <div>
              <button
                type="button"
                onClick={() => setExpandedSidebarSection(expandedSidebarSection === 'autodesk' ? null : 'autodesk')}
                className={`w-full px-3 py-2 rounded-md text-left text-[13px] font-medium flex items-center justify-between transition-colors ${
                  ['autodesk-status', 'cad-workspace'].includes(route)
                    ? 'bg-[#22364A] text-white'
                    : 'text-[#DCE5EE] hover:bg-[#22364A] hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <AutoCadSquareIcon className="w-[18px] h-[18px]" />
                  <span>Autodesk</span>
                </span>
                <ChevronRight
                  className={`w-3.5 h-3.5 text-[#8FA5BA] transition-transform ${
                    expandedSidebarSection === 'autodesk' ? 'rotate-90' : ''
                  }`}
                />
              </button>
              {expandedSidebarSection === 'autodesk' && (
                <div className="ml-6 pl-2.5 border-l border-[#2E4255] mt-1 mb-1 space-y-0.5">
                  {(
                    [
                      ['autodesk-status', 'Autodesk Integration Status'],
                      ['tool-08', '08 · Polyline to Excel'],
                      ['tool-10', '10 · Layer-Wise Export'],
                      ['cad-workspace', 'CAD Drawing Preview'],
                    ] as Array<[AppRoute, string]>
                  ).map(([targetRoute, title]) => (
                    <button
                      key={targetRoute}
                      type="button"
                      onClick={() => {
                        navigate(targetRoute);
                        setMobileSidebarOpen(false);
                      }}
                      className={`w-full px-2 py-1 rounded text-left text-[11.5px] truncate ${
                        route === targetRoute
                          ? 'bg-[#078BEE] text-white font-semibold'
                          : 'text-[#B9C7D6] hover:bg-[#22364A] hover:text-white'
                      }`}
                    >
                      {title}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Reports */}
            <button
              type="button"
              onClick={() => {
                navigate('reports');
                setMobileSidebarOpen(false);
              }}
              className={`w-full px-3 py-2 rounded-md text-left text-[13px] font-medium flex items-center gap-3 transition-colors ${
                route === 'reports'
                  ? 'bg-gradient-to-r from-[#1A70D6] to-[#175BB3] text-white border border-[#3894F6]/60 shadow-sm font-semibold'
                  : 'text-[#DCE5EE] hover:bg-[#22364A] hover:text-white'
              }`}
            >
              <BarChart3 className="w-4 h-4 shrink-0 text-[#CBD5E1]" />
              <span>Reports</span>
            </button>

            {/* Settings */}
            <button
              type="button"
              onClick={() => {
                navigate('settings');
                setMobileSidebarOpen(false);
              }}
              className={`w-full px-3 py-2 rounded-md text-left text-[13px] font-medium flex items-center gap-3 transition-colors ${
                route === 'settings'
                  ? 'bg-gradient-to-r from-[#1A70D6] to-[#175BB3] text-white border border-[#3894F6]/60 shadow-sm font-semibold'
                  : 'text-[#DCE5EE] hover:bg-[#22364A] hover:text-white'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0 text-[#CBD5E1]" />
              <span>Settings</span>
            </button>
          </div>

          {/* Bottom Help & Documentation */}
          <div className="p-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                setActiveModal('help');
                setMobileSidebarOpen(false);
              }}
              className="w-full px-3 py-2 rounded-md text-left text-[13px] font-medium text-[#DCE5EE] hover:bg-[#22364A] hover:text-white flex items-center gap-3 transition-colors"
            >
              <HelpCircle className="w-4 h-4 shrink-0 text-[#CBD5E1]" />
              <span>Help &amp; Documentation</span>
            </button>
          </div>
        </aside>

        {/* 5. MAIN CONTENT VIEWPORT */}
        <main
          className={`flex-1 min-w-0 overflow-hidden cad-adaptive-scope ${
            route === 'dashboard' ? 'bg-[#0C223A] p-0' : 'ess-canvas-shell p-2.5'
          }`}
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={route}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="h-full w-full"
            >
              {renderMainContent()}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Compact Tool Status Strip (shown only inside active modules, omitted on Home screen per screenshot) */}
      {route !== 'dashboard' && (
        <footer className="ess-statusbar px-3 py-1 flex items-center justify-between gap-3 text-[11px] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="truncate text-[#CBD5E1]">{statusMessage}</span>
          </div>
          <div className="hidden md:flex items-center gap-3 font-mono text-[11px] text-[#9EB2C5]">
            <button
              type="button"
              onClick={() => navigate('dashboard')}
              className="text-[#38A5FF] hover:underline font-sans font-semibold flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" /> Back to Home
            </button>
            <span>|</span>
            <span>{activeProject.projectName}</span>
            <span>|</span>
            <span>{drawing.fileName}</span>
            <span>|</span>
            <span className="inline-flex items-center gap-1">
              <Activity className="w-3 h-3 text-emerald-400" />
              {autodeskStatus.autocadConnected ? 'AutoCAD Connected' : 'Autodesk Bridge Ready'}
            </span>
          </div>
        </footer>
      )}

      {/* Global Progress Overlay & Modals */}
      <OperationProgressOverlay />
      <ScrPreviewModal />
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
