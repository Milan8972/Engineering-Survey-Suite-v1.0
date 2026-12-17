import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  Edit3,
  FileCheck2,
  FileCode2,
  FilePlus2,
  FileSpreadsheet,
  FolderKanban,
  FolderOpen,
  FolderPlus,
  FolderTree,
  History,
  Layers,
  Pencil,
  Plug,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { TOOLS_CATALOG } from '../../data/toolsCatalog';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import { LandXMLExportService } from '../../services/autodesk/CentralImportExportService';
import { generateDxfFromEntities } from '../../services/cadService';
import { ExcelIntegrationManager } from '../../services/excel';
import {
  buildCrsFromUtm,
  DEFAULT_PROJECT_FOLDERS,
  detectExtensionFromFilename,
  EngineeringProject,
  exportProjectJsonFile,
  exportProjectStructureZip,
  ProjectCadAttachment,
  ProjectFileEntry,
  ProjectStatus,
  sanitizeFolderName,
  SUPPORTED_PROJECT_EXTENSIONS,
  validateProjectFields,
  validateProjectJsonPayload,
} from '../../services/projectManagerService';
import { ToolHeaderBanner } from '../ToolHeaderBanner';

type TabKey = 'dashboard' | 'editor' | 'folders' | 'files' | 'cad' | 'json';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function createEmptyProjectDraft(utmZone: number, hemisphere: 'N' | 'S'): EngineeringProject {
  const { crs, epsgCode } = buildCrsFromUtm(utmZone, hemisphere);
  const nowDate = new Date().toISOString().slice(0, 10);
  const nowStamp = new Date().toLocaleString();
  const seq = String(Math.floor(100 + Math.random() * 899));
  return {
    id: `proj-${Date.now()}`,
    projectName: '',
    projectId: `ESS-${new Date().getFullYear()}-${seq}`,
    client: '',
    contractor: '',
    consultant: '',
    projectManager: '',
    surveyEngineer: '',
    location: '',
    state: '',
    district: '',
    country: 'India',
    roadName: '',
    highwayNumber: '',
    projectType: 'Highway Survey',
    packageNumber: '',
    startingChainage: '0+000.000',
    endingChainage: '10+000.000',
    projectLengthKm: 10.0,
    projectDescription: '',
    crs,
    epsgCode,
    datum: 'WGS 84',
    projection: 'Transverse Mercator (UTM)',
    utmZone,
    hemisphere,
    linearUnits: 'Meters (m)',
    elevationUnits: 'Meters (m)',
    coordinatePrecision: 3,
    verticalDatum: 'EGM2008 / MSL',
    startDate: nowDate,
    expectedCompletionDate: '',
    actualCompletionDate: '',
    status: 'Active',
    createdAt: nowStamp,
    lastModifiedAt: nowStamp,
    rootFolderPath: 'C:/EngineeringSurveySuite/Projects/New_Project',
    folders: [...DEFAULT_PROJECT_FOLDERS],
    files: [
      {
        id: `pf-json-${Date.now()}`,
        fileName: 'Project.json',
        extension: 'JSON',
        folderPath: 'Root',
        sizeBytes: 2048,
        modifiedAt: nowStamp,
        version: 1,
        isMissing: false,
        history: [{ timestamp: nowStamp, action: 'Added', version: 1, note: 'Initialized Project.json metadata.' }],
      },
    ],
    cadAttachments: [],
  };
}

