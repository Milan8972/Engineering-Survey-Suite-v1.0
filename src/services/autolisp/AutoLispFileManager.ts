import JSZip from 'jszip';
import { ToolId } from '../../types/survey';
import { downloadTextFile } from '../cadService';
import { triggerFileDownload } from '../excelService';
import { AutoLispCommandManager } from './AutoLispCommandManager';
import { AutoLispErrorHandler, LispSyntaxValidationResult } from './AutoLispErrorHandler';
import { AutoLispLoggingService } from './AutoLispLoggingService';
import { AutoLispTemplateManager } from './AutoLispTemplateManager';

export type LispLoadStatus = 'Generated' | 'Modified (Needs Reload)' | 'Loaded in Workspace' | 'Saved / Manual APPLOAD';
export type LispExecStatus = 'Not Run' | 'Verified in Workspace' | 'Awaiting Desktop AutoCAD' | 'Blocked / Error';

export interface LispVersionEntry {
  version: number;
  timestamp: string;
  note: string;
  sourceSnapshot: string;
}

export interface ManagedLispFile {
  id: string;
  fileName: string;
  folderPath: string;
  category: 'Common' | 'Tool';
  toolId?: ToolId;
  commandName: string;
  interactiveCommand?: string;
  source: string;
  version: number;
  lastModified: string;
  loadStatus: LispLoadStatus;
  executionStatus: LispExecStatus;
  lastError: string | null;
  syntax: LispSyntaxValidationResult;
  history: LispVersionEntry[];
}

const STORAGE_KEY = 'ess_v1_autolisp_files';

function buildInitialManagedFiles(): ManagedLispFile[] {
  const now = new Date().toLocaleTimeString();
  const commonSpecs = AutoLispTemplateManager.getCommonLibraryFiles();
  return commonSpecs.map((c) => ({
    id: `common-${c.fileName}`,
    fileName: c.fileName,
    folderPath: c.folderPath,
    category: 'Common',
    commandName: c.exportedFunctions.join(', '),
    source: c.source,
    version: 1,
    lastModified: now,
    loadStatus: 'Generated',
    executionStatus: 'Not Run',
    lastError: null,
    syntax: AutoLispErrorHandler.validateSyntax(c.source),
    history: [
      {
        version: 1,
        timestamp: now,
        note: 'Initial Common AutoLISP module created',
        sourceSnapshot: c.source,
      },
    ],
  }));
}

class AutoLispFileManagerClass {
  private files: ManagedLispFile[] = [];
  private listeners = new Set<() => void>();

