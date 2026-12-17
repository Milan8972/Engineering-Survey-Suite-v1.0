import React, { useEffect, useMemo, useState } from 'react';
import { FolderKanban, Keyboard, Layers, Search, X } from 'lucide-react';
import { useSuite } from '../context/SuiteContext';
import { TOOLS_CATALOG } from '../data/toolsCatalog';
import { exportProjectJsonFile, exportProjectStructureZip } from '../services/projectManagerService';
import { ToolId } from '../types/survey';

interface ShortcutItem {
  id: string;
  keys: string[];
  category: 'Tool Toggling' | 'Project Files' | 'Workspace';
  label: string;
  description: string;
  action: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return target.isContentEditable;
}

export const ShortcutHelperModal: React.FC = () => {
  const {
    route,
    navigate,
    activeProject,
    createProjectsBackupNow,
    activeModal,
    setActiveModal,
    autoLispModalToolId,
    setAutoLispModalToolId,
    openAutoLispForTool,
    codeModal,
    setCodeModal,
    confirmDialog,
    closeConfirm,
    notify,
  } = useSuite();

  const [filterCategory, setFilterCategory] = useState<'All' | ShortcutItem['category']>('All');
  const [search, setSearch] = useState('');

  const cycleTool = (delta: 1 | -1) => {
    const idx = TOOLS_CATALOG.findIndex((t) => t.id === route);
    if (idx === -1) {
      navigate(delta === 1 ? TOOLS_CATALOG[0].id : TOOLS_CATALOG[TOOLS_CATALOG.length - 1].id);
      return;
    }
    const nextIdx = (idx + delta + TOOLS_CATALOG.length) % TOOLS_CATALOG.length;
    navigate(TOOLS_CATALOG[nextIdx].id);
  };

  const shortcuts: ShortcutItem[] = useMemo(
    () => [
      {
        id: 'toggle-tools-1-9',
        keys: ['Alt', '1 – 9'],
        category: 'Tool Toggling',
        label: 'Open Tools 01 – 09',
        description: 'Jump directly to Text Plotter (01) through Custom Line Patterns (09).',
        action: () => {
          setActiveModal(null);
          navigate('tool-01');
        },
      },
      {
        id: 'toggle-tool-10',
        keys: ['Alt', '0'],
        category: 'Tool Toggling',
        label: 'Open Tool 10 — Layer-Wise Export',
        description: 'Switch straight to Layer-Wise Coordinate Export to Excel.',
        action: () => {
          setActiveModal(null);
          navigate('tool-10');
        },
      },
      {
        id: 'toggle-tool-11',
        keys: ['Alt', 'Shift', '1'],
        category: 'Tool Toggling',
        label: 'Open Tool 11 — Auto Level Levelling',
        description: 'Open Differential & Fly Levelling Calculation & Adjustment.',
        action: () => {
          setActiveModal(null);
          navigate('tool-11');
        },
      },
      {
        id: 'toggle-tool-12',
        keys: ['Alt', 'Shift', '2'],
        category: 'Tool Toggling',
        label: 'Open Tool 12 — Project Manager',
        description: 'Open multi-project repository, folders & file manager.',
        action: () => {
          setActiveModal(null);
          navigate('tool-12');
        },
      },
      {
        id: 'toggle-tool-13',
        keys: ['Alt', 'Shift', '3'],
        category: 'Tool Toggling',
        label: 'Open Tool 13 — Survey Data Validator',
        description: 'Open Survey QC Validator, coordinate anomaly checks & audit log.',
        action: () => {
          setActiveModal(null);
          navigate('tool-13');
        },
      },
      {
        id: 'cycle-prev-tool',
        keys: ['['],
        category: 'Tool Toggling',
        label: 'Previous Tool',
        description: 'Step backward through Tools 01–13 (when not typing in a field).',
        action: () => {
          setActiveModal(null);
          cycleTool(-1);
        },
      },
      {
        id: 'cycle-next-tool',
        keys: [']'],
        category: 'Tool Toggling',
        label: 'Next Tool',
        description: 'Step forward through Tools 01–13 (when not typing in a field).',
        action: () => {
          setActiveModal(null);
          cycleTool(1);
        },
      },
      {
        id: 'nav-all-tools',
        keys: ['Alt', 'A'],
        category: 'Tool Toggling',
        label: 'All Tools Directory',
        description: 'Browse, filter, and launch any of the 13 engineering tools.',
        action: () => {
          setActiveModal(null);
          navigate('all-tools');
        },
      },
      {
        id: 'nav-home',
        keys: ['Alt', 'H'],
        category: 'Tool Toggling',
        label: 'Main Dashboard',
        description: 'Return to Engineering Survey Suite home dashboard.',
        action: () => {
          setActiveModal(null);
          navigate('dashboard');
        },
      },
      {
        id: 'proj-manager',
        keys: ['Alt', 'P'],
        category: 'Project Files',
        label: 'Project Manager & Files',
        description: `Open active project "${activeProject.projectId}" dashboard and file manager.`,
        action: () => {
          setActiveModal(null);
          navigate('tool-12');
        },
      },
      {
        id: 'proj-zip',
        keys: ['Alt', 'F'],
        category: 'Project Files',
        label: 'Export Project Folders (.ZIP)',
        description: `Download standardized folders + Project.json archive for ${activeProject.projectId}.`,
        action: async () => {
          setActiveModal(null);
          const fn = await exportProjectStructureZip(activeProject);
          notify('success', 'Project ZIP Exported', `Downloaded "${fn}".`);
        },
      },
      {
        id: 'proj-json',
        keys: ['Alt', 'J'],
        category: 'Project Files',
        label: 'Export Project.json',
        description: `Save ${activeProject.projectId} metadata & file index as JSON.`,
        action: () => {
          setActiveModal(null);
          const fn = exportProjectJsonFile(activeProject);
          notify('success', 'Project JSON Saved', `Downloaded "${fn}".`);
        },
      },
      {
        id: 'proj-backup',
        keys: ['Alt', 'B'],
        category: 'Project Files',
        label: 'Create Repository Backup Snapshot',
        description: 'Write an immediate recovery snapshot of all project files & metadata.',
        action: () => {
          setActiveModal(null);
          createProjectsBackupNow();
        },
      },
      {
        id: 'proj-open-dxf',
        keys: ['Alt', 'O'],
        category: 'Project Files',
        label: 'Open DWG / DXF Drawing',
        description: 'Load an ASCII DXF CAD drawing into the active CAD workspace.',
        action: () => setActiveModal('open-dxf'),
      },
      {
        id: 'proj-open-excel',
        keys: ['Alt', 'E'],
        category: 'Project Files',
        label: 'Open Excel / CSV Workbook',
        description: 'Inspect Excel/CSV survey sheets before importing into a tool.',
        action: () => setActiveModal('open-excel'),
      },
      {
        id: 'ws-autolisp',
        keys: ['Alt', 'L'],
        category: 'Workspace',
        label: 'Central AutoLISP (.LSP) Engine',
        description: 'Open the shared AutoLISP studio, APPLOAD generator & diagnostics.',
        action: () => {
          setActiveModal(null);
          navigate('autolisp-manager');
        },
      },
      {
        id: 'ws-tool-lisp',
        keys: ['Alt', 'G'],
        category: 'Workspace',
        label: 'Quick AutoLISP (.LSP) for Active Tool',
        description: 'Generate or execute the .LSP routine for whichever tool (01–13) is open.',
        action: () => {
          setActiveModal(null);
          const target: ToolId = route.startsWith('tool-') ? (route as ToolId) : 'tool-01';
          openAutoLispForTool(target);
        },
      },
      {
        id: 'ws-autodesk',
        keys: ['Alt', 'U'],
        category: 'Workspace',
        label: 'Autodesk Integration Status',
        description: 'Inspect AutoCAD / Civil 3D adapter, drawing units & CRS status.',
        action: () => {
          setActiveModal(null);
          navigate('autodesk-status');
        },
      },
      {
        id: 'ws-excel-studio',
        keys: ['Alt', 'X'],
        category: 'Workspace',
        label: 'Central Microsoft Excel Studio',
        description: 'Open advanced Excel workbooks, formulas, templates, charts & 21 QA checks.',
        action: () => {
          setActiveModal(null);
          navigate('excel-workspace');
        },
      },
      {
        id: 'ws-shortcuts',
        keys: ['?', 'or', 'Alt + K'],
        category: 'Workspace',
        label: 'Toggle Shortcut Helper',
        description: 'Show or close this keyboard shortcut reference modal.',
        action: () => setActiveModal(activeModal === 'shortcuts' ? null : 'shortcuts'),
      },
      {
        id: 'ws-escape',
        keys: ['Esc'],
        category: 'Workspace',
        label: 'Close Active Modal / Dialog',
        description: 'Dismiss open shortcut, AutoLISP, Help, About, or file import modals.',
        action: () => {
          setActiveModal(null);
          setAutoLispModalToolId(null);
          setCodeModal(null);
          closeConfirm();
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeModal, activeProject, route]
  );

  // Global keyboard shortcut listener
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDialog) {
          closeConfirm();
          return;
        }
        if (codeModal) {
          setCodeModal(null);
          return;
        }
        if (autoLispModalToolId) {
          setAutoLispModalToolId(null);
          return;
        }
        if (activeModal) {
          setActiveModal(null);
          return;
        }
        return;
      }

      const typing = isEditableTarget(e.target);

      // "?" (outside inputs) or Alt+K toggles this modal
      if ((!typing && e.key === '?') || (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        setActiveModal(activeModal === 'shortcuts' ? null : 'shortcuts');
        return;
      }

      // Single-key tool cycling when not typing inside an input
      if (!typing && !e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === '[') {
          e.preventDefault();
          cycleTool(-1);
          return;
        }
        if (e.key === ']') {
          e.preventDefault();
          cycleTool(1);
          return;
        }
      }

      if (!e.altKey || e.ctrlKey || e.metaKey) return;

      // Alt + Shift + 1/2/3 -> Tools 11, 12, 13
      if (e.shiftKey) {
        if (e.code === 'Digit1') {
          e.preventDefault();
          setActiveModal(null);
          navigate('tool-11');
          return;
        }
        if (e.code === 'Digit2') {
          e.preventDefault();
          setActiveModal(null);
          navigate('tool-12');
          return;
        }
        if (e.code === 'Digit3') {
          e.preventDefault();
          setActiveModal(null);
          navigate('tool-13');
          return;
        }
        return;
      }

      // Alt + 1..9 -> Tools 01..09, Alt + 0 -> Tool 10
      const digitMatch = e.code.match(/^Digit([0-9])$/);
      if (digitMatch) {
        e.preventDefault();
        setActiveModal(null);
        const num = digitMatch[1] === '0' ? '10' : `0${digitMatch[1]}`;
        navigate(`tool-${num}` as ToolId);
        return;
      }

      const k = e.key.toLowerCase();
      if (k === 'h') {
        e.preventDefault();
        setActiveModal(null);
        navigate('dashboard');
      } else if (k === 'a') {
        e.preventDefault();
        setActiveModal(null);
        navigate('all-tools');
      } else if (k === 'p') {
        e.preventDefault();
        setActiveModal(null);
        navigate('tool-12');
      } else if (k === 'l') {
        e.preventDefault();
        setActiveModal(null);
        navigate('autolisp-manager');
      } else if (k === 'u') {
        e.preventDefault();
        setActiveModal(null);
        navigate('autodesk-status');
      } else if (k === 'o') {
        e.preventDefault();
        setActiveModal('open-dxf');
      } else if (k === 'e') {
        e.preventDefault();
        setActiveModal('open-excel');
      } else if (k === 'b') {
        e.preventDefault();
        createProjectsBackupNow();
      } else if (k === 'j') {
        e.preventDefault();
        const fn = exportProjectJsonFile(activeProject);
        notify('success', 'Project JSON Saved', `Downloaded "${fn}".`);
      } else if (k === 'f') {
        e.preventDefault();
        void exportProjectStructureZip(activeProject).then((fn) => {
          notify('success', 'Project ZIP Exported', `Downloaded "${fn}".`);
        });
      } else if (k === 'g') {
        e.preventDefault();
        const target: ToolId = route.startsWith('tool-') ? (route as ToolId) : 'tool-01';
        openAutoLispForTool(target);
      } else if (k === 'x') {
        e.preventDefault();
        setActiveModal(null);
        navigate('excel-workspace');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeModal, activeProject, autoLispModalToolId, codeModal, confirmDialog, route]);

  if (activeModal !== 'shortcuts') return null;

  const q = search.trim().toLowerCase();
  const visible = shortcuts.filter((item) => {
    const matchCat = filterCategory === 'All' || item.category === filterCategory;
    const matchSearch =
      !q ||
      item.label.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.keys.join(' ').toLowerCase().includes(q);
    return matchCat && matchSearch;
  });

  const sections: Array<ShortcutItem['category']> = ['Tool Toggling', 'Project Files', 'Workspace'];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => setActiveModal(null)}
    >
      <div
        className="w-full max-w-3xl ess-panel overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ess-panel-header px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Keyboard className="w-4 h-4 text-sky-300 shrink-0" />
            <div>
              <div className="text-sm font-bold leading-tight">Keyboard Shortcuts — Tools &amp; Project Files</div>
              <div className="text-[11px] text-sky-200">
                Press <span className="font-mono font-bold">?</span> or{' '}
                <span className="font-mono font-bold">Alt + K</span> anytime to toggle this guide · Click any row to run
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveModal(null)}
            className="p-1 rounded hover:bg-white/15 text-white"
            aria-label="Close keyboard shortcuts modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 bg-[#eaf2fc] space-y-3 text-xs">
          {/* Search & Category Filter */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {(['All', 'Tool Toggling', 'Project Files', 'Workspace'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setFilterCategory(cat)}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold border transition-colors whitespace-nowrap ${
                    filterCategory === cat
                      ? 'bg-[#1758b8] text-white border-blue-700'
                      : 'bg-white text-blue-950 border-blue-200 hover:bg-blue-50'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="relative min-w-[200px] flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter shortcuts or keys..."
                className="ess-input w-full pl-8 text-xs"
              />
            </div>
          </div>

          {/* Shortcut Sections */}
          <div className="max-h-[58vh] overflow-y-auto space-y-3 pr-1">
            {sections
              .filter((sec) => filterCategory === 'All' || filterCategory === sec)
              .map((sec) => {
                const items = visible.filter((i) => i.category === sec);
                if (items.length === 0) return null;
                return (
                  <div key={sec} className="bg-white border border-blue-200 rounded-lg overflow-hidden">
                    <div className="px-3 py-1.5 bg-gradient-to-r from-[#e3eefb] to-[#f2f7fe] border-b border-blue-200 flex items-center gap-2 font-extrabold text-blue-950">
                      {sec === 'Tool Toggling' ? (
                        <Layers className="w-3.5 h-3.5 text-blue-700" />
                      ) : sec === 'Project Files' ? (
                        <FolderKanban className="w-3.5 h-3.5 text-teal-700" />
                      ) : (
                        <Keyboard className="w-3.5 h-3.5 text-indigo-700" />
                      )}
                      <span>{sec}</span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {items.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={item.action}
                          className="w-full px-3 py-2 flex items-center justify-between gap-3 text-left hover:bg-blue-50/80 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900">{item.label}</div>
                            <div className="text-[11px] text-slate-600 truncate">{item.description}</div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {item.keys.map((k, idx) =>
                              k === 'or' ? (
                                <span key={idx} className="text-[10px] text-slate-400 px-0.5">
                                  or
                                </span>
                              ) : (
                                <kbd
                                  key={idx}
                                  className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 shadow-[0_1px_0_#cbd5e1] font-mono text-[11px] font-bold text-blue-950 tabular-nums whitespace-nowrap"
                                >
                                  {k}
                                </kbd>
                              )
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}

            {visible.length === 0 && (
              <div className="bg-white border border-blue-200 rounded-lg p-6 text-center text-slate-600">
                No shortcuts matched &ldquo;{search}&rdquo;.
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-1 text-[11px] text-slate-600">
            <span>
              Active Project: <strong className="font-mono text-teal-800">{activeProject.projectId}</strong> ·{' '}
              Single-key shortcuts (<span className="font-mono">[ ] ?</span>) pause while editing text fields.
            </span>
            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="ess-btn-blue px-4 py-1.5 rounded text-xs font-bold"
            >
              Done (Esc)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
