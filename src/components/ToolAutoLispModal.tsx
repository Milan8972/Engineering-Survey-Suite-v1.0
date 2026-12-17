import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Play,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useSuite } from '../context/SuiteContext';
import { TOOLS_CATALOG } from '../data/toolsCatalog';
import { AutoLispIntegrationManager } from '../services/autolisp/AutoLispIntegrationManager';

export const ToolAutoLispModal: React.FC = () => {
  const {
    autoLispModalToolId,
    setAutoLispModalToolId,
    openAutoLispForTool,
    drawing,
    activeProject,
    autodeskStatus,
    addCadEntities,
    registerProjectFile,
    notify,
  } = useSuite();

  const [trusted, setTrusted] = useState(false);
  const [execNote, setExecNote] = useState('');

  useEffect(() => {
    setTrusted(false);
    setExecNote('');
  }, [autoLispModalToolId]);

  const pkg = useMemo(() => {
    if (!autoLispModalToolId) return null;
    return AutoLispIntegrationManager.generator.generateForTool({
      toolId: autoLispModalToolId,
      drawing,
      precision: activeProject.coordinatePrecision,
      ...(AutoLispIntegrationManager.getToolContext(autoLispModalToolId) || {}),
      projectSummary: {
        projectId: activeProject.projectId,
        projectName: activeProject.projectName,
        crs: activeProject.crs,
      },
    });
  }, [autoLispModalToolId, drawing, activeProject]);

  const [managedFile, setManagedFile] = useState(() =>
    autoLispModalToolId ? AutoLispIntegrationManager.files.getFileForTool(autoLispModalToolId) : undefined
  );

  useEffect(() => {
    if (!autoLispModalToolId || !pkg) {
      setManagedFile(undefined);
      return;
    }
    const existing = AutoLispIntegrationManager.files.getFileForTool(autoLispModalToolId);
    if (!existing || existing.source !== pkg.source) {
      const saved = AutoLispIntegrationManager.files.upsertToolFile(
        autoLispModalToolId,
        pkg.source,
        `Prepared from Tool ${autoLispModalToolId.replace('tool-', '')}`
      );
      setManagedFile(saved);
    } else {
      setManagedFile(existing);
    }
  }, [autoLispModalToolId, pkg]);

  if (!autoLispModalToolId || !pkg || !managedFile) return null;

  const tool = TOOLS_CATALOG.find((t) => t.id === autoLispModalToolId);
  const spec = AutoLispIntegrationManager.commands.getCommandSpec(autoLispModalToolId);
  const file = managedFile;
  const apploadSnippet = AutoLispIntegrationManager.commands.buildManualApploadInstructions(
    pkg.fileName,
    pkg.commandName
  );

  const handleRunInWorkspace = () => {
    const res = AutoLispIntegrationManager.execution.executeRoutine({
      file,
      envelope: pkg.envelope,
      drawing,
      trustedConfirmed: trusted,
      autocadConnected: autodeskStatus.autocadConnected,
      autocadVersion: autodeskStatus.autocadVersion,
      adapter: autodeskStatus.selectedAdapter,
      isReadOnly: autodeskStatus.isReadOnly,
      activeCommand: autodeskStatus.activeCommand,
    });
    setExecNote(res.message);
    if (res.ok && res.createdEntities.length > 0) {
      addCadEntities(res.createdEntities, `lsp-${spec.primaryCommand.toLowerCase()}`);
    }
    notify(res.ok ? 'success' : 'warning', res.ok ? 'AutoLISP Verified in Workspace' : res.errorReport?.title || 'Blocked', res.message);
  };

  const handleSaveLsp = () => {
    AutoLispIntegrationManager.files.saveSingleLspToDisk(file);
    registerProjectFile({
      fileName: file.fileName,
      folderPath: '03_Output/LISP',
      sizeBytes: file.source.length,
      sourceTool: `Tool ${spec.toolNumber}`,
      note: `AutoLISP routine (${spec.primaryCommand})`,
      textContent: file.source,
    });
    notify('success', 'LSP Saved', `Downloaded "${file.fileName}" and registered in project ${activeProject.projectId}.`);
  };

  const handleCopyAppload = async () => {
    try {
      await navigator.clipboard.writeText(apploadSnippet);
      notify('success', 'APPLOAD Copied', `Copied Method B commands for ${pkg.commandName}.`);
    } catch {
      notify('info', 'Manual Command', apploadSnippet);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-4xl ess-panel overflow-hidden shadow-2xl">
        <div className="ess-panel-header px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Code2 className="w-4 h-4 text-sky-300 shrink-0" />
            <div className="truncate">
              <div className="text-sm font-bold leading-tight truncate">
                Tool {tool?.number} AutoLISP (.LSP) — {tool?.shortName}
              </div>
              <div className="text-[11px] text-sky-200 truncate">{spec.roleBoundaryNote}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAutoLispModalToolId(null)}
            className="p-1 rounded hover:bg-white/15 text-white"
            aria-label="Close AutoLISP modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 bg-[#e8f1fc] space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-blue-200 rounded px-3 py-2">
            <div className="flex flex-wrap items-center gap-3 text-[11px]">
              <span>
                File: <strong className="font-mono text-blue-950">{pkg.fileName}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Command: <strong className="font-mono text-emerald-700">{pkg.commandName}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Syntax Valid ({file.syntax.lineCount} lines)
              </span>
            </div>

            <button
              type="button"
              onClick={() => openAutoLispForTool(autoLispModalToolId, true)}
              className="ess-btn-blue px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1"
            >
              <ExternalLink className="w-3 h-3" /> Open Full AutoLISP Studio
            </button>
          </div>

          <pre className="w-full h-[270px] overflow-auto rounded-md bg-[#081324] text-sky-100 p-3 text-[11px] font-mono border border-[#224e8a] leading-relaxed">
            {pkg.source}
          </pre>

          <label className="flex items-start gap-2 p-2 rounded bg-amber-50 border border-amber-300 text-[11px] text-amber-950 cursor-pointer">
            <input
              type="checkbox"
              checked={trusted}
              onChange={(e) => setTrusted(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              <strong>Security Confirmation:</strong> Confirm you trust this AutoLISP routine before loading/executing in the CAD workspace (desktop AutoCAD COM requires Method B APPLOAD).
            </span>
          </label>

          {execNote && (
            <div className="p-2 rounded bg-white border border-blue-300 text-[11px] text-slate-800">
              {execNote}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleRunInWorkspace}
                className="ess-btn-green px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" /> Verify &amp; Execute in Workspace
              </button>
              <button
                type="button"
                onClick={handleSaveLsp}
                className="ess-btn-blue px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Save .LSP (Method B)
              </button>
              <button
                type="button"
                onClick={handleCopyAppload}
                className="ess-btn-white px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5 text-blue-700" /> Copy APPLOAD
              </button>
            </div>
            <button
              type="button"
              onClick={() => setAutoLispModalToolId(null)}
              className="ess-btn-red px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
