import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  computeOperationTelemetry,
  OperationProgressPatch,
  OperationProgressSnapshot,
} from '../services/progressUtils';
import { createSampleCadDrawing, DEFAULT_SETTINGS, TOOLS_CATALOG } from '../data/toolsCatalog';
import { AutodeskIntegrationManager, AutodeskManagerStatus } from '../services/autodesk/AutodeskIntegrationManager';
import { AutodeskTransactionService, PendingDrawingModification, TransactionRecord } from '../services/autodesk/AutodeskTransactionService';
import {
  Civil3DCogoPoint,
  Civil3DDocumentModel,
  Civil3DPointService,
  createInitialCivil3DDocument,
} from '../services/autodesk/Civil3DServices';
import {
  createInitialProjectsRepository,
  detectExtensionFromFilename,
  EngineeringProject,
  ProjectFileEntry,
  sanitizeFolderName,
} from '../services/projectManagerService';
import {
  AppRoute,
  CadDrawing,
  CadEntity,
  ConfirmDialogState,
  GeneratedReport,
  SuiteSettings,
  ToastMessage,
  ToolId,
} from '../types/survey';

const STORAGE_KEYS = {
  SETTINGS: 'ess_v1_settings',
  REPORTS: 'ess_v1_reports',
  PROJECT: 'ess_v1_project',
  PROJECTS_REPO: 'ess_v1_projects_repo',
  PROJECTS_BACKUP: 'ess_v1_projects_backup',
  ACTIVE_PROJECT_ID: 'ess_v1_active_project_id',
  RECENT_PROJECTS: 'ess_v1_recent_projects',
};

export interface ProjectMetadata {
  projectName: string;
  projectCode: string;
  client: string;
  surveyor: string;
  location: string;
  notes: string;
}

export interface CodeModalState {
  title: string;
  subtitle: string;
  content: string;
  fileName: string;
  language: 'SCR' | 'DXF' | 'KML' | 'JSON';
}

interface SuiteContextValue {
  route: AppRoute;
  previousRoute: AppRoute;
  navigate: (next: AppRoute) => void;
  goBack: () => void;
  settings: SuiteSettings;
  updateSettings: (next: SuiteSettings) => void;
  resetSettings: () => void;
  // Active project workspace state & actions
  projects: EngineeringProject[];
  activeProject: EngineeringProject;
  recentProjectIds: string[];
  projectStorageRecovered: boolean;
  setProjects: React.Dispatch<React.SetStateAction<EngineeringProject[]>>;
  openProjectById: (id: string) => void;
  createAndActivateProject: (proj: EngineeringProject) => void;
  updateEngineeringProject: (proj: EngineeringProject) => void;
  renameEngineeringProject: (id: string, nextName: string) => void;
  archiveEngineeringProject: (id: string) => void;
  restoreEngineeringProject: (id: string) => void;
  deleteEngineeringProject: (id: string) => void;
  restoreProjectsFromBackup: () => boolean;
  createProjectsBackupNow: () => void;
  registerProjectFile: (params: {
    fileName: string;
    folderPath: string;
    sizeBytes?: number;
    sourceTool?: string;
    note?: string;
    textContent?: string;
  }) => void;
  projectManagerIntent: 'dashboard' | 'create' | null;
  clearProjectManagerIntent: () => void;
  openProjectManager: (intent?: 'dashboard' | 'create') => void;
  // Legacy shim synced with activeProject
  project: ProjectMetadata;
  updateProject: (next: ProjectMetadata) => void;
  drawing: CadDrawing;
  loadDrawing: (drawing: CadDrawing) => void;
  resetSampleDrawing: () => void;
  addCadEntities: (entities: CadEntity[], batchLabel?: string) => string;
  executeSafeDrawingModification: (
    plan: Omit<PendingDrawingModification, 'apiAdapter'>,
    newEntities: CadEntity[],
    batchLabel: string,
    onCommitted?: (tx: TransactionRecord) => void
  ) => void;
  undoLastCadBatch: () => { undoneCount: number; batchId: string | null };
  canUndoCadBatch: boolean;
  civil3dDoc: Civil3DDocumentModel;
  upsertCivil3dCogoPoints: (pts: Array<Omit<Civil3DCogoPoint, 'id'>>) => { added: number; updated: number };
  setCivil3dDoc: React.Dispatch<React.SetStateAction<Civil3DDocumentModel>>;
  autodeskStatus: AutodeskManagerStatus;
  reports: GeneratedReport[];
  addReport: (report: Omit<GeneratedReport, 'id' | 'timestamp'>) => void;
  clearReports: () => void;
  toasts: ToastMessage[];
  notify: (type: ToastMessage['type'], title: string, message: string) => void;
  dismissToast: (id: string) => void;
  confirmDialog: ConfirmDialogState | null;
  requestConfirm: (dialog: ConfirmDialogState) => void;
  closeConfirm: () => void;
  activeModal: 'help' | 'open-dxf' | 'shortcuts' | 'projects' | null;
  setActiveModal: (modal: 'help' | 'open-dxf' | 'shortcuts' | 'projects' | null) => void;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  setTheme: (theme: 'dark' | 'light') => void;
  cadGridEnabled: boolean;
  setCadGridEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  cadSnapEnabled: boolean;
  setCadSnapEnabled: React.Dispatch<React.SetStateAction<boolean>>;
  codeModal: CodeModalState | null;
  setCodeModal: (modal: CodeModalState | null) => void;
  statusMessage: string;
  setStatusMessage: (msg: string) => void;
  operationProgress: OperationProgressSnapshot | null;
  startOperation: (opts: {
    title: string;
    stage: string;
    phaseLabel?: string;
    stages?: Array<{ id: string; label: string }>;
    totalRecords?: number;
    cancellable?: boolean;
    sublabel?: string;
    statusDetail?: string;
  }) => AbortSignal;
  updateOperation: (patch: OperationProgressPatch) => void;
  finishOperation: (finalDetail?: string) => void;
  cancelOperation: () => void;
}