export const Tool12ProjectManager: React.FC = () => {
  const {
    projects,
    activeProject,
    recentProjectIds,
    projectStorageRecovered,
    settings,
    drawing,
    civil3dDoc,
    autodeskStatus,
    openProjectById,
    createAndActivateProject,
    updateEngineeringProject,
    renameEngineeringProject,
    archiveEngineeringProject,
    restoreEngineeringProject,
    deleteEngineeringProject,
    restoreProjectsFromBackup,
    createProjectsBackupNow,
    registerProjectFile,
    navigate,
    openAutoLispForTool,
    notify,
    requestConfirm,
    setCodeModal,
  } = useSuite();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const jsonImportRef = useRef<HTMLInputElement | null>(null);
  const cadAttachRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | ProjectStatus>('All');
  const [refreshTick, setRefreshTick] = useState(0);

  // Create / Edit Project form state
  const [editorMode, setEditorMode] = useState<'create' | 'edit'>('edit');
  const [draft, setDraft] = useState<EngineeringProject>(activeProject);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  // Rename inline modal state
  const [renameTargetId, setRenameTargetId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // Folder manager state
  const [selectedFolder, setSelectedFolder] = useState<string>('01_Input/Excel');
  const [newFolderInput, setNewFolderInput] = useState('');

  // File manager state
  const [fileSearch, setFileSearch] = useState('');
  const [fileExtFilter, setFileExtFilter] = useState<string>('All');
  const [fileFolderFilter, setFileFolderFilter] = useState<string>('All');
  const [selectedFileForHistory, setSelectedFileForHistory] = useState<ProjectFileEntry | null>(null);

  // CAD Attachment form
  const [cadAppType, setCadAppType] = useState<'AutoCAD' | 'Civil 3D'>('AutoCAD');
  const [cadAttachPath, setCadAttachPath] = useState('01_Input/DWG/Survey_Base_Plan.dwg');

  // JSON test input
  const [corruptTestJson, setCorruptTestJson] = useState('');
  const [jsonTestResult, setJsonTestResult] = useState<string | null>(null);

  // KPI Metrics
  const counts = useMemo(() => {
    void refreshTick;
    return {
      total: projects.length,
      active: projects.filter((p) => p.status === 'Active').length,
      completed: projects.filter((p) => p.status === 'Completed').length,
      archived: projects.filter((p) => p.status === 'Archived').length,
    };
  }, [projects, refreshTick]);

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      const matchStatus = statusFilter === 'All' || p.status === statusFilter;
      const matchQuery =
        !q ||
        p.projectName.toLowerCase().includes(q) ||
        p.projectId.toLowerCase().includes(q) ||
        p.client.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q) ||
        p.highwayNumber.toLowerCase().includes(q);
      return matchStatus && matchQuery;
    });
  }, [projects, searchQuery, statusFilter]);

  const recentProjects = useMemo(
    () =>
      recentProjectIds
        .map((id) => projects.find((p) => p.id === id))
        .filter((p): p is EngineeringProject => Boolean(p))
        .slice(0, 4),
    [projects, recentProjectIds]
  );

  // File diagnostics for active project
  const fileDiagnostics = useMemo(() => {
    const missingCount = activeProject.files.filter((f) => f.isMissing).length;
    const nameCounts = new Map<string, number>();
    activeProject.files.forEach((f) => {
      const k = f.fileName.toLowerCase();
      nameCounts.set(k, (nameCounts.get(k) || 0) + 1);
    });
    const duplicateNames = Array.from(nameCounts.entries())
      .filter(([, count]) => count > 1)
      .map(([name]) => name);
    return { missingCount, duplicateNames };
  }, [activeProject.files]);

  const filteredFiles = useMemo(() => {
    const q = fileSearch.trim().toLowerCase();
    return activeProject.files.filter((f) => {
      const matchExt = fileExtFilter === 'All' || f.extension === fileExtFilter;
      const matchFolder = fileFolderFilter === 'All' || f.folderPath === fileFolderFilter;
      const matchQ =
        !q ||
        f.fileName.toLowerCase().includes(q) ||
        f.folderPath.toLowerCase().includes(q) ||
        (f.notes || '').toLowerCase().includes(q);
      return matchExt && matchFolder && matchQ;
    });
  }, [activeProject.files, fileExtFilter, fileFolderFilter, fileSearch]);

  const startNewProject = () => {
    setEditorMode('create');
    setDraft(createEmptyProjectDraft(settings.defaultUtmZone, settings.defaultHemisphere));
    setValidationErrors([]);
    setActiveTab('editor');
  };

  const startEditProject = (proj: EngineeringProject) => {
    setEditorMode('edit');
    setDraft({ ...proj, folders: [...proj.folders], files: [...proj.files], cadAttachments: [...proj.cadAttachments] });
    setValidationErrors([]);
    setActiveTab('editor');
  };

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateProjectFields(draft, projects, editorMode === 'edit' ? draft.id : undefined);
    if (!check.valid) {
      setValidationErrors(check.errors);
      notify('error', 'Validation Failed', check.errors[0]);
      return;
    }
    setValidationErrors([]);
    const normalizedRoot = `C:/EngineeringSurveySuite/Projects/${sanitizeFolderName(draft.projectName)}`;
    const normalizedDraft: EngineeringProject = {
      ...draft,
      rootFolderPath: normalizedRoot,
      lastModifiedAt: new Date().toLocaleString(),
    };
    if (editorMode === 'create') {
      createAndActivateProject(normalizedDraft);
    } else {
      updateEngineeringProject(normalizedDraft);
    }
    setActiveTab('dashboard');
  };

  const handleAddCustomFolder = () => {
    const clean = newFolderInput.trim().replace(/^\/+|\/+$/g, '');
    if (!clean) return;
    if (activeProject.folders.includes(clean)) {
      notify('warning', 'Duplicate Folder', `Folder "${clean}" already exists.`);
      return;
    }
    updateEngineeringProject({
      ...activeProject,
      folders: [...activeProject.folders, clean].sort(),
    });
    setNewFolderInput('');
    notify('success', 'Folder Created', `Added "${clean}" to "${activeProject.projectName}".`);
  };

  const handleRemoveCustomFolder = (folder: string) => {
    requestConfirm({
      title: 'Remove Custom Folder Reference?',
      message: `Remove folder "${folder}" from the project folder tree? Existing tracked files will remain intact.`,
      confirmLabel: 'Remove Folder',
      variant: 'danger',
      onConfirm: () => {
        updateEngineeringProject({
          ...activeProject,
          folders: activeProject.folders.filter((f) => f !== folder),
        });
      },
    });
  };

  const handleAddFilesFromDisk = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = Array.from(e.target.files || []);
    e.target.value = '';
    if (list.length === 0) return;

    const now = new Date().toLocaleString();
    const additions: ProjectFileEntry[] = [];
    for (const file of list) {
      const ext = detectExtensionFromFilename(file.name);
      let textContent: string | undefined;
      if (['DXF', 'CSV', 'TXT', 'KML', 'LandXML', 'GeoJSON', 'JSON'].includes(ext) && file.size < 450_000) {
        try {
          textContent = await file.text();
        } catch {
          textContent = undefined;
        }
      }
      const existing = activeProject.files.find(
        (f) => f.fileName.toLowerCase() === file.name.toLowerCase() && f.folderPath === selectedFolder
      );
      additions.push({
        id: `pf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fileName: file.name,
        extension: ext,
        folderPath: selectedFolder,
        sizeBytes: file.size,
        modifiedAt: new Date(file.lastModified).toLocaleString(),
        version: existing ? existing.version + 1 : 1,
        isMissing: false,
        sourceTool: 'Tool 12 File Manager',
        notes: existing
          ? `Added new version v${existing.version + 1} (original v${existing.version} preserved in history)`
          : 'Added to project folder.',
        textContent,
        history: [
          ...(existing?.history || []),
          {
            timestamp: now,
            action: existing ? 'Versioned' : 'Imported',
            version: existing ? existing.version + 1 : 1,
            note: `Imported "${file.name}" into ${selectedFolder}.`,
          },
        ],
      });
    }

    updateEngineeringProject({
      ...activeProject,
      files: [...additions, ...activeProject.files],
    });
    notify('success', 'Files Registered', `Added ${additions.length} file(s) to "${selectedFolder}" without overwriting originals.`);
  };

  const handleToggleMissingFlag = (fileId: string) => {
    const now = new Date().toLocaleString();
    updateEngineeringProject({
      ...activeProject,
      files: activeProject.files.map((f) => {
        if (f.id !== fileId) return f;
        const nextMissing = !f.isMissing;
        return {
          ...f,
          isMissing: nextMissing,
          history: [
            ...f.history,
            {
              timestamp: now,
              action: nextMissing ? 'Verified Missing' : 'Restored Reference',
              version: f.version,
              note: nextMissing ? 'Marked missing during disk audit check.' : 'File reference restored / verified.',
            },
          ],
        };
      }),
    });
  };

  const handleAttachCadFromDisk = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const now = new Date().toLocaleString();
    const targetSubfolder = cadAppType === 'Civil 3D' ? '02_Working/Civil3D' : '01_Input/DWG';
    const newAtt: ProjectCadAttachment = {
      id: `cad-${Date.now()}`,
      drawingName: file.name,
      filePath: `${targetSubfolder}/${file.name}`,
      application: cadAppType,
      detectedVersion:
        cadAppType === 'Civil 3D'
          ? autodeskStatus.civil3dVersion || autodeskStatus.civil3dDetectedVersions[0] || 'Civil 3D Bridge'
          : autodeskStatus.autocadVersion || autodeskStatus.autocadDetectedVersions[0] || 'AutoCAD Bridge',
      drawingUnits: activeProject.linearUnits,
      coordinateSystem: activeProject.crs,
      epsgCode: activeProject.epsgCode,
      attachedAt: now,
      isMissingReference: false,
      isActiveWorkspace: false,
      notes: `Attached ${cadAppType} reference without altering drawing CRS.`,
    };

    updateEngineeringProject({
      ...activeProject,
      cadAttachments: [newAtt, ...activeProject.cadAttachments],
    });
    notify('success', `${cadAppType} Drawing Attached`, `Linked "${file.name}" (${activeProject.crs}) to project.`);
  };

  const handleAttachCustomPath = () => {
    const clean = cadAttachPath.trim();
    if (!clean) return;
    const name = clean.split(/[\\/]/).pop() || clean;
    const now = new Date().toLocaleString();
    const att: ProjectCadAttachment = {
      id: `cad-${Date.now()}`,
      drawingName: name,
      filePath: clean,
      application: cadAppType,
      detectedVersion:
        cadAppType === 'Civil 3D'
          ? autodeskStatus.civil3dVersion || autodeskStatus.civil3dDetectedVersions[0] || 'Civil 3D 2024'
          : autodeskStatus.autocadVersion || autodeskStatus.autocadDetectedVersions[0] || 'AutoCAD 2024',
      drawingUnits: autodeskStatus.drawingUnits,
      coordinateSystem: autodeskStatus.coordinateSystem.name,
      epsgCode: autodeskStatus.coordinateSystem.code,
      attachedAt: now,
      isMissingReference: false,
      isActiveWorkspace: false,
    };
    updateEngineeringProject({
      ...activeProject,
      cadAttachments: [att, ...activeProject.cadAttachments],
    });
    notify('success', 'Drawing Reference Added', `Attached "${name}" (${cadAppType}).`);
  };

  const handleSaveCadOutputToProject = (kind: 'DXF' | 'LandXML') => {
    if (kind === 'DXF') {
      const content = generateDxfFromEntities(drawing.entities);
      const fn = `${sanitizeFolderName(activeProject.projectId)}_ActiveDrawing.dxf`;
      registerProjectFile({
        fileName: fn,
        folderPath: '03_Output/DXF',
        sizeBytes: content.length,
        sourceTool: 'Tool 12 / Autodesk CAD',
        note: `Saved ${drawing.entities.length} entities from active CAD Workspace.`,
        textContent: content,
      });
      notify('success', 'Saved DXF to Project Output', `Recorded "${fn}" in 03_Output/DXF.`);
    } else {
      const content = LandXMLExportService.generateLandXml(civil3dDoc, activeProject.linearUnits);
      const fn = `${sanitizeFolderName(activeProject.projectId)}_Civil3D_Model.xml`;
      registerProjectFile({
        fileName: fn,
        folderPath: '03_Output/LandXML',
        sizeBytes: content.length,
        sourceTool: 'Tool 12 / Civil 3D',
        note: `Saved Civil 3D COGO/Alignments/TIN LandXML 1.2.`,
        textContent: content,
      });
      notify('success', 'Saved LandXML to Project Output', `Recorded "${fn}" in 03_Output/LandXML.`);
    }
  };

  const handleImportProjectJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      const res = validateProjectJsonPayload(raw);
      if (!res.ok || !res.project) {
        notify('error', 'Invalid Project.json', res.error || 'Corrupted metadata.');
        return;
      }
      const dup = projects.find((p) => p.projectId.toLowerCase() === res.project!.projectId.toLowerCase());
      const candidate: EngineeringProject = dup
        ? { ...res.project, id: `proj-${Date.now()}`, projectId: `${res.project.projectId}-IMP` }
        : res.project;
      createAndActivateProject(candidate);
      if (dup) {
        notify('warning', 'Duplicate Project ID Adjusted', `Imported with unique Project ID "${candidate.projectId}".`);
      }
    } catch (err) {
      notify('error', 'JSON Read Error', err instanceof Error ? err.message : 'Unable to parse Project.json.');
    }
  };

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      <ToolHeaderBanner toolId="tool-12" />

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0c2d62] border border-blue-400/30 rounded-lg p-1.5 shrink-0">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['dashboard', 'Project Dashboard'],
              ['editor', editorMode === 'create' ? 'New Project' : 'Edit Active Project'],
              ['folders', 'Folders & Tree'],
              ['files', `File Manager (${activeProject.files.length})`],
              ['cad', 'AutoCAD & Civil 3D'],
              ['json', 'JSON, Backup & Tools'],
            ] as Array<[TabKey, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                if (key === 'editor' && editorMode === 'edit') {
                  setDraft(activeProject);
                }
                setActiveTab(key);
              }}
              className={`px-3 py-1.5 rounded text-xs font-bold transition-colors ${
                activeTab === key ? 'bg-[#1f78e8] text-white shadow' : 'text-sky-100 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-sky-100 px-2">
          <span className="font-semibold">Active:</span>
          <span className="font-bold text-amber-300 truncate max-w-[180px]">{activeProject.projectName}</span>
          <span className="font-mono text-sky-200">({activeProject.projectId})</span>
          <button
            type="button"
            onClick={() => {
              ExcelIntegrationManager.openFromToolPayload({
                title: `${activeProject.projectName} (${activeProject.projectId}) — File Inventory`,
                fileName: `${activeProject.projectId}_Project_Files.xlsx`,
                sourceTool: 'Tool 12 (Project Manager)',
                sheetName: 'Project_Files',
                headers: ['File Name', 'Folder Path', 'Extension', 'Source Tool', 'Size (Bytes)', 'Modified At'],
                rows:
                  activeProject.files.length > 0
                    ? activeProject.files.map((f) => [
                        f.fileName,
                        f.folderPath,
                        f.extension,
                        f.sourceTool || 'Project Manager',
                        f.sizeBytes,
                        f.modifiedAt,
                      ])
                    : [['(No files registered yet)', '01_Input/Excel', '.xlsx', 'Tool 12', 0, activeProject.createdAt]],
                groupByColumn: 'Folder Path',
                numericColumn: 'Size (Bytes)',
              });
              navigate('excel-workspace');
              notify('success', 'Opened in Excel Studio', `Loaded ${activeProject.files.length} tracked project files into Central Excel Engine.`);
            }}
            className="ess-btn-white px-2 py-1 rounded text-[10px] font-bold text-emerald-900 flex items-center gap-1 ml-1"
            title="Open Active Project File Inventory & Report in Central Microsoft Excel Studio"
          >
            <FileSpreadsheet className="w-3 h-3 text-emerald-700" />
            Excel Studio
          </button>
          <button
            type="button"
            onClick={() => openAutoLispForTool('tool-12')}
            className="ess-btn-white px-2 py-1 rounded text-[10px] font-bold text-blue-950 ml-1"
            title="Generate or execute Project Drawing Inventory AutoLISP (ESS_PROJINVENTORY)"
          >
            AutoLISP (.LSP)
          </button>
        </div>
      </div>

      {projectStorageRecovered && (
        <div className="px-3 py-2 rounded bg-amber-50 border border-amber-400 text-amber-900 text-xs flex items-center gap-2 shrink-0">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
          <span>Corrupted primary project JSON was safely caught on startup and recovered cleanly.</span>
        </div>
      )}

      {/* TAB CONTENT */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 text-xs">
        {activeTab === 'dashboard' && (
          <div className="space-y-3">
            {/* Summary KPI Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[
                { label: 'Total Projects', val: counts.total, color: 'text-blue-900', bg: 'bg-white border-blue-200' },
                { label: 'Active Projects', val: counts.active, color: 'text-emerald-700', bg: 'bg-emerald-50/70 border-emerald-300' },
                { label: 'Completed Projects', val: counts.completed, color: 'text-sky-800', bg: 'bg-sky-50/70 border-sky-300' },
                { label: 'Archived Projects', val: counts.archived, color: 'text-slate-600', bg: 'bg-slate-50 border-slate-300' },
              ].map((kpi) => (
                <div key={kpi.label} className={`ess-panel p-3 border ${kpi.bg}`}>
                  <div className="text-[11px] font-bold text-slate-500">{kpi.label}</div>
                  <div className={`text-2xl font-extrabold font-mono tabular-nums mt-0.5 ${kpi.color}`}>{kpi.val}</div>
                </div>
              ))}
            </div>

            {/* Action Toolbar & Search */}
            <div className="ess-panel p-3 bg-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" onClick={startNewProject} className="ess-btn-green px-3 py-1.5 rounded font-bold flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5" /> New Project
                </button>
                <button type="button" onClick={() => startEditProject(activeProject)} className="ess-btn-blue px-3 py-1.5 rounded font-bold flex items-center gap-1.5">
                  <Edit3 className="w-3.5 h-3.5" /> Edit Active
                </button>
                <button type="button" onClick={() => setActiveTab('folders')} className="ess-btn-blue px-3 py-1.5 rounded font-bold flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5" /> Open Project Folder
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const fn = await exportProjectStructureZip(activeProject);
                    notify('success', 'Project Folders Packaged', `Downloaded "${fn}" with full 01_Input–05_Backup hierarchy & Project.json.`);
                  }}
                  className="ess-btn-white px-3 py-1.5 rounded font-bold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-teal-700" /> Download Folder Structure (.ZIP)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRefreshTick((t) => t + 1);
                    notify('info', 'Refreshed', `Synchronized ${projects.length} project records.`);
                  }}
                  className="ess-btn-white px-2.5 py-1.5 rounded font-bold flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Refresh
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search project, ID, client..."
                    className="ess-input pl-8 pr-2.5 py-1 w-52"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'All' | ProjectStatus)}
                  className="ess-input py-1"
                >
                  <option value="All">All Statuses</option>
                  <option value="Active">Active</option>
                  <option value="Completed">Completed</option>
                  <option value="Archived">Archived</option>
                </select>
              </div>
            </div>

            {/* Recent Projects */}
            {recentProjects.length > 0 && (
              <div className="ess-panel p-3 bg-[#edf4fc]">
                <div className="font-extrabold text-blue-950 mb-2">Recent Projects</div>
                <div className="flex flex-wrap gap-2">
                  {recentProjects.map((rp) => (
                    <button
                      key={rp.id}
                      type="button"
                      onClick={() => openProjectById(rp.id)}
                      className={`px-3 py-1.5 rounded border text-left transition-colors ${
                        rp.id === activeProject.id
                          ? 'bg-blue-700 text-white border-blue-800'
                          : 'bg-white text-blue-950 border-blue-200 hover:border-blue-500'
                      }`}
                    >
                      <div className="font-bold text-[11px]">{rp.projectName}</div>
                      <div className={`text-[10px] font-mono ${rp.id === activeProject.id ? 'text-sky-200' : 'text-slate-500'}`}>
                        {rp.projectId} · {rp.crs}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Inline Rename Dialog */}
            {renameTargetId && (
              <div className="ess-panel p-3 bg-amber-50 border border-amber-400 flex flex-wrap items-center gap-2">
                <span className="font-bold text-amber-950">Rename Project:</span>
                <input
                  type="text"
                  value={renameValue}
                  onChange={(e) => setRenameValue(e.target.value)}
                  className="ess-input flex-1 min-w-[240px]"
                />
                <button
                  type="button"
                  onClick={() => {
                    renameEngineeringProject(renameTargetId, renameValue);
                    setRenameTargetId(null);
                  }}
                  className="ess-btn-green px-3 py-1 rounded font-bold"
                >
                  Save Name
                </button>
                <button
                  type="button"
                  onClick={() => setRenameTargetId(null)}
                  className="ess-btn-white px-3 py-1 rounded font-bold"
                >
                  Cancel
                </button>
              </div>
            )}

            {/* Projects Table */}
            <div className="ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-4 py-2 font-bold">Engineering Projects Directory</div>
              <div className="overflow-x-auto">
                <table className="ess-table w-full text-left">
                  <thead>
                    <tr>
                      <th>Project ID</th>
                      <th>Project Name &amp; Highway</th>
                      <th>Client / Location</th>
                      <th>CRS &amp; Units</th>
                      <th>Status</th>
                      <th>Created / Modified</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProjects.map((p) => {
                      const isActive = p.id === activeProject.id;
                      return (
                        <tr key={p.id} className={isActive ? 'bg-blue-50/70' : ''}>
                          <td className="font-mono font-bold text-blue-950 whitespace-nowrap">
                            {p.projectId}
                            {isActive && <div className="text-[10px] text-emerald-700 font-sans">● Active Workspace</div>}
                          </td>
                          <td>
                            <div className="font-extrabold text-blue-950">{p.projectName}</div>
                            <div className="text-[10px] text-slate-500">
                              {p.highwayNumber || p.projectType} · Ch {p.startingChainage} – {p.endingChainage} ({p.projectLengthKm} km)
                            </div>
                          </td>
                          <td>
                            <div className="font-semibold text-slate-800">{p.client}</div>
                            <div className="text-[10px] text-slate-500">{p.location}</div>
                          </td>
                          <td className="font-mono text-[11px]">
                            <div>{p.crs}</div>
                            <div className="text-slate-500">
                              {p.epsgCode} · {p.linearUnits}
                            </div>
                          </td>
                          <td>
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                p.status === 'Active'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : p.status === 'Completed'
                                  ? 'bg-sky-100 text-sky-900'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {p.status}
                            </span>
                          </td>
                          <td className="font-mono text-[10px] text-slate-600 whitespace-nowrap">
                            <div>C: {p.createdAt}</div>
                            <div>M: {p.lastModifiedAt}</div>
                          </td>
                          <td className="text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {!isActive && (
                                <button
                                  type="button"
                                  onClick={() => openProjectById(p.id)}
                                  className="ess-btn-green px-2 py-1 rounded text-[10px] font-bold"
                                >
                                  Open
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => startEditProject(p)}
                                title="Edit Project Details"
                                className="ess-btn-blue px-2 py-1 rounded text-[10px] font-bold"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRenameTargetId(p.id);
                                  setRenameValue(p.projectName);
                                }}
                                title="Rename Project"
                                className="ess-btn-white px-2 py-1 rounded text-[10px] font-bold"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              {p.status !== 'Archived' ? (
                                <button
                                  type="button"
                                  onClick={() => archiveEngineeringProject(p.id)}
                                  title="Archive Project"
                                  className="ess-btn-white px-2 py-1 rounded text-[10px] font-bold"
                                >
                                  <Archive className="w-3 h-3 text-slate-700" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => restoreEngineeringProject(p.id)}
                                  title="Restore Project"
                                  className="ess-btn-blue px-2 py-1 rounded text-[10px] font-bold"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  requestConfirm({
                                    title: `Delete Project "${p.projectName}"?`,
                                    message: `Remove "${p.projectName}" (${p.projectId}) from the suite project directory? Export Project.json first if you want an external archive.`,
                                    confirmLabel: 'Delete Project',
                                    variant: 'danger',
                                    onConfirm: () => deleteEngineeringProject(p.id),
                                  })
                                }
                                title="Delete Project"
                                className="ess-btn-red px-2 py-1 rounded text-[10px] font-bold"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'editor' && (
          <form onSubmit={handleSaveEditor} className="space-y-3">
            {validationErrors.length > 0 && (
              <div className="p-3 rounded bg-red-50 border border-red-400 text-red-900 space-y-1">
                <div className="font-extrabold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-red-600" /> Please resolve required project fields:
                </div>
                <ul className="list-disc pl-5 text-[11px]">
                  {validationErrors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {/* General Info */}
              <div className="ess-panel overflow-hidden bg-white">
                <div className="ess-panel-header px-4 py-2 font-bold">1. General Project Information</div>
                <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 mb-0.5">Project Name *</label>
                    <input
                      type="text"
                      required
                      value={draft.projectName}
                      onChange={(e) => setDraft({ ...draft, projectName: e.target.value })}
                      placeholder="e.g. NH-16 6-Laning Expressway Survey"
                      className="ess-input w-full font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5">Unique Project ID *</label>
                    <input
                      type="text"
                      required
                      value={draft.projectId}
                      onChange={(e) => setDraft({ ...draft, projectId: e.target.value })}
                      className="ess-input w-full font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5">Client *</label>
                    <input
                      type="text"
                      required
                      value={draft.client}
                      onChange={(e) => setDraft({ ...draft, client: e.target.value })}
                      className="ess-input w-full"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5">Contractor</label>
                    <input type="text" value={draft.contractor} onChange={(e) => setDraft({ ...draft, contractor: e.target.value })} className="ess-input w-full" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5">Consultant</label>
                    <input type="text" value={draft.consultant} onChange={(e) => setDraft({ ...draft, consultant: e.target.value })} className="ess-input w-full" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5">Project Manager</label>
                    <input type="text" value={draft.projectManager} onChange={(e) => setDraft({ ...draft, projectManager: e.target.value })} className="ess-input w-full" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5">Survey Engineer</label>
                    <input type="text" value={draft.surveyEngineer} onChange={(e) => setDraft({ ...draft, surveyEngineer: e.target.value })} className="ess-input w-full" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 mb-0.5">Location / Site Corridor *</label>
                    <input type="text" required value={draft.location} onChange={(e) => setDraft({ ...draft, location: e.target.value })} className="ess-input w-full" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5">District</label>
                    <input type="text" value={draft.district} onChange={(e) => setDraft({ ...draft, district: e.target.value })} className="ess-input w-full" />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-0.5">State / Province</label>
                    <input type="text" value={draft.state} onChange={(e) => setDraft({ ...draft, state: e.target.value })} className="ess-input w-full" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-slate-700 mb-0.5">Country</label>
                    <input type="text" value={draft.country} onChange={(e) => setDraft({ ...draft, country: e.target.value })} className="ess-input w-full" />
                  </div>
                </div>
              </div>

              {/* Road & Highway + Dates */}
              <div className="space-y-3">
                <div className="ess-panel overflow-hidden bg-white">
                  <div className="ess-panel-header px-4 py-2 font-bold">2. Road &amp; Highway Engineering Info</div>
                  <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Road Name</label>
                      <input type="text" value={draft.roadName} onChange={(e) => setDraft({ ...draft, roadName: e.target.value })} className="ess-input w-full" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Highway Number</label>
                      <input type="text" value={draft.highwayNumber} onChange={(e) => setDraft({ ...draft, highwayNumber: e.target.value })} className="ess-input w-full font-mono" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Project Type</label>
                      <select value={draft.projectType} onChange={(e) => setDraft({ ...draft, projectType: e.target.value })} className="ess-input w-full">
                        <option>Highway 6-Laning &amp; Flyover</option>
                        <option>Highway Survey</option>
                        <option>Expressway</option>
                        <option>Grade-Separated Interchange</option>
                        <option>Urban Arterial Road</option>
                        <option>Topographic Survey</option>
                        <option>Embankment &amp; Service Road</option>
                        <option>Bridge &amp; Culvert Survey</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Package Number</label>
                      <input type="text" value={draft.packageNumber} onChange={(e) => setDraft({ ...draft, packageNumber: e.target.value })} className="ess-input w-full font-mono" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Starting Chainage</label>
                      <input type="text" value={draft.startingChainage} onChange={(e) => setDraft({ ...draft, startingChainage: e.target.value })} className="ess-input w-full font-mono" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Ending Chainage</label>
                      <input type="text" value={draft.endingChainage} onChange={(e) => setDraft({ ...draft, endingChainage: e.target.value })} className="ess-input w-full font-mono" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Project Length (km)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={draft.projectLengthKm}
                        onChange={(e) => setDraft({ ...draft, projectLengthKm: parseFloat(e.target.value) || 0 })}
                        className="ess-input w-full font-mono"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-slate-700 mb-0.5">Project Description</label>
                      <textarea rows={2} value={draft.projectDescription} onChange={(e) => setDraft({ ...draft, projectDescription: e.target.value })} className="ess-input w-full" />
                    </div>
                  </div>
                </div>

                {/* Survey CRS & Dates */}
                <div className="ess-panel overflow-hidden bg-white">
                  <div className="ess-panel-header px-4 py-2 font-bold">3. Survey CRS, Units &amp; Project Schedule</div>
                  <div className="p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">UTM Zone (1–60)</label>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={draft.utmZone}
                        onChange={(e) => {
                          const z = Math.min(60, Math.max(1, parseInt(e.target.value, 10) || 45));
                          const sync = buildCrsFromUtm(z, draft.hemisphere);
                          setDraft({ ...draft, utmZone: z, crs: sync.crs, epsgCode: sync.epsgCode });
                        }}
                        className="ess-input w-full font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Hemisphere</label>
                      <select
                        value={draft.hemisphere}
                        onChange={(e) => {
                          const h = e.target.value as 'N' | 'S';
                          const sync = buildCrsFromUtm(draft.utmZone, h);
                          setDraft({ ...draft, hemisphere: h, crs: sync.crs, epsgCode: sync.epsgCode });
                        }}
                        className="ess-input w-full"
                      >
                        <option value="N">Northern (N)</option>
                        <option value="S">Southern (S)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">EPSG Code</label>
                      <input type="text" value={draft.epsgCode} onChange={(e) => setDraft({ ...draft, epsgCode: e.target.value })} className="ess-input w-full font-mono" />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-slate-700 mb-0.5">Coordinate Reference System</label>
                      <input type="text" value={draft.crs} onChange={(e) => setDraft({ ...draft, crs: e.target.value })} className="ess-input w-full font-mono" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Datum</label>
                      <input type="text" value={draft.datum} onChange={(e) => setDraft({ ...draft, datum: e.target.value })} className="ess-input w-full" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Projection</label>
                      <input type="text" value={draft.projection} onChange={(e) => setDraft({ ...draft, projection: e.target.value })} className="ess-input w-full" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Linear Units</label>
                      <select value={draft.linearUnits} onChange={(e) => setDraft({ ...draft, linearUnits: e.target.value as EngineeringProject['linearUnits'] })} className="ess-input w-full">
                        <option value="Meters (m)">Meters (m)</option>
                        <option value="Millimeters (mm)">Millimeters (mm)</option>
                        <option value="Feet (ft)">Feet (ft)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Elevation Units</label>
                      <select value={draft.elevationUnits} onChange={(e) => setDraft({ ...draft, elevationUnits: e.target.value as EngineeringProject['elevationUnits'] })} className="ess-input w-full">
                        <option value="Meters (m)">Meters (m)</option>
                        <option value="Feet (ft)">Feet (ft)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Coord Precision</label>
                      <select
                        value={draft.coordinatePrecision}
                        onChange={(e) => setDraft({ ...draft, coordinatePrecision: parseInt(e.target.value, 10) })}
                        className="ess-input w-full font-mono"
                      >
                        {[1, 2, 3, 4, 5, 6].map((d) => (
                          <option key={d} value={d}>{d} decimals</option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-slate-700 mb-0.5">Vertical Datum</label>
                      <input type="text" value={draft.verticalDatum} onChange={(e) => setDraft({ ...draft, verticalDatum: e.target.value })} className="ess-input w-full" />
                    </div>

                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Start Date</label>
                      <input type="date" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} className="ess-input w-full font-mono" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Expected Completion</label>
                      <input type="date" value={draft.expectedCompletionDate} onChange={(e) => setDraft({ ...draft, expectedCompletionDate: e.target.value })} className="ess-input w-full font-mono" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Actual Completion</label>
                      <input type="date" value={draft.actualCompletionDate} onChange={(e) => setDraft({ ...draft, actualCompletionDate: e.target.value })} className="ess-input w-full font-mono" />
                    </div>
                    <div>
                      <label className="block font-bold text-slate-700 mb-0.5">Project Status</label>
                      <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as ProjectStatus })} className="ess-input w-full font-bold">
                        <option value="Active">Active</option>
                        <option value="Completed">Completed</option>
                        <option value="Archived">Archived</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setActiveTab('dashboard')} className="ess-btn-white px-4 py-2 rounded font-bold">
                Cancel
              </button>
              <button type="submit" className="ess-btn-green px-5 py-2 rounded font-bold flex items-center gap-1.5">
                <Save className="w-4 h-4" /> {editorMode === 'create' ? 'Create Project & Folders' : 'Save Project Updates'}
              </button>
            </div>
          </form>
        )}

        {activeTab === 'folders' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-7 ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-4 py-2 font-bold flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <FolderTree className="w-4 h-4" /> Standardized Project Folder Hierarchy
                </span>
                <span className="font-mono text-[11px]">{activeProject.folders.length} folders</span>
              </div>
              <div className="p-3 space-y-2">
                <div className="p-2 rounded bg-[#091526] text-sky-200 font-mono text-[11px]">
                  Root: {activeProject.rootFolderPath}/
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-[380px] overflow-y-auto pr-1">
                  {activeProject.folders.map((folder) => {
                    const fileCount = activeProject.files.filter((f) => f.folderPath === folder).length;
                    const isDefault = DEFAULT_PROJECT_FOLDERS.includes(folder);
                    return (
                      <div
                        key={folder}
                        className={`px-2.5 py-1.5 rounded border flex items-center justify-between gap-2 ${
                          selectedFolder === folder ? 'bg-blue-50 border-blue-500' : 'bg-slate-50 border-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFolder(folder);
                            setFileFolderFilter(folder);
                          }}
                          className="flex items-center gap-1.5 text-left min-w-0 flex-1"
                        >
                          <FolderOpen className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span className="font-mono font-semibold text-blue-950 truncate">{folder}/</span>
                        </button>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-mono text-slate-500">{fileCount} file(s)</span>
                          {!isDefault && (
                            <button
                              type="button"
                              onClick={() => handleRemoveCustomFolder(folder)}
                              className="text-red-600 hover:text-red-800"
                              title="Remove custom folder"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <div className="ess-panel overflow-hidden bg-white">
                <div className="ess-panel-header px-4 py-2 font-bold">Customize Project Folders</div>
                <div className="p-3.5 space-y-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">Add Custom Subfolder Path</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newFolderInput}
                        onChange={(e) => setNewFolderInput(e.target.value)}
                        placeholder="e.g. 02_Working/CrossSections"
                        className="ess-input flex-1 font-mono"
                      />
                      <button type="button" onClick={handleAddCustomFolder} className="ess-btn-green px-3 py-1.5 rounded font-bold flex items-center gap-1">
                        <FolderPlus className="w-3.5 h-3.5" /> Add
                      </button>
                    </div>
                  </div>
                  <div className="p-2.5 rounded bg-[#edf4fc] border border-blue-200 text-[11px] text-blue-950 space-y-1">
                    <div className="font-bold">Download Real Folder Tree to Local Disk (.ZIP)</div>
                    <p className="text-slate-600">
                      Generates the complete <span className="font-mono">01_Input … 05_Backup</span> folder tree plus{' '}
                      <span className="font-mono">Project.json</span> ready to extract on Windows.
                    </p>
                    <button
                      type="button"
                      onClick={async () => {
                        const fn = await exportProjectStructureZip(activeProject);
                        notify('success', 'Downloaded Folder ZIP', `Saved "${fn}".`);
                      }}
                      className="ess-btn-blue px-3 py-1.5 rounded font-bold mt-1 inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" /> Export Folder Hierarchy (.ZIP)
                    </button>
                  </div>
                </div>
              </div>

              <div className="ess-panel overflow-hidden bg-white">
                <div className="ess-panel-header px-4 py-2 font-bold">Project Output Routing (Tools 01–13)</div>
                <div className="p-3 text-[11px] text-slate-700 space-y-1 font-mono">
                  <div>Input Surveys &amp; CAD → 01_Input/</div>
                  <div>Active Editing Work  → 02_Working/</div>
                  <div>Clean &amp; Final Files  → 03_Output/</div>
                  <div>QC &amp; Level Reports   → 04_Reports/</div>
                  <div>Metadata Snapshots   → 05_Backup/</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'files' && (
          <div className="space-y-2.5">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".dwg,.dxf,.xlsx,.xls,.csv,.txt,.pdf,.kml,.kmz,.xml,.landxml,.shp,.geojson,.gpkg,.json"
              onChange={handleAddFilesFromDisk}
              className="hidden"
            />

            <div className="ess-panel p-3 bg-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select value={selectedFolder} onChange={(e) => setSelectedFolder(e.target.value)} className="ess-input font-mono">
                  {activeProject.folders.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
                <button type="button" onClick={() => fileInputRef.current?.click()} className="ess-btn-green px-3 py-1.5 rounded font-bold flex items-center gap-1.5">
                  <FilePlus2 className="w-3.5 h-3.5" /> Add / Import Files
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fileSearch}
                    onChange={(e) => setFileSearch(e.target.value)}
                    placeholder="Search filename or folder..."
                    className="ess-input pl-8 pr-2.5 py-1 w-48"
                  />
                </div>
                <select value={fileExtFilter} onChange={(e) => setFileExtFilter(e.target.value)} className="ess-input py-1">
                  <option value="All">All File Types</option>
                  {SUPPORTED_PROJECT_EXTENSIONS.map((ext) => (
                    <option key={ext} value={ext}>{ext}</option>
                  ))}
                </select>
                <select value={fileFolderFilter} onChange={(e) => setFileFolderFilter(e.target.value)} className="ess-input py-1 font-mono">
                  <option value="All">All Folders</option>
                  {activeProject.folders.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>
            </div>

            {(fileDiagnostics.missingCount > 0 || fileDiagnostics.duplicateNames.length > 0) && (
              <div className="p-2.5 rounded bg-amber-50 border border-amber-400 text-amber-950 flex flex-wrap items-center gap-3">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                {fileDiagnostics.missingCount > 0 && (
                  <span className="font-bold">{fileDiagnostics.missingCount} file reference(s) flagged Missing.</span>
                )}
                {fileDiagnostics.duplicateNames.length > 0 && (
                  <span>Duplicate filename(s): {fileDiagnostics.duplicateNames.join(', ')}</span>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className={`${selectedFileForHistory ? 'lg:col-span-8' : 'lg:col-span-12'} ess-panel overflow-hidden bg-white`}>
                <div className="ess-panel-header px-4 py-2 font-bold">Tracked Project Files ({filteredFiles.length})</div>
                <div className="overflow-x-auto max-h-[380px]">
                  <table className="ess-table w-full text-left">
                    <thead>
                      <tr>
                        <th>File Name</th>
                        <th>Type</th>
                        <th>Folder</th>
                        <th>Ver</th>
                        <th>Size</th>
                        <th>Modified</th>
                        <th>State</th>
                        <th className="text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredFiles.map((f) => (
                        <tr key={f.id} className={f.isMissing ? 'bg-red-50/70' : ''}>
                          <td className="font-bold text-blue-950">{f.fileName}</td>
                          <td className="font-mono text-[10px]">{f.extension}</td>
                          <td className="font-mono text-[10px] text-slate-600">{f.folderPath}</td>
                          <td className="font-mono font-bold">v{f.version}</td>
                          <td className="font-mono text-[10px]">{formatBytes(f.sizeBytes)}</td>
                          <td className="font-mono text-[10px] text-slate-500">{f.modifiedAt}</td>
                          <td>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${f.isMissing ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}>
                              {f.isMissing ? 'Missing' : 'Verified'}
                            </span>
                          </td>
                          <td className="text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {f.textContent && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCodeModal({
                                      title: `Project File — ${f.fileName}`,
                                      subtitle: `${f.folderPath} · Version v${f.version}`,
                                      content: f.textContent!,
                                      fileName: f.fileName,
                                      language: f.extension === 'DXF' ? 'DXF' : f.extension === 'KML' ? 'KML' : 'JSON',
                                    })
                                  }
                                  className="ess-btn-blue px-2 py-0.5 rounded text-[10px] font-bold"
                                >
                                  Open
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setSelectedFileForHistory(f)}
                                className="ess-btn-white px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-0.5"
                              >
                                <History className="w-3 h-3" /> History
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleMissingFlag(f.id)}
                                className="ess-btn-white px-2 py-0.5 rounded text-[10px] font-bold"
                                title="Toggle missing reference status check"
                              >
                                {f.isMissing ? 'Restore Ref' : 'Flag Missing'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  requestConfirm({
                                    title: `Remove File Reference "${f.fileName}"?`,
                                    message: 'This removes the file reference from the project index without deleting files on disk.',
                                    confirmLabel: 'Remove Reference',
                                    variant: 'danger',
                                    onConfirm: () => {
                                      updateEngineeringProject({
                                        ...activeProject,
                                        files: activeProject.files.filter((x) => x.id !== f.id),
                                      });
                                      if (selectedFileForHistory?.id === f.id) setSelectedFileForHistory(null);
                                    },
                                  })
                                }
                                className="ess-btn-red px-1.5 py-0.5 rounded text-[10px] font-bold"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {selectedFileForHistory && (
                <div className="lg:col-span-4 ess-panel overflow-hidden bg-white">
                  <div className="ess-panel-header px-3 py-2 font-bold flex items-center justify-between">
                    <span className="truncate">History: {selectedFileForHistory.fileName}</span>
                    <button type="button" onClick={() => setSelectedFileForHistory(null)} className="text-sky-200 hover:text-white text-[10px]">
                      Close
                    </button>
                  </div>
                  <div className="p-3 space-y-2 max-h-[340px] overflow-y-auto">
                    {selectedFileForHistory.history.map((h, i) => (
                      <div key={i} className="p-2 rounded bg-slate-50 border border-slate-200 text-[11px]">
                        <div className="flex justify-between font-bold text-blue-950">
                          <span>{h.action} (v{h.version})</span>
                          <span className="font-mono text-[10px] text-slate-500">{h.timestamp}</span>
                        </div>
                        <div className="text-slate-600 mt-0.5">{h.note}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'cad' && (
          <div className="space-y-3">
            <input ref={cadAttachRef} type="file" accept=".dwg,.dxf" onChange={handleAttachCadFromDisk} className="hidden" />

            <div className="ess-panel p-3.5 bg-white space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-extrabold text-blue-950 text-sm flex items-center gap-1.5">
                    <Plug className="w-4 h-4 text-blue-700" /> Central Autodesk Integration Status
                  </div>
                  <div className="text-[11px] text-slate-600 font-mono mt-0.5">
                    AutoCAD: {autodeskStatus.autocadConnected ? 'Connected' : 'Disconnected'} · Civil 3D:{' '}
                    {autodeskStatus.civil3dConnected ? 'Connected' : 'Disconnected'} · Drawing: {drawing.fileName} ({autodeskStatus.drawingUnits},{' '}
                    {autodeskStatus.coordinateSystem.code})
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => navigate('autodesk-status')} className="ess-btn-blue px-3 py-1.5 rounded font-bold">
                    Open Central Autodesk Console
                  </button>
                  <button type="button" onClick={() => handleSaveCadOutputToProject('DXF')} className="ess-btn-green px-3 py-1.5 rounded font-bold">
                    Save Active DXF → 03_Output
                  </button>
                  <button type="button" onClick={() => handleSaveCadOutputToProject('LandXML')} className="ess-btn-green px-3 py-1.5 rounded font-bold">
                    Save Civil 3D XML → 03_Output
                  </button>
                </div>
              </div>

              <div className="p-2.5 rounded bg-[#edf4fc] border border-blue-200 flex flex-wrap items-center gap-2">
                <select value={cadAppType} onChange={(e) => setCadAppType(e.target.value as 'AutoCAD' | 'Civil 3D')} className="ess-input font-bold">
                  <option value="AutoCAD">AutoCAD Drawing (.DWG / .DXF)</option>
                  <option value="Civil 3D">Civil 3D Drawing (.DWG)</option>
                </select>
                <input
                  type="text"
                  value={cadAttachPath}
                  onChange={(e) => setCadAttachPath(e.target.value)}
                  className="ess-input flex-1 min-w-[220px] font-mono"
                  placeholder="Drawing path..."
                />
                <button type="button" onClick={handleAttachCustomPath} className="ess-btn-blue px-3 py-1.5 rounded font-bold">
                  Attach Path
                </button>
                <button type="button" onClick={() => cadAttachRef.current?.click()} className="ess-btn-white px-3 py-1.5 rounded font-bold flex items-center gap-1">
                  <Upload className="w-3.5 h-3.5" /> Browse DWG/DXF
                </button>
              </div>
            </div>

            <div className="ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-4 py-2 font-bold">Project AutoCAD &amp; Civil 3D Drawing References ({activeProject.cadAttachments.length})</div>
              <div className="overflow-x-auto">
                <table className="ess-table w-full text-left">
                  <thead>
                    <tr>
                      <th>Drawing Name</th>
                      <th>App</th>
                      <th>Path</th>
                      <th>Detected Version</th>
                      <th>Units &amp; CRS</th>
                      <th>Status</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeProject.cadAttachments.map((att) => (
                      <tr key={att.id} className={att.isMissingReference ? 'bg-red-50' : ''}>
                        <td className="font-bold text-blue-950">{att.drawingName}</td>
                        <td className="font-bold text-teal-800">{att.application}</td>
                        <td className="font-mono text-[10px] text-slate-600">{att.filePath}</td>
                        <td className="text-[11px]">{att.detectedVersion}</td>
                        <td className="font-mono text-[10px]">
                          {att.drawingUnits} · {att.coordinateSystem} ({att.epsgCode})
                        </td>
                        <td>
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${att.isMissingReference ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'}`}>
                            {att.isMissingReference ? 'Missing Ref' : 'Linked'}
                          </span>
                        </td>
                        <td className="text-right whitespace-nowrap space-x-1">
                          <button
                            type="button"
                            onClick={() => {
                              const ok = att.application === 'AutoCAD'
                                ? AutodeskIntegrationManager.connectAutoCAD()
                                : AutodeskIntegrationManager.connectCivil3D();
                              if (ok) {
                                notify(
                                  'success',
                                  `Opened in ${att.application} Workspace`,
                                  `Prepared "${att.drawingName}" (${att.coordinateSystem}) without modifying CRS.`
                                );
                              }
                            }}
                            className="ess-btn-blue px-2 py-0.5 rounded text-[10px] font-bold"
                          >
                            Open in {att.application}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateEngineeringProject({
                                ...activeProject,
                                cadAttachments: activeProject.cadAttachments.map((c) =>
                                  c.id === att.id ? { ...c, isMissingReference: !c.isMissingReference } : c
                                ),
                              })
                            }
                            className="ess-btn-white px-2 py-0.5 rounded text-[10px] font-bold"
                          >
                            {att.isMissingReference ? 'Resolve Ref' : 'Flag Missing'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'json' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <input ref={jsonImportRef} type="file" accept=".json" onChange={handleImportProjectJson} className="hidden" />

            <div className="lg:col-span-6 ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-4 py-2 font-bold flex items-center justify-between">
                <span>Project.json Storage, Backup &amp; Validation</span>
                <div className="flex gap-1.5">
                  <button type="button" onClick={createProjectsBackupNow} className="ess-btn-blue px-2.5 py-1 rounded text-[10px] font-bold">
                    Backup Snapshot
                  </button>
                  <button type="button" onClick={restoreProjectsFromBackup} className="ess-btn-white px-2.5 py-1 rounded text-[10px] font-bold text-blue-900">
                    Recover Backup
                  </button>
                </div>
              </div>
              <div className="p-3.5 space-y-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const fn = exportProjectJsonFile(activeProject);
                      notify('success', 'Exported Project.json', `Downloaded "${fn}".`);
                    }}
                    className="ess-btn-green px-3 py-1.5 rounded font-bold flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Export Project.json
                  </button>
                  <button type="button" onClick={() => jsonImportRef.current?.click()} className="ess-btn-blue px-3 py-1.5 rounded font-bold flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" /> Import &amp; Validate Project.json
                  </button>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">JSON Schema Validation &amp; Corrupt Metadata Safe Handler</label>
                  <textarea
                    rows={4}
                    value={corruptTestJson}
                    onChange={(e) => setCorruptTestJson(e.target.value)}
                    placeholder='Paste JSON here to test schema validation (or click "Validate Active Project.json")...'
                    className="ess-input w-full font-mono text-[11px]"
                  />
                  <div className="flex flex-wrap gap-2 mt-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const res = validateProjectJsonPayload(corruptTestJson || JSON.stringify(activeProject, null, 2));
                        setJsonTestResult(res.ok ? `VALID Project.json: "${res.project?.projectName}" (${res.project?.projectId})` : `SAFE ERROR CAUGHT: ${res.error}`);
                      }}
                      className="ess-btn-blue px-3 py-1 rounded font-bold flex items-center gap-1"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" /> Validate JSON
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const broken = '{"projectName": "CorruptTest", "broken": ';
                        setCorruptTestJson(broken);
                        const res = validateProjectJsonPayload(broken);
                        setJsonTestResult(`SAFE CORRUPT TEST: ${res.error}`);
                      }}
                      className="ess-btn-white px-3 py-1 rounded font-bold"
                    >
                      Test Corrupt JSON Safety
                    </button>
                  </div>
                  {jsonTestResult && (
                    <div className="mt-2 p-2 rounded bg-slate-900 text-emerald-300 font-mono text-[11px]">
                      {jsonTestResult}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 ess-panel overflow-hidden bg-white">
              <div className="ess-panel-header px-4 py-2 font-bold flex items-center gap-1.5">
                <Layers className="w-4 h-4" /> Launch Tools (01–13) in Active Project Context
              </div>
              <div className="p-3 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {TOOLS_CATALOG.filter((t) => t.id !== 'tool-12').map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => navigate(t.id)}
                    className="px-2 py-2 rounded border border-blue-200 hover:border-blue-600 hover:bg-blue-50 text-left flex items-center gap-1.5"
                  >
                    <span className={`w-5 h-5 rounded ${t.badgeBg} text-white font-mono text-[10px] font-bold flex items-center justify-center shrink-0`}>
                      {t.number}
                    </span>
                    <span className="truncate font-semibold text-blue-950 text-[11px]">{t.shortName}</span>
                  </button>
                ))}
              </div>
              <div className="px-3 pb-3 text-[11px] text-slate-600 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>
                  Tools read <span className="font-mono font-bold">{activeProject.projectId}</span> CRS/Units and register saved outputs without overriding explicit tool inputs.
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