  constructor() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ManagedLispFile[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.files = parsed.map((f) => ({
            ...f,
            syntax: AutoLispErrorHandler.validateSyntax(f.source),
          }));
        }
      }
    } catch {
      this.files = [];
    }
    if (this.files.length === 0) {
      this.files = buildInitialManagedFiles();
      this.persist();
    }
  }

  private persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.files));
    } catch {
      // ignore storage quota errors
    }
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  listFiles(): ManagedLispFile[] {
    return this.files;
  }

  getFileById(id: string): ManagedLispFile | undefined {
    return this.files.find((f) => f.id === id);
  }

  getFileForTool(toolId: ToolId): ManagedLispFile | undefined {
    return this.files.find((f) => f.toolId === toolId);
  }

  upsertToolFile(
    toolId: ToolId,
    source: string,
    note = 'Generated from suite workspace'
  ): ManagedLispFile {
    const spec = AutoLispCommandManager.getCommandSpec(toolId);
    const syntax = AutoLispErrorHandler.validateSyntax(source);
    const now = new Date().toLocaleTimeString();
    const existing = this.files.find((f) => f.toolId === toolId);

    if (existing) {
      const nextVersion = existing.version + 1;
      const updated: ManagedLispFile = {
        ...existing,
        source,
        version: nextVersion,
        lastModified: now,
        loadStatus: existing.loadStatus === 'Loaded in Workspace' ? 'Modified (Needs Reload)' : 'Generated',
        syntax,
        lastError: syntax.valid ? null : syntax.issues.find((i) => i.severity === 'Error')?.message || 'Syntax error',
        history: [
          {
            version: nextVersion,
            timestamp: now,
            note,
            sourceSnapshot: source,
          },
          ...existing.history,
        ].slice(0, 12),
      };
      this.files = this.files.map((f) => (f.id === existing.id ? updated : f));
      this.persist();
      this.emit();
      AutoLispLoggingService.record(
        syntax.valid ? 'SUCCESS' : 'ERROR',
        spec.fileName,
        syntax.valid
          ? `Generated ${spec.fileName} v${nextVersion} (${syntax.lineCount} lines, commands: ${spec.primaryCommand}).`
          : `Syntax issue detected in ${spec.fileName} v${nextVersion}.`,
        { commandName: spec.primaryCommand, lineNumber: syntax.issues[0]?.line }
      );
      return updated;
    }

    const created: ManagedLispFile = {
      id: `tool-${toolId}`,
      fileName: spec.fileName,
      folderPath: 'EngineeringSurveySuite/AutoLISP',
      category: 'Tool',
      toolId,
      commandName: spec.primaryCommand,
      interactiveCommand: spec.interactiveCommand,
      source,
      version: 1,
      lastModified: now,
      loadStatus: 'Generated',
      executionStatus: 'Not Run',
      lastError: syntax.valid ? null : syntax.issues[0]?.message || null,
      syntax,
      history: [
        {
          version: 1,
          timestamp: now,
          note,
          sourceSnapshot: source,
        },
      ],
    };
    this.files = [...this.files, created];
    this.persist();
    this.emit();
    AutoLispLoggingService.record(
      syntax.valid ? 'SUCCESS' : 'ERROR',
      spec.fileName,
      `Created ${spec.fileName} (${syntax.lineCount} lines).`,
      { commandName: spec.primaryCommand }
    );
    return created;
  }

  updateSource(id: string, nextSource: string, note = 'Edited in AutoLISP Studio'): ManagedLispFile | null {
    const target = this.files.find((f) => f.id === id);
    if (!target) return null;
    const syntax = AutoLispErrorHandler.validateSyntax(nextSource);
    const now = new Date().toLocaleTimeString();
    const nextVersion = target.version + 1;
    const updated: ManagedLispFile = {
      ...target,
      source: nextSource,
      version: nextVersion,
      lastModified: now,
      loadStatus: 'Modified (Needs Reload)',
      syntax,
      lastError: syntax.valid ? null : syntax.issues.find((i) => i.severity === 'Error')?.message || 'Syntax error',
      history: [
        {
          version: nextVersion,
          timestamp: now,
          note,
          sourceSnapshot: nextSource,
        },
        ...target.history,
      ].slice(0, 12),
    };
    this.files = this.files.map((f) => (f.id === id ? updated : f));
    this.persist();
    this.emit();
    AutoLispLoggingService.record(
      syntax.valid ? 'INFO' : 'ERROR',
      updated.fileName,
      syntax.valid
        ? `Updated ${updated.fileName} to v${nextVersion} (ready to reload).`
        : `Syntax error in ${updated.fileName}: ${updated.lastError}`,
      { lineNumber: syntax.issues.find((i) => i.severity === 'Error')?.line }
    );
    return updated;
  }

  restoreVersion(id: string, versionNum: number): ManagedLispFile | null {
    const target = this.files.find((f) => f.id === id);
    const entry = target?.history.find((h) => h.version === versionNum);
    if (!target || !entry) return null;
    return this.updateSource(id, entry.sourceSnapshot, `Restored v${versionNum}`);
  }

  setFileStatuses(
    id: string,
    patch: Partial<Pick<ManagedLispFile, 'loadStatus' | 'executionStatus' | 'lastError'>>
  ): void {
    this.files = this.files.map((f) => (f.id === id ? { ...f, ...patch } : f));
    this.persist();
    this.emit();
  }

  saveSingleLspToDisk(file: ManagedLispFile): void {
    downloadTextFile(file.source, file.fileName, 'text/plain;charset=utf-8');
    this.setFileStatuses(file.id, { loadStatus: 'Saved / Manual APPLOAD' });
    AutoLispLoggingService.record('SUCCESS', file.fileName, `Saved ${file.fileName} (v${file.version}) for manual APPLOAD.`);
  }

  async exportAutoLispZipPackage(extraExchangeJson?: Record<string, string>): Promise<string> {
    const zip = new JSZip();
    const root = zip.folder('EngineeringSurveySuite')?.folder('AutoLISP');
    const commonDir = root?.folder('Common');
    const exchangeDir = root?.folder('Exchange');

    this.files.forEach((f) => {
      if (f.category === 'Common') {
        commonDir?.file(f.fileName, f.source);
      } else {
        root?.file(f.fileName, f.source);
      }
    });

    if (extraExchangeJson) {
      Object.entries(extraExchangeJson).forEach(([fn, body]) => {
        exchangeDir?.file(fn, body);
      });
    }

    const readmeLines = [
      'ENGINEERING SURVEY SUITE v1.0 - AUTOLISP PACKAGE',
      '================================================',
      'Folder Structure:',
      '  EngineeringSurveySuite/AutoLISP/Common/ESS_Common.lsp',
      '  EngineeringSurveySuite/AutoLISP/Common/ESS_Layers.lsp',
      '  EngineeringSurveySuite/AutoLISP/Common/ESS_Coordinates.lsp',
      '  EngineeringSurveySuite/AutoLISP/Common/ESS_Utilities.lsp',
      '  EngineeringSurveySuite/AutoLISP/Tool01_TextPlotter.lsp ... Tool13_ValidatorSync.lsp',
      '',
      'Manual AutoCAD Loading Instructions (Method B):',
      '1. Add EngineeringSurveySuite/AutoLISP to AutoCAD TRUSTEDPATHS (Options -> Files -> Trusted Locations).',
      '2. Load Common/*.lsp first via APPLOAD or (load "...").',
      '3. Load the desired ToolXX_*.lsp file and enter its command name (e.g. ESS_PLOTTEXT, ESS_CREATEPLINE).',
      '',
      'Registered Tool Commands:',
      ...AutoLispCommandManager.listAllSpecs().map(
        (s) => `  Tool ${s.toolNumber} | ${s.fileName.padEnd(28)} | ${s.primaryCommand.padEnd(18)} | ${s.roleBoundaryNote}`
      ),
    ];
    root?.file('README_APPLOAD.txt', readmeLines.join('\n'));

    const blob = await zip.generateAsync({ type: 'blob' });
    const zipName = `EngineeringSurveySuite_AutoLISP_Package.zip`;
    triggerFileDownload(blob, zipName);
    AutoLispLoggingService.record('SUCCESS', zipName, `Exported AutoLISP package (${this.files.length} .LSP files + README).`);
    return zipName;
  }
}

export const AutoLispFileManager = new AutoLispFileManagerClass();