const SuiteContext = createContext<SuiteContextValue | null>(null);

function safeLoadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const SuiteProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [route, setRoute] = useState<AppRoute>('dashboard');
  const [previousRoute, setPreviousRoute] = useState<AppRoute>('dashboard');

  const [operationProgress, setOperationProgress] = useState<OperationProgressSnapshot | null>(null);
  const opAbortRef = useRef<AbortController | null>(null);
  const opClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeOpIdRef = useRef<string | null>(null);

  const hasActiveOperation = Boolean(operationProgress);
  useEffect(() => {
    if (!hasActiveOperation) return;
    const ticker = setInterval(() => {
      setOperationProgress((prev) => {
        if (!prev || prev.phaseState !== 'running') return prev;
        return computeOperationTelemetry(prev, {}, Date.now());
      });
    }, 100);
    return () => clearInterval(ticker);
  }, [hasActiveOperation]);

  useEffect(() => {
    return () => {
      if (opClearTimerRef.current) clearTimeout(opClearTimerRef.current);
    };
  }, []);

  const startOperation = useCallback(
    (opts: {
      title: string;
      stage: string;
      phaseLabel?: string;
      stages?: Array<{ id: string; label: string }>;
      totalRecords?: number;
      cancellable?: boolean;
      sublabel?: string;
      statusDetail?: string;
    }): AbortSignal => {
      if (opClearTimerRef.current) {
        clearTimeout(opClearTimerRef.current);
        opClearTimerRef.current = null;
      }
      opAbortRef.current?.abort();
      const ctrl = new AbortController();
      opAbortRef.current = ctrl;
      const now = Date.now();
      const opId = `op-${now}-${Math.random().toString(36).slice(2, 6)}`;
      activeOpIdRef.current = opId;

      const stageDefs =
        opts.stages && opts.stages.length > 0
          ? opts.stages
          : [{ id: 'stage-1', label: opts.stage }];

      setOperationProgress({
        id: opId,
        title: opts.title,
        stage: opts.stage,
        phaseLabel: opts.phaseLabel,
        pct: 4,
        stagePct: 4,
        stageIndex: 1,
        stageCount: stageDefs.length,
        stages: stageDefs.map((s, idx) => ({
          id: s.id,
          label: s.label,
          status: idx === 0 ? 'active' : 'pending',
          pct: idx === 0 ? 4 : 0,
          detail: idx === 0 ? opts.statusDetail : undefined,
        })),
        processedRecords: 0,
        totalRecords: opts.totalRecords ?? 0,
        startedAtMs: now,
        elapsedMs: 0,
        etaMs: null,
        ratePerSec: 0,
        instantRatePerSec: 0,
        peakRatePerSec: 0,
        lastSampleAtMs: now,
        lastSampleProcessed: 0,
        cancellable: opts.cancellable ?? true,
        sublabel: opts.sublabel,
        statusDetail: opts.statusDetail,
        phaseState: 'running',
      });
      return ctrl.signal;
    },
    []
  );

  const updateOperation = useCallback((patch: OperationProgressPatch) => {
    setOperationProgress((prev) => {
      if (!prev) return null;
      return computeOperationTelemetry(prev, patch, Date.now());
    });
  }, []);

  const finishOperation = useCallback((finalDetail?: string) => {
    const finishedOpId = activeOpIdRef.current;
    opAbortRef.current = null;
    if (opClearTimerRef.current) {
      clearTimeout(opClearTimerRef.current);
      opClearTimerRef.current = null;
    }

    setOperationProgress((prev) => {
      if (!prev) return null;
      return computeOperationTelemetry(
        prev,
        {
          pct: 100,
          stagePct: 100,
          stageIndex: prev.stageCount,
          processedRecords: prev.totalRecords > 0 ? prev.totalRecords : prev.processedRecords,
          statusDetail: finalDetail || 'Computation complete — committing results',
          phaseState: 'completing',
        },
        Date.now()
      );
    });

    opClearTimerRef.current = setTimeout(() => {
      setOperationProgress((prev) => (prev && prev.id === finishedOpId ? null : prev));
      opClearTimerRef.current = null;
    }, 280);
  }, []);

  const cancelOperation = useCallback(() => {
    if (opClearTimerRef.current) {
      clearTimeout(opClearTimerRef.current);
      opClearTimerRef.current = null;
    }
    activeOpIdRef.current = null;
    opAbortRef.current?.abort();
    opAbortRef.current = null;
    setOperationProgress(null);
  }, []);

  const [settings, setSettings] = useState<SuiteSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...safeLoadJson<Partial<SuiteSettings>>(STORAGE_KEYS.SETTINGS, {}),
  }));

  const [initialRepoState] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PROJECTS_REPO);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0 && parsed[0]?.projectName && parsed[0]?.projectId) {
          return { list: parsed as EngineeringProject[], recovered: false };
        }
      }
    } catch {
      // Corrupted primary JSON -> try backup
      try {
        const backupRaw = localStorage.getItem(STORAGE_KEYS.PROJECTS_BACKUP);
        if (backupRaw) {
          const parsedBackup = JSON.parse(backupRaw);
          if (Array.isArray(parsedBackup) && parsedBackup.length > 0) {
            return { list: parsedBackup as EngineeringProject[], recovered: true };
          }
        }
      } catch {
        // ignore backup failure
      }
      return { list: createInitialProjectsRepository(), recovered: true };
    }
    return { list: createInitialProjectsRepository(), recovered: false };
  });

  const [projects, setProjects] = useState<EngineeringProject[]>(initialRepoState.list);
  const [projectStorageRecovered] = useState<boolean>(initialRepoState.recovered);
  const [activeProjectId, setActiveProjectId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.ACTIVE_PROJECT_ID);
      if (saved && initialRepoState.list.some((p) => p.id === saved)) return saved;
    } catch {
      // ignore
    }
    return initialRepoState.list[0].id;
  });
  const [recentProjectIds, setRecentProjectIds] = useState<string[]>(() =>
    safeLoadJson<string[]>(STORAGE_KEYS.RECENT_PROJECTS, [initialRepoState.list[0].id])
  );

  const activeProject =
    projects.find((p) => p.id === activeProjectId) || projects[0] || createInitialProjectsRepository()[0];

  const project: ProjectMetadata = {
    projectName: activeProject.projectName,
    projectCode: activeProject.projectId,
    client: activeProject.client,
    surveyor: activeProject.surveyEngineer || activeProject.projectManager,
    location: activeProject.location,
    notes: activeProject.projectDescription,
  };

  const [drawing, setDrawing] = useState<CadDrawing>(() => createSampleCadDrawing());
  const [civil3dDoc, setCivil3dDoc] = useState<Civil3DDocumentModel>(() => createInitialCivil3DDocument());
  const [batchUndoStack, setBatchUndoStack] = useState<string[]>([]);
  const [autodeskStatus, setAutodeskStatus] = useState<AutodeskManagerStatus>(() => AutodeskIntegrationManager.getStatus());

  useEffect(() => {
    return AutodeskIntegrationManager.subscribe(() => {
      setAutodeskStatus(AutodeskIntegrationManager.getStatus());
    });
  }, []);

  const [reports, setReports] = useState<GeneratedReport[]>(() =>
    safeLoadJson<GeneratedReport[]>(STORAGE_KEYS.REPORTS, [
      {
        id: 'rep-init-1',
        timestamp: new Date().toLocaleString(),
        toolId: 'suite',
        toolName: 'Workspace Initialized',
        title: 'Sample Corridor DXF Loaded (NH-16_Survey_Corridor.dxf)',
        summary: '17 CAD entities across 7 layers + Civil 3D Corridor/TIN/COGO objects ready for CAD and Civil 3D workflows.',
        recordCount: 17,
        status: 'Success',
        details: [
          'Layers loaded: ROAD_CENTER, ROAD_EDGE, DRAIN, BOUNDARY, CULVERT_STRUCT, ELECTRIC_POLE, BENCHMARK, CONTOUR_SMOOTH',
          'Civil 3D Objects: 5 COGO Points, 2 Alignments, 1 TIN Surface (36 faces), 2 Profiles, 1 Corridor',
        ],
        outputFile: 'NH-16_Survey_Corridor.dxf',
      },
    ])
  );

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [activeModal, setActiveModal] = useState<
    'help' | 'open-dxf' | 'shortcuts' | 'projects' | null
  >(null);
  const [codeModal, setCodeModal] = useState<CodeModalState | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('Ready');
  const [cadGridEnabled, setCadGridEnabled] = useState<boolean>(true);
  const [cadSnapEnabled, setCadSnapEnabled] = useState<boolean>(true);
  const [projectManagerIntent, setProjectManagerIntent] = useState<'dashboard' | 'create' | null>(null);

  const theme: 'dark' | 'light' = settings.theme === 'light' ? 'light' : 'dark';

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.PROJECTS_REPO, JSON.stringify(projects));
    } catch {
      // ignore
    }
  }, [projects]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_PROJECT_ID, activeProjectId);
    } catch {
      // ignore
    }
  }, [activeProjectId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.RECENT_PROJECTS, JSON.stringify(recentProjectIds.slice(0, 10)));
    } catch {
      // ignore
    }
  }, [recentProjectIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.REPORTS, JSON.stringify(reports.slice(0, 60)));
    } catch {
      // ignore
    }
  }, [reports]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (type: ToastMessage['type'], title: string, message: string) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
      setStatusMessage(`${title}: ${message}`);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const navigate = useCallback(
    (next: AppRoute) => {
      if (next === route) return;
      setPreviousRoute(route);
      setRoute(next);
      if (next.startsWith('tool-')) {
        const toolId = next as ToolId;
        const def = TOOLS_CATALOG.find((t) => t.id === toolId);
        if (def) setStatusMessage(`Opened Tool ${def.number} — ${def.name}`);
      } else if (next === 'bulk-processing') {
        setStatusMessage('Opened Global Bulk Processing (Tools 01–10)');
      } else if (next === 'autodesk-status') {
        setStatusMessage('Opened Central Autodesk Integration Status');
      } else if (next === 'import-export') {
        setStatusMessage('Opened Central Import / Export Engine');
      } else {
        setStatusMessage('Ready');
      }
    },
    [route]
  );

  const clearProjectManagerIntent = useCallback(() => {
    setProjectManagerIntent(null);
  }, []);

  const openProjectManager = useCallback(
    (intent: 'dashboard' | 'create' = 'dashboard') => {
      setProjectManagerIntent(intent);
      setActiveModal('projects');
    },
    []
  );

  const goBack = useCallback(() => {
    if (previousRoute && previousRoute !== route) {
      setRoute(previousRoute);
      setPreviousRoute('dashboard');
    } else {
      setRoute('dashboard');
    }
  }, [previousRoute, route]);

  const updateSettings = useCallback(
    (next: SuiteSettings) => {
      setSettings(next);
      notify('success', 'Settings Saved', 'Suite preferences have been stored persistently.');
    },
    [notify]
  );

  const setTheme = useCallback((nextTheme: 'dark' | 'light') => {
    setSettings((prev) => ({ ...prev, theme: nextTheme }));
    setStatusMessage(`Switched UI theme to ${nextTheme === 'dark' ? 'Professional Dark' : 'Professional Light'}`);
  }, []);

  const toggleTheme = useCallback(() => {
    setSettings((prev) => {
      const nextTheme = prev.theme === 'light' ? 'dark' : 'light';
      setStatusMessage(`Switched UI theme to ${nextTheme === 'dark' ? 'Professional Dark' : 'Professional Light'}`);
      return { ...prev, theme: nextTheme };
    });
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
    notify('info', 'Settings Reset', 'Restored default engineering suite preferences.');
  }, [notify]);

  const openProjectById = useCallback(
    (id: string) => {
      const target = projects.find((p) => p.id === id);
      if (!target) return;
      setActiveProjectId(id);
      setRecentProjectIds((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 10));
      AutodeskIntegrationManager.logging.record('INFO', 'SYSTEM', 'Projects', `Activated project "${target.projectName}" (${target.projectId}).`);
      notify('success', 'Project Opened', `"${target.projectName}" is now the active project.`);
    },
    [notify, projects]
  );

  const createAndActivateProject = useCallback(
    (proj: EngineeringProject) => {
      setProjects((prev) => [proj, ...prev]);
      setActiveProjectId(proj.id);
      setRecentProjectIds((prev) => [proj.id, ...prev.filter((x) => x !== proj.id)].slice(0, 10));
      AutodeskIntegrationManager.logging.record(
        'SUCCESS',
        'SYSTEM',
        'Projects',
        `Created project "${proj.projectName}" (${proj.projectId}) with ${proj.folders.length} standardized folders.`
      );
      notify('success', 'Project Created', `"${proj.projectName}" created and activated.`);
    },
    [notify]
  );

  const updateEngineeringProject = useCallback(
    (proj: EngineeringProject) => {
      const updated = { ...proj, lastModifiedAt: new Date().toLocaleString() };
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      AutodeskIntegrationManager.logging.record('INFO', 'SYSTEM', 'Projects', `Updated project "${updated.projectName}" (${updated.projectId}).`);
      notify('success', 'Project Saved', `Updated metadata for "${updated.projectName}".`);
    },
    [notify]
  );

  const renameEngineeringProject = useCallback(
    (id: string, nextName: string) => {
      const clean = nextName.trim();
      if (!clean) return;
      setProjects((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                projectName: clean,
                rootFolderPath: `C:/EngineeringSurveySuite/Projects/${sanitizeFolderName(clean)}`,
                lastModifiedAt: new Date().toLocaleString(),
              }
            : p
        )
      );
      notify('success', 'Project Renamed', `Renamed project to "${clean}".`);
    },
    [notify]
  );

  const archiveEngineeringProject = useCallback(
    (id: string) => {
      setProjects((prev) =>
        prev.map((p) => (p.id === id ? { ...p, status: 'Archived', lastModifiedAt: new Date().toLocaleString() } : p))
      );
      notify('info', 'Project Archived', 'Moved project to Archived status.');
    },
    [notify]
  );

  const restoreEngineeringProject = useCallback(
    (id: string) => {
      setProjects((prev) =>
        prev.map((p) => (p.id === id ? { ...p, status: 'Active', lastModifiedAt: new Date().toLocaleString() } : p))
      );
      notify('success', 'Project Restored', 'Restored project to Active status.');
    },
    [notify]
  );

  const deleteEngineeringProject = useCallback(
    (id: string) => {
      setProjects((prev) => {
        const remaining = prev.filter((p) => p.id !== id);
        if (remaining.length === 0) {
          const fallback = createInitialProjectsRepository().slice(0, 1);
          setActiveProjectId(fallback[0].id);
          return fallback;
        }
        if (id === activeProjectId) {
          setActiveProjectId(remaining[0].id);
        }
        return remaining;
      });
      setRecentProjectIds((prev) => prev.filter((x) => x !== id));
      notify('warning', 'Project Deleted', 'Removed project from suite repository.');
    },
    [activeProjectId, notify]
  );

  const createProjectsBackupNow = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.PROJECTS_BACKUP, JSON.stringify(projects));
      notify('success', 'Backup Created', `Saved recovery snapshot for ${projects.length} project(s) into 05_Backup.`);
    } catch {
      notify('error', 'Backup Failed', 'Could not write backup snapshot.');
    }
  }, [notify, projects]);

  const restoreProjectsFromBackup = useCallback((): boolean => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.PROJECTS_BACKUP);
      if (!raw) {
        notify('warning', 'No Backup Found', 'Create a backup first or reset to default repository.');
        return false;
      }
      const parsed = JSON.parse(raw) as EngineeringProject[];
      if (!Array.isArray(parsed) || parsed.length === 0) return false;
      setProjects(parsed);
      setActiveProjectId(parsed[0].id);
      notify('success', 'Backup Restored', `Recovered ${parsed.length} project(s) from backup snapshot.`);
      return true;
    } catch {
      notify('error', 'Recovery Failed', 'Stored backup JSON could not be parsed.');
      return false;
    }
  }, [notify]);

  const registerProjectFile = useCallback(
    (params: {
      fileName: string;
      folderPath: string;
      sizeBytes?: number;
      sourceTool?: string;
      note?: string;
      textContent?: string;
    }) => {
      const now = new Date().toLocaleString();
      setProjects((prev) =>
        prev.map((p) => {
          if (p.id !== activeProjectId) return p;
          const existingIdx = p.files.findIndex(
            (f) => f.fileName.toLowerCase() === params.fileName.toLowerCase() && f.folderPath === params.folderPath
          );
          let nextFiles: ProjectFileEntry[];
          if (existingIdx >= 0) {
            const existing = p.files[existingIdx];
            const nextVer = existing.version + 1;
            const updatedFile: ProjectFileEntry = {
              ...existing,
              sizeBytes: params.sizeBytes ?? existing.sizeBytes,
              modifiedAt: now,
              version: nextVer,
              isMissing: false,
              textContent: params.textContent ?? existing.textContent,
              history: [
                ...existing.history,
                {
                  timestamp: now,
                  action: 'Tool Output',
                  version: nextVer,
                  note: params.note || `Updated by ${params.sourceTool || 'Suite'}`,
                },
              ],
            };
            nextFiles = p.files.map((f, i) => (i === existingIdx ? updatedFile : f));
          } else {
            const newFile: ProjectFileEntry = {
              id: `pf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              fileName: params.fileName,
              extension: detectExtensionFromFilename(params.fileName),
              folderPath: params.folderPath,
              sizeBytes: params.sizeBytes ?? (params.textContent ? params.textContent.length : 4096),
              modifiedAt: now,
              version: 1,
              isMissing: false,
              sourceTool: params.sourceTool,
              textContent: params.textContent,
              history: [
                {
                  timestamp: now,
                  action: 'Tool Output',
                  version: 1,
                  note: params.note || `Created by ${params.sourceTool || 'Suite'}`,
                },
              ],
            };
            nextFiles = [newFile, ...p.files];
          }
          return { ...p, lastModifiedAt: now, files: nextFiles };
        })
      );
    },
    [activeProjectId]
  );

  const updateProject = useCallback(
    (next: ProjectMetadata) => {
      updateEngineeringProject({
        ...activeProject,
        projectName: next.projectName,
        projectId: next.projectCode,
        client: next.client,
        surveyEngineer: next.surveyor,
        location: next.location,
        projectDescription: next.notes,
      });
    },
    [activeProject, updateEngineeringProject]
  );

  const loadDrawing = useCallback(
    (nextDrawing: CadDrawing) => {
      setDrawing(nextDrawing);
      setBatchUndoStack([]);
      AutodeskIntegrationManager.logging.record(
        'SUCCESS',
        'AUTOCAD',
        'SuiteContext',
        `Loaded active drawing "${nextDrawing.fileName}" (${nextDrawing.entities.length} entities).`
      );
      notify(
        'success',
        'CAD Drawing Loaded',
        `"${nextDrawing.fileName}" loaded with ${nextDrawing.entities.length} entities.`
      );
    },
    [notify]
  );

  const resetSampleDrawing = useCallback(() => {
    const sample = createSampleCadDrawing();
    setDrawing(sample);
    setCivil3dDoc(createInitialCivil3DDocument());
    setBatchUndoStack([]);
    AutodeskIntegrationManager.logging.record('INFO', 'AUTOCAD', 'SuiteContext', 'Restored default NH-16 CAD & Civil 3D workspace.');
    notify('info', 'Sample Drawing Restored', 'Loaded default NH-16_Survey_Corridor.dxf workspace.');
  }, [notify]);

  const addCadEntities = useCallback(
    (entities: CadEntity[], batchLabel?: string): string => {
      const batchId = `${batchLabel || 'batch'}-${Date.now()}`;
      const stamped = entities.map((e) => ({ ...e, batchId }));
      const layers = Array.from(new Set(entities.map((e) => e.layer)));

      AutodeskTransactionService.beginAndCommit(
        {
          operationName: batchLabel || 'Add CAD Entities',
          toolSource: batchLabel || 'CAD Workspace',
          apiAdapter: AutodeskIntegrationManager.getAdapterLabel(autodeskStatus.selectedAdapter),
          affectedObjectCount: entities.length,
          targetLayers: layers,
          details: [`Added ${entities.length} entity(s) via central transaction service.`],
          overwriteRisk: false,
        },
        drawing.entities,
        () => {
          setDrawing((prev) => ({
            ...prev,
            lastModified: new Date().toLocaleTimeString(),
            entities: [...prev.entities, ...stamped],
          }));
          setBatchUndoStack((prev) => [...prev, batchId]);
          return {
            addedCount: stamped.length,
            message: `Committed ${stamped.length} entities to "${drawing.fileName}".`,
          };
        }
      );

      return batchId;
    },
    [autodeskStatus.selectedAdapter, drawing.entities, drawing.fileName]
  );

  /**
   * Central Safe Drawing Modification Gate (Section 9)
   * Enforces permission check -> confirmation with affected count & target layers -> transactional commit -> logging.
   */
  const executeSafeDrawingModification = useCallback(
    (
      plan: Omit<PendingDrawingModification, 'apiAdapter'>,
      newEntities: CadEntity[],
      batchLabel: string,
      onCommitted?: (tx: TransactionRecord) => void
    ) => {
      const status = AutodeskIntegrationManager.getStatus();
      const perm = AutodeskTransactionService.checkDrawingEditPermission(
        drawing,
        status.autocadConnected,
        status.isReadOnly,
        Boolean(status.activeCommand)
      );

      if (!perm.allowed) {
        AutodeskIntegrationManager.logging.record('ERROR', 'TRANSACTION', plan.toolSource, perm.reason || 'Drawing edit blocked.');
        notify('error', 'Autodesk Edit Blocked', perm.reason || 'Cannot modify drawing.');
        return;
      }

      const doCommit = () => {
        const batchId = `${batchLabel}-${Date.now()}`;
        const stamped = newEntities.map((e) => ({ ...e, batchId }));
        const tx = AutodeskTransactionService.beginAndCommit(
          {
            ...plan,
            apiAdapter: AutodeskIntegrationManager.getAdapterLabel(status.selectedAdapter),
          },
          drawing.entities,
          () => {
            setDrawing((prev) => ({
              ...prev,
              lastModified: new Date().toLocaleTimeString(),
              entities: [...prev.entities, ...stamped],
            }));
            setBatchUndoStack((prev) => [...prev, batchId]);
            return {
              addedCount: stamped.length,
              message: `Created ${stamped.length} entity(s) on layer(s): ${plan.targetLayers.join(', ')}`,
            };
          }
        );
        onCommitted?.(tx);
      };

      setConfirmDialog({
        title: `Confirm CAD Update — ${plan.operationName}`,
        message: `Drawing: "${drawing.fileName}" (${status.drawingUnits}, ${status.coordinateSystem.code}) | Objects: ${plan.affectedObjectCount} | Target Layer(s): ${plan.targetLayers.join(', ') || '0'}.`,
        confirmLabel: `Apply ${plan.affectedObjectCount} Object(s)`,
        variant: 'primary',
        onConfirm: doCommit,
      });
    },
    [drawing, notify]
  );

  const undoLastCadBatch = useCallback((): { undoneCount: number; batchId: string | null } => {
    if (batchUndoStack.length === 0) {
      return { undoneCount: 0, batchId: null };
    }
    const lastBatch = batchUndoStack[batchUndoStack.length - 1];
    let removed = 0;
    setDrawing((prev) => {
      const kept = prev.entities.filter((e) => {
        if (e.batchId === lastBatch) {
          removed++;
          return false;
        }
        return true;
      });
      return {
        ...prev,
        lastModified: new Date().toLocaleTimeString(),
        entities: kept,
      };
    });
    setBatchUndoStack((prev) => prev.slice(0, -1));
    AutodeskTransactionService.markLastRolledBack(`Rolled back batch ${lastBatch} (${removed} entities removed).`);
    return { undoneCount: removed, batchId: lastBatch };
  }, [batchUndoStack]);

  const upsertCivil3dCogoPoints = useCallback(
    (pts: Array<Omit<Civil3DCogoPoint, 'id'>>) => {
      const res = Civil3DPointService.upsertCogoPoints(civil3dDoc, pts);
      setCivil3dDoc(res.nextDoc);
      return { added: res.added, updated: res.updated };
    },
    [civil3dDoc]
  );

  const addReport = useCallback((report: Omit<GeneratedReport, 'id' | 'timestamp'>) => {
    const entry: GeneratedReport = {
      ...report,
      id: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toLocaleString(),
    };
    setReports((prev) => [entry, ...prev].slice(0, 60));
  }, []);

  const clearReports = useCallback(() => {
    setReports([]);
    notify('info', 'Reports Cleared', 'All logged engineering reports have been cleared.');
  }, [notify]);

  const requestConfirm = useCallback(
    (dialog: ConfirmDialogState) => {
      if (!settings.confirmDestructiveActions && dialog.variant === 'danger') {
        dialog.onConfirm();
        return;
      }
      setConfirmDialog(dialog);
    },
    [settings.confirmDestructiveActions]
  );

  const closeConfirm = useCallback(() => setConfirmDialog(null), []);

  return (
    <SuiteContext.Provider
      value={{
        route,
        previousRoute,
        navigate,
        goBack,
        settings,
        updateSettings,
        resetSettings,
        projects,
        activeProject,
        recentProjectIds,
        projectStorageRecovered,
        setProjects,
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
        projectManagerIntent,
        clearProjectManagerIntent,
        openProjectManager,
        project,
        updateProject,
        drawing,
        loadDrawing,
        resetSampleDrawing,
        addCadEntities,
        executeSafeDrawingModification,
        undoLastCadBatch,
        canUndoCadBatch: batchUndoStack.length > 0,
        civil3dDoc,
        upsertCivil3dCogoPoints,
        setCivil3dDoc,
        autodeskStatus,
        reports,
        addReport,
        clearReports,
        toasts,
        notify,
        dismissToast,
        confirmDialog,
        requestConfirm,
        closeConfirm,
        activeModal,
        setActiveModal,
        theme,
        toggleTheme,
        setTheme,
        cadGridEnabled,
        setCadGridEnabled,
        cadSnapEnabled,
        setCadSnapEnabled,
        codeModal,
        setCodeModal,
        statusMessage,
        setStatusMessage,
        operationProgress,
        startOperation,
        updateOperation,
        finishOperation,
        cancelOperation,
      }}
    >
      {children}
    </SuiteContext.Provider>
  );
};

export function useSuite(): SuiteContextValue {
  const ctx = useContext(SuiteContext);
  if (!ctx) throw new Error('useSuite must be used within SuiteProvider');
  return ctx;
}
