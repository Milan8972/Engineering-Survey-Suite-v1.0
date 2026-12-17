import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileCode2,
  FolderOpen,
  History,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Upload,
  XCircle,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { TOOLS_CATALOG } from '../../data/toolsCatalog';
import { AutoLispFileManager, ManagedLispFile } from '../../services/autolisp/AutoLispFileManager';
import {
  AutoLispIntegrationManager,
  AutoLispTestCaseResult,
} from '../../services/autolisp/AutoLispIntegrationManager';
import { AutoLispLogEntry } from '../../services/autolisp/AutoLispLoggingService';
import { ParsedAutoLispResult } from '../../services/autolisp/AutoLispResultReader';
import { ExcelExportService } from '../../services/autodesk/CentralImportExportService';
import { ToolId } from '../../types/survey';

export const AutoLispManagerView: React.FC = () => {
  const {
    drawing,
    autodeskStatus,
    activeProject,
    selectedAutoLispToolId,
    setSelectedAutoLispToolId,
    addCadEntities,
    registerProjectFile,
    addReport,
    notify,
  } = useSuite();

  const [files, setFiles] = useState<ManagedLispFile[]>(() => AutoLispFileManager.listFiles());
  const [logs, setLogs] = useState<AutoLispLogEntry[]>(() => AutoLispIntegrationManager.logging.getLogs());
  const [activeTab, setActiveTab] = useState<'studio' | 'exchange' | 'compat' | 'tests' | 'logs'>('studio');

  const [selectedFileId, setSelectedFileId] = useState<string>(() => {
    const existing = AutoLispFileManager.getFileForTool(selectedAutoLispToolId);
    return existing?.id || AutoLispFileManager.listFiles()[0]?.id || '';
  });

  const [editorText, setEditorText] = useState<string>('');
  const [trustedConfirmed, setTrustedConfirmed] = useState<boolean>(false);
  const [lastExecMessage, setLastExecMessage] = useState<string>('');
  const [lastResultJson, setLastResultJson] = useState<string>('');
  const [resultImportText, setResultImportText] = useState<string>('');
  const [parsedImport, setParsedImport] = useState<ParsedAutoLispResult | null>(null);
  const [testResults, setTestResults] = useState<AutoLispTestCaseResult[] | null>(null);

  useEffect(() => {
    const u1 = AutoLispFileManager.subscribe(() => {
      setFiles([...AutoLispFileManager.listFiles()]);
    });
    const u2 = AutoLispIntegrationManager.logging.subscribe(() => {
      setLogs([...AutoLispIntegrationManager.logging.getLogs()]);
    });
    return () => {
      u1();
      u2();
    };
  }, []);

  // Ensure selected tool has a generated file ready when switching
  useEffect(() => {
    const existing = AutoLispFileManager.getFileForTool(selectedAutoLispToolId);
    if (existing) {
      setSelectedFileId(existing.id);
      setEditorText(existing.source);
    } else {
      const { file } = AutoLispIntegrationManager.generateForToolAndRegister(
        selectedAutoLispToolId,
        drawing,
        activeProject.coordinatePrecision,
        {
          projectSummary: {
            projectId: activeProject.projectId,
            projectName: activeProject.projectName,
            crs: activeProject.crs,
          },
        }
      );
      setSelectedFileId(file.id);
      setEditorText(file.source);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedAutoLispToolId]);

  const activeFile = useMemo(
    () => files.find((f) => f.id === selectedFileId) || files[0],
    [files, selectedFileId]
  );

  useEffect(() => {
    if (activeFile) {
      setEditorText(activeFile.source);
    }
  }, [activeFile?.id, activeFile?.version]);

  const activeSpec = AutoLispIntegrationManager.commands.getCommandSpec(
    activeFile?.toolId || selectedAutoLispToolId
  );

  const compat = useMemo(
    () =>
      AutoLispIntegrationManager.execution.detectCompatibility(
        autodeskStatus.autocadVersion,
        autodeskStatus.selectedAdapter
      ),
    [autodeskStatus.autocadVersion, autodeskStatus.selectedAdapter]
  );

  const liveSyntax = useMemo(
    () => AutoLispIntegrationManager.errors.validateSyntax(editorText),
    [editorText]
  );

  const outgoingEnvelope = useMemo(() => {
    const built = AutoLispIntegrationManager.generator.generateForTool({
      toolId: activeFile?.toolId || selectedAutoLispToolId,
      drawing,
      precision: activeProject.coordinatePrecision,
      ...(AutoLispIntegrationManager.getToolContext(activeFile?.toolId || selectedAutoLispToolId) || {}),
      projectSummary: {
        projectId: activeProject.projectId,
        projectName: activeProject.projectName,
        crs: activeProject.crs,
      },
    });
    return built.envelope;
  }, [activeFile?.toolId, selectedAutoLispToolId, drawing, activeProject]);

  const handleSelectFile = (f: ManagedLispFile) => {
    setSelectedFileId(f.id);
    if (f.toolId) setSelectedAutoLispToolId(f.toolId);
    setEditorText(f.source);
  };

  const handleGenerateToolLsp = () => {
    const targetTool = activeFile?.toolId || selectedAutoLispToolId;
    const { file } = AutoLispIntegrationManager.generateForToolAndRegister(
      targetTool,
      drawing,
      activeProject.coordinatePrecision,
      {
        projectSummary: {
          projectId: activeProject.projectId,
          projectName: activeProject.projectName,
          crs: activeProject.crs,
        },
      }
    );
    setSelectedFileId(file.id);
    setEditorText(file.source);
    setLastExecMessage(`Generated ${file.fileName} v${file.version} (${file.syntax.lineCount} lines).`);
    notify('success', 'AutoLISP Generated', `${file.fileName} (v${file.version}) ready.`);
  };

  const handleGenerateAll13 = () => {
    TOOLS_CATALOG.forEach((t) => {
      AutoLispIntegrationManager.generateForToolAndRegister(
        t.id,
        drawing,
        activeProject.coordinatePrecision,
        {
          projectSummary: {
            projectId: activeProject.projectId,
            projectName: activeProject.projectName,
            crs: activeProject.crs,
          },
        }
      );
    });
    notify('success', 'All 13 .LSP Files Generated', 'Generated Tool01–Tool13 AutoLISP modules under AutoLISP/.');
  };

  const handleApplyEditorReload = () => {
    if (!activeFile) return;
    const updated = AutoLispFileManager.updateSource(activeFile.id, editorText, 'Edited & Reloaded in Studio');
    if (updated) {
      if (!updated.syntax.valid) {
        notify('error', 'Syntax Error in Edited LISP', updated.lastError || 'Check line diagnostics.');
      } else {
        notify('success', 'Routine Reloaded', `Reloaded ${updated.fileName} as v${updated.version}.`);
      }
    }
  };

  const handleLoadInAutoCAD = () => {
    if (!activeFile) return;
    const latest = editorText !== activeFile.source
      ? AutoLispFileManager.updateSource(activeFile.id, editorText, 'Saved before Load') || activeFile
      : activeFile;

    const res = AutoLispIntegrationManager.execution.loadRoutine({
      file: latest,
      trustedConfirmed,
      autocadConnected: autodeskStatus.autocadConnected,
      autocadVersion: autodeskStatus.autocadVersion,
      adapter: autodeskStatus.selectedAdapter,
      activeCommand: autodeskStatus.activeCommand,
    });
    setLastExecMessage(res.message);
    notify(res.ok ? 'success' : 'warning', res.ok ? 'Routine Loaded (Workspace)' : res.errorReport?.title || 'Load Blocked', res.message);
  };

  const handleExecute = () => {
    if (!activeFile) return;
    const latest = editorText !== activeFile.source
      ? AutoLispFileManager.updateSource(activeFile.id, editorText, 'Saved before Execute') || activeFile
      : activeFile;

    const outcome = AutoLispIntegrationManager.execution.executeRoutine({
      file: latest,
      envelope: outgoingEnvelope,
      drawing,
      trustedConfirmed,
      autocadConnected: autodeskStatus.autocadConnected,
      autocadVersion: autodeskStatus.autocadVersion,
      adapter: autodeskStatus.selectedAdapter,
      isReadOnly: autodeskStatus.isReadOnly,
      activeCommand: autodeskStatus.activeCommand,
    });

    setLastExecMessage(outcome.message);
    if (outcome.resultJson) {
      setLastResultJson(outcome.resultJson);
      setResultImportText(outcome.resultJson);
      setParsedImport(outcome.parsedResult || null);
    }

    if (outcome.ok && outcome.createdEntities.length > 0) {
      addCadEntities(outcome.createdEntities, `lsp-${latest.commandName.toLowerCase()}`);
    }

    if (outcome.ok) {
      addReport({
        toolId: latest.toolId || 'suite',
        toolName: `AutoLISP Engine (${latest.fileName})`,
        title: `Verified ${latest.commandName} in Workspace`,
        summary: outcome.message,
        recordCount: outcome.parsedResult?.entityCount || 0,
        status: 'Success',
        details: [
          `File: ${latest.fileName} v${latest.version}`,
          `Adapter: ${autodeskStatus.selectedAdapter}`,
          `Created Entities: ${outcome.createdEntities.length}`,
        ],
        outputFile: latest.fileName,
      });
      notify('success', 'Workspace Execution Verified', outcome.message);
    } else {
      notify(
        'warning',
        outcome.errorReport?.title || 'Execution Blocked',
        outcome.errorReport?.remediation || outcome.message
      );
    }
  };

  const handleExportPackage = async () => {
    const zipName = await AutoLispFileManager.exportAutoLispZipPackage({
      [`${activeSpec.primaryCommand}_Exchange.json`]: AutoLispIntegrationManager.exchange.serializeToJson(outgoingEnvelope),
      [`${activeSpec.primaryCommand}_Exchange.csv`]: AutoLispIntegrationManager.exchange.serializeToCsv(outgoingEnvelope),
    });
    registerProjectFile({
      fileName: zipName,
      folderPath: '03_Output/LISP',
      sizeBytes: 24576,
      sourceTool: 'Central AutoLISP Engine',
      note: `Exported complete Common + Tool 01-13 AutoLISP ZIP package`,
    });
    notify('success', 'AutoLISP Package Exported', `Downloaded "${zipName}" & logged into Project (${activeProject.projectId}).`);
  };

  const handleSaveToProject = () => {
    if (!activeFile) return;
    registerProjectFile({
      fileName: activeFile.fileName,
      folderPath: activeFile.category === 'Common' ? '02_Working/AutoLISP/Common' : '03_Output/LISP',
      sizeBytes: activeFile.source.length,
      sourceTool: 'Central AutoLISP Engine',
      note: `${activeFile.commandName} (v${activeFile.version})`,
      textContent: activeFile.source,
    });
    notify('success', 'Saved to Project', `Added "${activeFile.fileName}" to ${activeProject.projectId}.`);
  };

  const handleCopyManualCommands = async () => {
    if (!activeFile) return;
    const text = AutoLispIntegrationManager.commands.buildManualApploadInstructions(
      activeFile.fileName,
      activeFile.toolId ? activeSpec.primaryCommand : 'ESS:InitEnvironment'
    );
    try {
      await navigator.clipboard.writeText(text);
      notify('success', 'APPLOAD Commands Copied', 'Copied Method B load sequence to clipboard.');
    } catch {
      notify('info', 'Manual APPLOAD Snippet', text);
    }
  };

  const handleParseImportedResult = () => {
    const parsed = AutoLispIntegrationManager.resultReader.parseStructuredResult(resultImportText);
    setParsedImport(parsed);
    if (parsed.valid) {
      notify('success', 'Result Parsed', `Extracted ${parsed.extractedPoints.length} point/vertex records across ${parsed.layerSummary.length} layer(s).`);
    } else {
      notify('error', 'Parse Failed', parsed.errors[0] || 'Invalid JSON/CSV AutoLISP result.');
    }
  };

  const handleExportParsedToExcel = () => {
    if (!parsedImport || parsedImport.extractedPoints.length === 0) return;
    ExcelExportService.exportWorkbook('AutoLISP_Extracted_Results.xlsx', [
      {
        name: 'LISP_Coordinates',
        headers: ['Point ID', 'Entity Type', 'Layer', 'Handle', 'Easting (X)', 'Northing (Y)', 'Elevation (Z)'],
        rows: parsedImport.extractedPoints.map((pt) => [
          pt.pointId,
          pt.entityType,
          pt.layer,
          pt.handle,
          pt.x.toFixed(activeProject.coordinatePrecision),
          pt.y.toFixed(activeProject.coordinatePrecision),
          pt.z.toFixed(activeProject.coordinatePrecision),
        ]),
      },
      {
        name: 'Layer_Summary',
        headers: ['Layer', 'Record Count'],
        rows: parsedImport.layerSummary.map((l) => [l.layer, l.count]),
      },
    ]);
    notify('success', 'Excel Exported', 'Saved "AutoLISP_Extracted_Results.xlsx" from AutoLISP Result Reader.');
  };

  const handleRunTests = () => {
    const res = AutoLispIntegrationManager.runVerificationSuite(
      drawing,
      autodeskStatus.autocadVersion,
      autodeskStatus.selectedAdapter
    );
    setTestResults(res);
    setActiveTab('tests');
    const passed = res.filter((r) => r.passed).length;
    notify(
      passed === res.length ? 'success' : 'warning',
      'AutoLISP Verification Complete',
      `${passed} / ${res.length} checks passed across Source, Safety & Workspace tests.`
    );
  };

  const commonFiles = files.filter((f) => f.category === 'Common');
  const toolFiles = files.filter((f) => f.category === 'Tool');

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden">
      {/* Header */}
      <div className="ess-tool-header px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-lg font-extrabold text-white flex items-center gap-2">
            <Code2 className="w-5 h-5 text-sky-300" />
            Central AutoLISP (.LSP) Integration Engine
          </h1>
          <p className="text-xs text-sky-200">
            Shared AutoLISP Generator, Syntax Validator, Structured JSON/CSV Exchange &amp; Safe Execution Manager across Tools 01–13
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleGenerateAll13}
            className="ess-btn-blue px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Generate All (01–13)
          </button>
          <button
            type="button"
            onClick={handleExportPackage}
            className="ess-btn-green px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1.5"
          >
            <Archive className="w-3.5 h-3.5" /> Export .ZIP Package
          </button>
          <button
            type="button"
            onClick={handleRunTests}
            className="ess-btn-white px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1.5 text-blue-950"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" /> Run 16-Point Tests
          </button>
        </div>
      </div>

      {/* Status Bar & Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1">
          {(
            [
              ['studio', '1. LSP Studio & Execution', FileCode2],
              ['exchange', '2. Data Exchange & Result Reader', Upload],
              ['compat', '3. Compatibility & Civil 3D Boundary', ShieldAlert],
              ['tests', '4. Verification Tests', ShieldCheck],
              ['logs', `5. Execution Logs (${logs.length})`, Terminal],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`px-3 py-1.5 rounded-md text-xs font-bold flex items-center gap-1.5 border whitespace-nowrap ${
                activeTab === id
                  ? 'bg-gradient-to-b from-[#1e74e6] to-[#114ea8] text-white border-sky-300 shadow-sm'
                  : 'bg-white text-blue-950 border-blue-200 hover:bg-blue-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-700 font-medium">
          <span>
            AutoCAD: <strong className="text-blue-950">{autodeskStatus.autocadVersion}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            LISP:{' '}
            <strong className={compat.autoLispSupported ? 'text-emerald-700' : 'text-red-700'}>
              {compat.autoLispSupported ? 'Supported' : 'Restricted Edition'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Project: <strong className="font-mono text-teal-800">{activeProject.projectId}</strong>
          </span>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1">
        {activeTab === 'studio' && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5">
            {/* LEFT 4 COLS: Tool Selector + File Explorer (Common/ + Tool01-13) + Trust & Method A/B */}
            <div className="xl:col-span-4 flex flex-col gap-2.5">
              <div className="ess-panel">
                <div className="ess-panel-header px-3 py-1.5 text-xs font-bold flex items-center justify-between">
                  <span>EngineeringSurveySuite/AutoLISP/</span>
                  <span className="font-mono text-[10px] text-sky-200">{files.length} files</span>
                </div>
                <div className="p-2.5 space-y-2 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Select Tool (01–13) to Generate / Inspect
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        value={selectedAutoLispToolId}
                        onChange={(e) => setSelectedAutoLispToolId(e.target.value as ToolId)}
                        className="ess-input flex-1 text-xs font-semibold"
                      >
                        {TOOLS_CATALOG.map((t) => (
                          <option key={t.id} value={t.id}>
                            Tool {t.number} — {t.shortName}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={handleGenerateToolLsp}
                        className="ess-btn-blue px-2.5 py-1 rounded text-xs font-bold shrink-0"
                      >
                        Generate
                      </button>
                    </div>
                  </div>

                  {/* Common/ Folder */}
                  <div className="border border-blue-200 rounded bg-slate-50 p-2 space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-950">
                      <FolderOpen className="w-3.5 h-3.5 text-amber-600" />
                      Common/ (Shared ESS:* Functions)
                    </div>
                    <div className="space-y-0.5 pl-2">
                      {commonFiles.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => handleSelectFile(f)}
                          className={`w-full text-left px-2 py-1 rounded text-[11px] font-mono flex items-center justify-between ${
                            activeFile?.id === f.id
                              ? 'bg-[#1a66cc] text-white font-bold'
                              : 'hover:bg-blue-100 text-slate-800'
                          }`}
                        >
                          <span className="truncate">{f.fileName}</span>
                          <span className="text-[10px] opacity-80">v{f.version}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Tool LSP Files */}
                  <div className="border border-blue-200 rounded bg-white p-2 space-y-1 max-h-[210px] overflow-y-auto">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-blue-950">
                      <FolderOpen className="w-3.5 h-3.5 text-blue-700" />
                      Tool Routines (Tool01 – Tool13)
                    </div>
                    <div className="space-y-0.5 pl-1">
                      {toolFiles.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => handleSelectFile(f)}
                          className={`w-full text-left px-2 py-1 rounded text-[11px] font-mono flex items-center justify-between gap-2 ${
                            activeFile?.id === f.id
                              ? 'bg-[#1a66cc] text-white font-bold'
                              : 'hover:bg-blue-50 text-slate-800'
                          }`}
                        >
                          <span className="truncate">{f.fileName}</span>
                          <span className="text-[10px] shrink-0 opacity-85">
                            {f.syntax.valid ? `v${f.version}` : 'ERR'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Execution & Trust Panel */}
              <div className="ess-panel">
                <div className="ess-panel-header px-3 py-1.5 text-xs font-bold">
                  Method A (Direct Workspace) &amp; Method B (Manual APPLOAD)
                </div>
                <div className="p-3 space-y-2.5 text-xs">
                  {activeFile && (
                    <div className="bg-blue-50 border border-blue-200 rounded p-2 space-y-1 text-[11px]">
                      <div className="flex justify-between">
                        <span className="text-slate-600">Command Name:</span>
                        <strong className="font-mono text-blue-950">
                          {activeFile.toolId ? activeSpec.primaryCommand : 'Library Module'}
                        </strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600">Load Status:</span>
                        <strong className="text-slate-900">{activeFile.loadStatus}</strong>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600">Execution Status:</span>
                        <strong
                          className={
                            activeFile.executionStatus === 'Verified in Workspace'
                              ? 'text-emerald-700'
                              : activeFile.executionStatus === 'Blocked / Error'
                                ? 'text-red-700'
                                : 'text-amber-800'
                          }
                        >
                          {activeFile.executionStatus}
                        </strong>
                      </div>
                    </div>
                  )}

                  {/* Visible Trust Confirmation Requirement (Section 8) */}
                  <label className="flex items-start gap-2 p-2 rounded bg-amber-50 border border-amber-300 text-[11px] text-amber-950 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={trustedConfirmed}
                      onChange={(e) => setTrustedConfirmed(e.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      <strong>Confirm Trusted AutoLISP Source:</strong> I have inspected this routine&apos;s source &amp; target layers and authorize loading/execution with UNDO safeguards.
                    </span>
                  </label>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handleLoadInAutoCAD}
                      className="ess-btn-blue py-1.5 px-2.5 rounded text-xs font-bold flex items-center justify-center gap-1"
                    >
                      <Upload className="w-3.5 h-3.5" /> Load in AutoCAD
                    </button>
                    <button
                      type="button"
                      onClick={handleExecute}
                      className="ess-btn-green py-1.5 px-2.5 rounded text-xs font-bold flex items-center justify-center gap-1"
                    >
                      <Play className="w-3.5 h-3.5" /> Execute Command
                    </button>
                    <button
                      type="button"
                      onClick={() => activeFile && AutoLispFileManager.saveSingleLspToDisk(activeFile)}
                      className="ess-btn-white py-1.5 px-2.5 rounded text-xs font-bold flex items-center justify-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5 text-blue-700" /> Save .LSP
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyManualCommands}
                      className="ess-btn-white py-1.5 px-2.5 rounded text-xs font-bold flex items-center justify-center gap-1"
                    >
                      <Copy className="w-3.5 h-3.5 text-blue-700" /> Copy APPLOAD
                    </button>
                  </div>

                  {lastExecMessage && (
                    <div className="p-2 rounded bg-slate-100 border border-slate-300 text-[11px] text-slate-800">
                      {lastExecMessage}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT 8 COLS: Editable LSP Source + Line Diagnostics + Version History */}
            <div className="xl:col-span-8 flex flex-col gap-2.5">
              <div className="ess-panel flex-1 flex flex-col">
                <div className="ess-panel-header px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                  <div className="flex items-center gap-2">
                    <FileCode2 className="w-4 h-4 text-sky-300" />
                    <span>{activeFile?.fileName || 'Select .LSP file'}</span>
                    <span className="font-mono text-[11px] text-sky-200">
                      v{activeFile?.version || 1} · {liveSyntax.lineCount} lines
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {activeFile && activeFile.history.length > 1 && (
                      <div className="flex items-center gap-1">
                        <History className="w-3.5 h-3.5 text-sky-200" />
                        <select
                          value=""
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            if (v && activeFile) {
                              const restored = AutoLispFileManager.restoreVersion(activeFile.id, v);
                              if (restored) {
                                setEditorText(restored.source);
                                notify('info', 'Revision Restored', `Restored ${restored.fileName} snapshot v${v}.`);
                              }
                            }
                          }}
                          className="bg-[#0e3975] text-white border border-sky-400/40 rounded px-1.5 py-0.5 text-[11px]"
                        >
                          <option value="">History ({activeFile.history.length})</option>
                          {activeFile.history.map((h) => (
                            <option key={h.version} value={h.version}>
                              v{h.version} — {h.timestamp} ({h.note})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={handleApplyEditorReload}
                      className="ess-btn-blue px-2.5 py-1 rounded text-[11px] font-bold flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" /> Reload Modified
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveToProject}
                      className="ess-btn-green px-2.5 py-1 rounded text-[11px] font-bold"
                    >
                      Save to Project
                    </button>
                  </div>
                </div>

                <div className="p-2.5 flex-1 flex flex-col gap-2">
                  {/* Syntax Summary Banner */}
                  <div
                    className={`px-3 py-1.5 rounded border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                      liveSyntax.valid
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                        : 'bg-red-50 border-red-300 text-red-950'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      {liveSyntax.valid ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                      )}
                      <span>
                        {liveSyntax.valid
                          ? `Syntax Valid · Commands: ${liveSyntax.defunCommands.join(', ') || liveSyntax.essFunctions.join(', ')}`
                          : liveSyntax.issues.find((i) => i.severity === 'Error')?.message}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-700 flex items-center gap-2">
                      <span>*error* trap: {liveSyntax.hasErrorHandler ? 'YES' : 'NO'}</span>
                      <span>·</span>
                      <span>UNDO group: {liveSyntax.hasUndoGroup ? 'YES' : 'NO'}</span>
                      <span>·</span>
                      <span>Sysvars restored: {liveSyntax.restoresSysvars ? 'YES' : 'NO'}</span>
                    </div>
                  </div>

                  {/* Source Code Editor */}
                  <textarea
                    value={editorText}
                    onChange={(e) => setEditorText(e.target.value)}
                    spellCheck={false}
                    className="w-full flex-1 min-h-[340px] rounded-md bg-[#081324] text-sky-100 p-3 text-xs font-mono border border-[#224e8a] leading-relaxed focus:outline-none focus:border-sky-400"
                  />

                  {/* Line-level issues if any */}
                  {liveSyntax.issues.length > 0 && (
                    <div className="border border-amber-200 bg-amber-50 rounded p-2 text-[11px] space-y-1 max-h-24 overflow-y-auto">
                      {liveSyntax.issues.map((iss, idx) => (
                        <div key={idx} className="flex items-center gap-2 font-mono">
                          <span className={iss.severity === 'Error' ? 'text-red-700 font-bold' : 'text-amber-800 font-bold'}>
                            [{iss.code} · Line {iss.line}]
                          </span>
                          <span className="text-slate-800">{iss.message}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'exchange' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 font-bold flex items-center justify-between">
                <span>Outgoing Structured Exchange ({activeSpec.primaryCommand})</span>
                <span className="font-mono text-[11px] text-sky-200">
                  {outgoingEnvelope.points.length} pts · {outgoingEnvelope.polylines.length} poly
                </span>
              </div>
              <div className="p-3 space-y-2">
                <p className="text-[11px] text-slate-600">
                  Structured JSON schema sent between Engineering Survey Suite and AutoLISP routines (replaces fragile command-line stdout scraping).
                </p>
                <pre className="h-[340px] overflow-auto rounded bg-[#081324] text-sky-100 p-3 font-mono text-[11px] border border-[#224e8a]">
                  {AutoLispIntegrationManager.exchange.serializeToJson(outgoingEnvelope)}
                </pre>
              </div>
            </div>

            <div className="ess-panel">
              <div className="ess-panel-header px-3 py-1.5 font-bold flex items-center justify-between">
                <span>AutoLispResultReader — Import JSON / CSV Result</span>
                {parsedImport && (
                  <button
                    type="button"
                    onClick={handleExportParsedToExcel}
                    className="ess-btn-green px-2 py-0.5 rounded text-[10px] font-bold"
                  >
                    Export Excel
                  </button>
                )}
              </div>
              <div className="p-3 space-y-2">
                <textarea
                  value={resultImportText || lastResultJson}
                  onChange={(e) => setResultImportText(e.target.value)}
                  placeholder='Paste JSON exported by ESS:ExportData (e.g. ESS_Tool08_PolylineVertices.json or ESS_Tool10_LayerCoordinates.json) or run Execute Command to generate workspace output...'
                  className="w-full h-[180px] rounded bg-[#081324] text-emerald-200 p-2.5 font-mono text-[11px] border border-[#224e8a]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleParseImportedResult}
                    className="ess-btn-blue px-3 py-1.5 rounded text-xs font-bold"
                  >
                    Parse &amp; Validate Result
                  </button>
                  {parsedImport && (
                    <span className="text-[11px] font-semibold text-slate-700">
                      Status: <strong>{parsedImport.status}</strong> · {parsedImport.extractedPoints.length} vertices ·{' '}
                      {parsedImport.layerSummary.length} layers
                    </span>
                  )}
                </div>

                {parsedImport && parsedImport.extractedPoints.length > 0 && (
                  <div className="max-h-[140px] overflow-auto border border-blue-200 rounded">
                    <table className="ess-grid">
                      <thead>
                        <tr>
                          <th>Point / Vtx</th>
                          <th>Type</th>
                          <th>Layer</th>
                          <th className="text-right">Easting (X)</th>
                          <th className="text-right">Northing (Y)</th>
                          <th className="text-right">Z</th>
                        </tr>
                      </thead>
                      <tbody>
                        {parsedImport.extractedPoints.slice(0, 25).map((pt, i) => (
                          <tr key={i}>
                            <td className="font-mono font-bold">{pt.pointId}</td>
                            <td>{pt.entityType}</td>
                            <td>{pt.layer}</td>
                            <td className="text-right font-mono tabular-nums">{pt.x.toFixed(3)}</td>
                            <td className="text-right font-mono tabular-nums">{pt.y.toFixed(3)}</td>
                            <td className="text-right font-mono tabular-nums">{pt.z.toFixed(3)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'compat' && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="ess-panel p-3 bg-white space-y-2">
                <div className="font-extrabold text-blue-950 text-sm">AutoCAD Version &amp; AutoLISP Compatibility</div>
                <ul className="space-y-1.5 text-slate-700">
                  {compat.supportedVersions.map((v) => (
                    <li key={v} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{v}</span>
                    </li>
                  ))}
                </ul>
                <div className="pt-2 border-t border-slate-200 space-y-1 text-[11px] text-amber-900">
                  {compat.restrictedNotes.map((n) => (
                    <div key={n} className="flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>{n}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="ess-panel p-3 bg-white space-y-2">
                <div className="font-extrabold text-blue-950 text-sm">
                  Civil 3D Integration Boundary (AutoLISP vs Managed .NET)
                </div>
                <p className="text-slate-700 leading-relaxed">{compat.civil3dBoundaryNote}</p>
                <div className="bg-blue-50 border border-blue-200 rounded p-2.5 text-[11px] space-y-1">
                  <div>
                    <strong>AutoLISP Scope:</strong> Points, TEXT/MTEXT, LWPOLYLINE, LINE dimensions, Layers, Entity Extraction.
                  </div>
                  <div>
                    <strong>Civil 3D .NET API (AeccDbMgd):</strong> COGO Points, Alignments, TIN Surfaces, Profiles, Corridors, Feature Lines.
                  </div>
                  <div>
                    <strong>Suite Application Engine Scope:</strong> Geodetic UTM conversions, Auto Level HI/Rise-Fall, Distance/Chainage calculations, Project JSON, Validation &amp; Excel workbooks.
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'tests' && (
          <div className="ess-panel">
            <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between text-xs font-bold">
              <span>Section 12 AutoLISP Verification Suite (16 Requirements)</span>
              <button
                type="button"
                onClick={handleRunTests}
                className="ess-btn-green px-2.5 py-0.5 rounded text-[11px] font-bold"
              >
                Re-Run Tests
              </button>
            </div>
            <div className="p-3">
              {!testResults ? (
                <div className="text-center py-8 text-xs text-slate-600 space-y-2">
                  <p>Run the separated Source Validation, Mocked Safety, and Workspace Integration checks.</p>
                  <button type="button" onClick={handleRunTests} className="ess-btn-green px-4 py-1.5 rounded font-bold">
                    Run Verification Suite
                  </button>
                </div>
              ) : (
                <div className="border border-blue-200 rounded overflow-hidden">
                  <table className="ess-grid">
                    <thead>
                      <tr>
                        <th>ID</th>
                        <th>Test Layer</th>
                        <th>Verification Scope</th>
                        <th>Result</th>
                        <th>Details</th>
                        <th className="text-right">ms</th>
                      </tr>
                    </thead>
                    <tbody>
                      {testResults.map((r) => (
                        <tr key={r.id}>
                          <td className="font-mono font-bold">{r.id}</td>
                          <td className="font-semibold text-blue-900">{r.section}</td>
                          <td className="font-semibold">{r.name}</td>
                          <td>
                            <span
                              className={`font-bold ${r.passed ? 'text-emerald-700' : 'text-red-700'}`}
                            >
                              {r.passed ? 'PASS' : 'FAIL'}
                            </span>
                          </td>
                          <td className="text-[11px] text-slate-700">{r.details}</td>
                          <td className="text-right font-mono tabular-nums">{r.durationMs}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'logs' && (
          <div className="ess-panel">
            <div className="ess-panel-header px-3 py-1.5 flex items-center justify-between text-xs font-bold">
              <span>AutoLispLoggingService — Execution &amp; Error Trace</span>
              <button
                type="button"
                onClick={() => AutoLispIntegrationManager.logging.clearLogs()}
                className="ess-btn-red px-2 py-0.5 rounded text-[10px] font-bold"
              >
                Clear Logs
              </button>
            </div>
            <div className="p-2.5 max-h-[420px] overflow-auto">
              <table className="ess-grid">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Level</th>
                    <th>LSP File</th>
                    <th>Command</th>
                    <th>Line</th>
                    <th>Message</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="font-mono text-[11px]">{l.timestamp}</td>
                      <td
                        className={`font-bold text-[11px] ${
                          l.level === 'ERROR'
                            ? 'text-red-700'
                            : l.level === 'WARNING'
                              ? 'text-amber-700'
                              : l.level === 'SUCCESS'
                                ? 'text-emerald-700'
                                : 'text-blue-800'
                        }`}
                      >
                        {l.level}
                      </td>
                      <td className="font-mono text-[11px]">{l.fileName}</td>
                      <td className="font-mono text-[11px]">{l.commandName || '—'}</td>
                      <td className="font-mono text-[11px]">{l.lineNumber ?? '—'}</td>
                      <td className="text-[11px]">{l.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
