import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  FilePlus2,
  FolderOpen,
  HelpCircle,
  Info,
  RotateCcw,
  X,
} from 'lucide-react';
import { useSuite } from '../context/SuiteContext';
import { TOOLS_CATALOG } from '../data/toolsCatalog';
import {
  downloadTextFile,
  generateDxfFromEntities,
  parseDxfFile,
} from '../services/cadService';
import {
  buildCrsFromUtm,
  DEFAULT_PROJECT_FOLDERS,
  EngineeringProject,
  exportProjectJsonFile,
  sanitizeFolderName,
} from '../services/projectManagerService';
import { ToolId } from '../types/survey';

export const SuiteModals: React.FC = () => {
  const {
    route,
    navigate,
    projects,
    activeProject,
    openProjectById,
    createAndActivateProject,
    projectManagerIntent,
    clearProjectManagerIntent,
    drawing,
    loadDrawing,
    resetSampleDrawing,
    activeModal,
    setActiveModal,
    confirmDialog,
    closeConfirm,
    toasts,
    dismissToast,
    notify,
  } = useSuite();

  const dxfInputRef = useRef<HTMLInputElement | null>(null);
  const [projectTab, setProjectTab] = useState<'open' | 'create'>('open');
  const [newProjName, setNewProjName] = useState('');
  const [newProjCode, setNewProjCode] = useState('');
  const [newProjClient, setNewProjClient] = useState('');
  const [newProjLocation, setNewProjLocation] = useState('');
  const [newProjUtmZone, setNewProjUtmZone] = useState(45);
  const [newProjHemi, setNewProjHemi] = useState<'N' | 'S'>('N');

  useEffect(() => {
    if (activeModal === 'projects') {
      setProjectTab(projectManagerIntent === 'create' ? 'create' : 'open');
    }
  }, [activeModal, projectManagerIntent]);

  const handleQuickCreateProject = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newProjName.trim();
    const cleanCode = newProjCode.trim() || `ESS-${new Date().getFullYear()}-${String(projects.length + 1).padStart(2, '0')}`;
    if (!cleanName) {
      notify('warning', 'Project Name Required', 'Enter a project name before creating.');
      return;
    }
    const crsInfo = buildCrsFromUtm(newProjUtmZone, newProjHemi);
    const nowStamp = new Date().toLocaleString();
    const created: EngineeringProject = {
      id: `proj-${Date.now()}`,
      projectName: cleanName,
      projectId: cleanCode,
      client: newProjClient.trim() || 'Engineering Survey Client',
      contractor: '',
      consultant: '',
      projectManager: activeProject.projectManager || 'Sr. Project Engineer',
      surveyEngineer: activeProject.surveyEngineer || 'Survey Engineer',
      location: newProjLocation.trim() || 'Project Corridor',
      state: '',
      district: '',
      country: '',
      roadName: cleanName,
      highwayNumber: '',
      projectType: 'Survey & Alignment',
      packageNumber: '',
      startingChainage: '0+000.000',
      endingChainage: '5+000.000',
      projectLengthKm: 5,
      projectDescription: 'Created from Suite Project Workspace.',
      crs: crsInfo.crs,
      epsgCode: crsInfo.epsgCode,
      datum: 'WGS 84',
      projection: 'Transverse Mercator (UTM)',
      utmZone: newProjUtmZone,
      hemisphere: newProjHemi,
      linearUnits: 'Meters (m)',
      elevationUnits: 'Meters (m)',
      coordinatePrecision: 3,
      verticalDatum: 'MSL / EGM2008',
      startDate: new Date().toISOString().slice(0, 10),
      expectedCompletionDate: '',
      actualCompletionDate: '',
      status: 'Active',
      createdAt: nowStamp,
      lastModifiedAt: nowStamp,
      rootFolderPath: `C:/EngineeringSurveySuite/Projects/${sanitizeFolderName(cleanName)}`,
      folders: [...DEFAULT_PROJECT_FOLDERS],
      files: [],
      cadAttachments: [],
    };
    createAndActivateProject(created);
    setNewProjName('');
    setNewProjCode('');
    setNewProjClient('');
    setNewProjLocation('');
    clearProjectManagerIntent();
    setActiveModal(null);
  };

  const activeToolDef = route.startsWith('tool-')
    ? TOOLS_CATALOG.find((t) => t.id === (route as ToolId))
    : null;

  const handleDxfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = await parseDxfFile(file);
      loadDrawing(parsed);
      setActiveModal(null);
    } catch (err) {
      notify('error', 'CAD Import Failed', err instanceof Error ? err.message : 'Unable to parse CAD file.');
    }
  };

  return (
    <>
      {/* Toast Notifications */}
      <div className="fixed bottom-14 right-4 z-[60] flex flex-col gap-2 max-w-sm pointer-events-none">
        <AnimatePresence initial={false}>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, x: 18, scale: 0.97 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 16, scale: 0.97 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className={`pointer-events-auto rounded-md shadow-xl border px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
                t.type === 'success'
                  ? 'bg-[#192822] border-emerald-500/60 text-emerald-50'
                  : t.type === 'error'
                  ? 'bg-[#2c191d] border-red-500/60 text-red-50'
                  : t.type === 'warning'
                  ? 'bg-[#2c2416] border-amber-500/60 text-amber-50'
                  : 'bg-[#1e2736] border-blue-500/60 text-slate-50'
              }`}
            >
              {t.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              ) : t.type === 'error' || t.type === 'warning' ? (
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              )}
              <div className="flex-1 min-w-0">
                <div className="font-bold">{t.title}</div>
                <div className="text-[11px] opacity-90">{t.message}</div>
              </div>
              <button type="button" onClick={() => dismissToast(t.id)} className="opacity-70 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* Confirmation Dialog */}
      {confirmDialog && (
        <div className="fixed inset-0 z-[55] bg-black/65 flex items-center justify-center p-4">
          <div className="w-full max-w-md ess-panel overflow-hidden shadow-2xl">
            <div className="ess-panel-header px-4 py-2.5 flex items-center justify-between">
              <span className="text-sm font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                {confirmDialog.title}
              </span>
              <button type="button" onClick={closeConfirm} className="p-0.5 hover:bg-[var(--cad-card-hover)] rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[var(--cad-card)] space-y-4">
              <p className="text-xs text-[var(--cad-text-secondary)] leading-relaxed">{confirmDialog.message}</p>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={closeConfirm} className="ess-btn-white px-3.5 py-1.5 rounded text-xs font-semibold">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    confirmDialog.onConfirm();
                    closeConfirm();
                  }}
                  className={`${
                    confirmDialog.variant === 'danger' ? 'ess-btn-red' : 'ess-btn-blue'
                  } px-3.5 py-1.5 rounded text-xs font-semibold`}
                >
                  {confirmDialog.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* HELP MODAL */}
      {activeModal === 'help' && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl ess-panel overflow-hidden shadow-2xl">
            <div className="ess-panel-header px-4 py-2.5 flex items-center justify-between">
              <span className="text-sm font-bold flex items-center gap-2">
                <HelpCircle className="w-4 h-4 text-blue-400" />
                {activeToolDef
                  ? `Help — Tool ${activeToolDef.number}: ${activeToolDef.name}`
                  : 'Engineering Survey Suite v1.0 — User Guide'}
              </span>
              <button type="button" onClick={() => setActiveModal(null)} className="p-0.5 hover:bg-[var(--cad-card-hover)] rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[var(--cad-card)] max-h-[72vh] overflow-y-auto space-y-3 text-xs text-[var(--cad-text)]">
              {activeToolDef ? (
                <>
                  <p className="font-semibold text-sm">{activeToolDef.helpSummary}</p>
                  <div className="bg-[var(--cad-card-alt)] border border-[var(--cad-border)] rounded p-3 space-y-1.5">
                    <div className="font-bold text-blue-400">Step-by-Step Workflow</div>
                    <ol className="list-decimal pl-5 space-y-1 text-[var(--cad-text-secondary)]">
                      {activeToolDef.helpSteps.map((s, idx) => (
                        <li key={idx}>{s}</li>
                      ))}
                    </ol>
                  </div>
                  {activeToolDef.limitations && (
                    <div className="bg-amber-500/10 border border-amber-500/35 rounded p-3 text-amber-300">
                      <strong>Engineering Scope &amp; Limitations:</strong> {activeToolDef.limitations}
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-2.5">
                  <p className="font-medium text-[var(--cad-text-secondary)]">
                    Select any survey, alignment, calculation, or CAD export tool below.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {TOOLS_CATALOG.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setActiveModal(null);
                          navigate(t.id);
                        }}
                        className="text-left bg-[var(--cad-card-alt)] hover:border-blue-500 border border-[var(--cad-border)] rounded p-2.5 transition-colors"
                      >
                        <div className="font-bold text-[var(--cad-text)]">
                          Tool {t.number}: {t.name}
                        </div>
                        <p className="text-[11px] text-[var(--cad-text-secondary)] mt-0.5">{t.helpSummary}</p>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex justify-end pt-2">
                <button type="button" onClick={() => setActiveModal(null)} className="ess-btn-blue px-4 py-1.5 rounded text-xs font-semibold">
                  Close Help
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* OPEN DXF / CAD WORKSPACE MODAL */}
      {activeModal === 'open-dxf' && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="w-full max-w-xl ess-panel overflow-hidden shadow-2xl">
            <div className="ess-panel-header px-4 py-2.5 flex items-center justify-between">
              <span className="text-sm font-bold flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-amber-400" />
                Open CAD Drawing (DXF Workspace)
              </span>
              <button type="button" onClick={() => setActiveModal(null)} className="p-0.5 hover:bg-[var(--cad-card-hover)] rounded">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 bg-[var(--cad-card)] space-y-3 text-xs">
              <input ref={dxfInputRef} type="file" accept=".dxf,.dwg" onChange={handleDxfUpload} className="hidden" />

              <div className="bg-[var(--cad-card-alt)] border border-[var(--cad-border)] rounded p-3 space-y-1">
                <div className="font-bold text-[var(--cad-text)]">Active Drawing: {drawing.fileName}</div>
                <div className="text-[var(--cad-text-secondary)] tabular-nums">
                  Source: {drawing.source} · Entities: <strong>{drawing.entities.length}</strong> · Layers:{' '}
                  <strong>{new Set(drawing.entities.map((e) => e.layer)).size}</strong>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => dxfInputRef.current?.click()}
                  className="ess-btn-green px-3.5 py-2 rounded text-xs font-semibold flex items-center gap-1.5"
                >
                  <FolderOpen className="w-4 h-4" /> Import ASCII .DXF Drawing
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const dxf = generateDxfFromEntities(drawing.entities);
                    downloadTextFile(dxf, drawing.fileName.endsWith('.dxf') ? drawing.fileName : `${drawing.fileName}.dxf`);
                    notify('success', 'DXF Exported', `Saved current workspace as "${drawing.fileName}".`);
                  }}
                  className="ess-btn-blue px-3.5 py-2 rounded text-xs font-semibold flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" /> Download Current (.DXF)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetSampleDrawing();
                    setActiveModal(null);
                  }}
                  className="ess-btn-white px-3 py-2 rounded text-xs font-semibold flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Load Sample Corridor DXF
                </button>
              </div>

              <p className="text-[11px] text-[var(--cad-text-muted)]">
                Entities loaded here are immediately available across CAD Workspace and Tools 02, 05, 06, 07, 08, 09, and 10.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE PROJECT SWITCHER / QUICK CREATE MODAL */}
      {activeModal === 'projects' && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
          <div className="w-full max-w-xl ess-panel overflow-hidden shadow-2xl">
            <div className="ess-panel-header px-4 py-2.5 flex items-center justify-between">
              <span className="text-sm font-bold flex items-center gap-2">
                {projectTab === 'create' ? (
                  <FilePlus2 className="w-4 h-4 text-blue-400" />
                ) : (
                  <FolderOpen className="w-4 h-4 text-blue-400" />
                )}
                {projectTab === 'create' ? 'Create New Survey Project' : 'Open / Switch Active Project'}
              </span>
              <button
                type="button"
                onClick={() => {
                  clearProjectManagerIntent();
                  setActiveModal(null);
                }}
                className="p-0.5 hover:bg-[var(--cad-card-hover)] rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 bg-[var(--cad-card)] space-y-3 text-xs">
              <div className="flex items-center gap-1.5 border-b border-[var(--cad-border)] pb-2">
                <button
                  type="button"
                  onClick={() => setProjectTab('open')}
                  className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                    projectTab === 'open' ? 'bg-blue-600 text-white' : 'bg-[var(--cad-card-alt)] text-[var(--cad-text-secondary)]'
                  }`}
                >
                  Existing Projects ({projects.length})
                </button>
                <button
                  type="button"
                  onClick={() => setProjectTab('create')}
                  className={`px-3 py-1.5 rounded text-xs font-semibold transition-colors ${
                    projectTab === 'create' ? 'bg-blue-600 text-white' : 'bg-[var(--cad-card-alt)] text-[var(--cad-text-secondary)]'
                  }`}
                >
                  + New Project
                </button>
              </div>

              {projectTab === 'open' ? (
                <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
                  {projects.map((p) => {
                    const isCurrent = p.id === activeProject.id;
                    return (
                      <div
                        key={p.id}
                        className={`p-3 rounded border flex items-center justify-between gap-3 ${
                          isCurrent
                            ? 'bg-blue-600/15 border-blue-500'
                            : 'bg-[var(--cad-card-alt)] border-[var(--cad-border)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[var(--cad-text)] flex items-center gap-2">
                            <span className="truncate">{p.projectName}</span>
                            {isCurrent && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-semibold">
                                Active
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-[var(--cad-text-secondary)] mt-0.5">
                            {p.crs} ({p.epsgCode}) · {p.status}
                          </div>
                          <div className="text-[11px] text-[var(--cad-text-muted)] truncate">
                            {p.location} · Modified {p.lastModifiedAt}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              exportProjectJsonFile(p);
                              notify('success', 'Project Exported', `Downloaded "${p.projectId}_Project.json".`);
                            }}
                            className="ess-btn-white px-2.5 py-1.5 rounded text-[11px] font-semibold"
                          >
                            Export JSON
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              openProjectById(p.id);
                              clearProjectManagerIntent();
                              setActiveModal(null);
                            }}
                            className="ess-btn-blue px-3 py-1.5 rounded text-[11px] font-semibold flex items-center gap-1"
                          >
                            {isCurrent ? <Check className="w-3.5 h-3.5" /> : null}
                            {isCurrent ? 'Selected' : 'Activate'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <form onSubmit={handleQuickCreateProject} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-[var(--cad-text-secondary)] mb-1">Project Name *</label>
                      <input
                        type="text"
                        required
                        value={newProjName}
                        onChange={(e) => setNewProjName(e.target.value)}
                        placeholder="e.g., SH-14 Bypass Alignment Survey"
                        className="ess-input w-full"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[var(--cad-text-secondary)] mb-1">Project Code</label>
                      <input
                        type="text"
                        value={newProjCode}
                        onChange={(e) => setNewProjCode(e.target.value)}
                        placeholder="e.g., ESS-2026-SH14"
                        className="ess-input w-full font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[var(--cad-text-secondary)] mb-1">Client / Authority</label>
                      <input
                        type="text"
                        value={newProjClient}
                        onChange={(e) => setNewProjClient(e.target.value)}
                        placeholder="e.g., State Highway Authority"
                        className="ess-input w-full"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[var(--cad-text-secondary)] mb-1">Location / Corridor</label>
                      <input
                        type="text"
                        value={newProjLocation}
                        onChange={(e) => setNewProjLocation(e.target.value)}
                        placeholder="e.g., Sector IV – Ring Road"
                        className="ess-input w-full"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[var(--cad-text-secondary)] mb-1">WGS84 UTM Zone</label>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={newProjUtmZone}
                        onChange={(e) => setNewProjUtmZone(Math.min(60, Math.max(1, parseInt(e.target.value, 10) || 45)))}
                        className="ess-input w-full font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[var(--cad-text-secondary)] mb-1">Hemisphere</label>
                      <select
                        value={newProjHemi}
                        onChange={(e) => setNewProjHemi(e.target.value as 'N' | 'S')}
                        className="ess-input w-full"
                      >
                        <option value="N">Northern (N)</option>
                        <option value="S">Southern (S)</option>
                      </select>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        clearProjectManagerIntent();
                        setActiveModal(null);
                      }}
                      className="ess-btn-white px-3.5 py-1.5 rounded text-xs font-semibold"
                    >
                      Cancel
                    </button>
                    <button type="submit" className="ess-btn-blue px-4 py-1.5 rounded text-xs font-semibold">
                      Create &amp; Activate
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
