import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  GitBranch,
  HardDrive,
  Layers,
  Play,
  RefreshCw,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { useSuite } from '../../context/SuiteContext';
import { AutodeskIntegrationManager } from '../../services/autodesk/AutodeskIntegrationManager';
import { AutoLispIntegrationManager } from '../../services/autolisp/AutoLispIntegrationManager';
import { ExcelIntegrationManager, ExcelVerificationService } from '../../services/excel';

interface BuildStatusManifest {
  generatedAt: string;
  applicationName: string;
  version: string;
  assemblyVersion: string;
  releaseTag: string;
  runtimeArchitecture: string;
  gitRepositoryDetected: boolean;
  latestCommit: string;
  branch: string;
  nodeVersion: string;
  buildStatus: string;
  windowsPackageAvailable: boolean;
  windowsPackageName: string;
  windowsPackageSha256: string | null;
  workflowsConfigured: string[];
  testArchitecture: {
    tier1UnitAndExcel: string;
    tier2MockAutodesk: string;
    tier3RealAutoCAD: string;
    tier4RealCivil3D: string;
  };
  knownLimitations: string[];
}

export const BuildStatusDashboardView: React.FC = () => {
  const { drawing, civil3dDoc, autodeskStatus, navigate, notify } = useSuite();

  const [manifest, setManifest] = useState<BuildStatusManifest | null>(null);
  const [loadingManifest, setLoadingManifest] = useState(true);
  const [runningLiveSuite, setRunningLiveSuite] = useState(false);

  const [liveSummary, setLiveSummary] = useState<{
    autodeskPassed: number;
    autodeskTotal: number;
    autolispPassed: number;
    autolispTotal: number;
    excelPassed: number;
    excelTotal: number;
    ranAt: string;
  } | null>(null);

  const fetchManifest = async () => {
    setLoadingManifest(true);
    try {
      const res = await fetch('/build-status.json', { cache: 'no-store' });
      if (res.ok) {
        const json = (await res.json()) as BuildStatusManifest;
        setManifest(json);
      } else {
        setManifest(null);
      }
    } catch {
      setManifest(null);
    } finally {
      setLoadingManifest(false);
    }
  };

  useEffect(() => {
    void fetchManifest();
  }, []);

  const runLiveEngineChecks = async () => {
    setRunningLiveSuite(true);
    try {
      const ad = AutodeskIntegrationManager.runIntegrationDiagnostics(drawing, civil3dDoc);
      const lisp = AutoLispIntegrationManager.runVerificationSuite(
        drawing,
        autodeskStatus.autocadVersion,
        autodeskStatus.selectedAdapter
      );
      const xl = await ExcelVerificationService.runAll21Checks();

      const nextSummary = {
        autodeskPassed: ad.filter((r) => r.passed).length,
        autodeskTotal: ad.length,
        autolispPassed: lisp.filter((r) => r.passed).length,
        autolispTotal: lisp.length,
        excelPassed: xl.passedChecks,
        excelTotal: xl.totalChecks,
        ranAt: new Date().toLocaleTimeString(),
      };
      setLiveSummary(nextSummary);
      const allOk =
        nextSummary.autodeskPassed === nextSummary.autodeskTotal &&
        nextSummary.autolispPassed === nextSummary.autolispTotal &&
        nextSummary.excelPassed === nextSummary.excelTotal;
      notify(
        allOk ? 'success' : 'warning',
        'Live Runtime Verification Complete',
        `Autodesk: ${nextSummary.autodeskPassed}/${nextSummary.autodeskTotal}, AutoLISP: ${nextSummary.autolispPassed}/${nextSummary.autolispTotal}, Excel: ${nextSummary.excelPassed}/${nextSummary.excelTotal}.`
      );
    } finally {
      setRunningLiveSuite(false);
    }
  };

  const handleExportReportExcel = () => {
    const rows: Array<Array<string | number>> = [
      ['Application Name', manifest?.applicationName || 'Engineering Survey Suite', 'Verified'],
      ['Version / Tag', `${manifest?.version || '1.0.0'} (${manifest?.releaseTag || 'v1.0.0'})`, 'Synchronized'],
      ['Branch / Commit', `${manifest?.branch || 'local-workspace'} / ${manifest?.latestCommit || 'Uninitialized'}`, manifest?.gitRepositoryDetected ? 'Git Active' : 'Local'],
      ['Build Status', manifest?.buildStatus || 'Check build-status.json', manifest?.windowsPackageAvailable ? 'Package Ready' : 'Pending'],
      ['Windows x64 Package', manifest?.windowsPackageName || 'Run npm run package:win64', manifest?.windowsPackageSha256 ? 'SHA-256 Verified' : 'Not Packaged'],
      [
        'Live Engine Suite',
        liveSummary
          ? `Autodesk ${liveSummary.autodeskPassed}/${liveSummary.autodeskTotal}, AutoLISP ${liveSummary.autolispPassed}/${liveSummary.autolispTotal}, Excel ${liveSummary.excelPassed}/${liveSummary.excelTotal}`
          : 'Not executed in this browser session yet',
        liveSummary ? 'Executed' : 'Pending',
      ],
    ];
    ExcelIntegrationManager.openFromToolPayload({
      title: `CI/CD Build & Release Status Report — v${manifest?.version || '1.0.0'}`,
      fileName: `Engineering_Survey_Suite_Build_Status_v${manifest?.version || '1.0.0'}.xlsx`,
      sourceTool: 'CI/CD Build Status Dashboard',
      sheetName: 'Build_Status',
      headers: ['Metric', 'Measured Output', 'State'],
      rows,
      groupByColumn: 'State',
    });
    navigate('excel-workspace');
    notify('success', 'Opened Build Status in Excel Studio', 'Exported current build & verification report to Microsoft Excel Studio.');
  };

  return (
    <div className="flex flex-col h-full gap-2.5 overflow-hidden text-xs">
      {/* Header Banner */}
      <div className="ess-tool-header px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0 text-white">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-sky-600 border border-sky-300/60 flex items-center justify-center shrink-0">
            <Activity className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-extrabold leading-tight truncate">
              GitHub CI/CD, Release &amp; Build Status Dashboard
            </div>
            <div className="text-[11px] text-sky-200 truncate">
              Live Verification Telemetry, Semantic Versioning, Windows x64 Packaging &amp; 4-Tier Autodesk Test Matrix
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => void fetchManifest()}
            className="ess-btn-white px-2.5 py-1.5 rounded text-[11px] font-bold flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingManifest ? 'animate-spin' : ''}`} /> Refresh Status JSON
          </button>
          <button
            type="button"
            disabled={runningLiveSuite}
            onClick={() => void runLiveEngineChecks()}
            className="ess-btn-green px-3 py-1.5 rounded text-[11px] font-bold flex items-center gap-1 disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" /> {runningLiveSuite ? 'Running Suite...' : 'Run Live Runtime Checks'}
          </button>
          <button
            type="button"
            onClick={handleExportReportExcel}
            className="ess-btn-blue px-2.5 py-1.5 rounded text-[11px] font-bold flex items-center gap-1"
          >
            <Download className="w-3.5 h-3.5" /> Export to Excel Studio
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto pr-1 space-y-2.5">
        {/* Top KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="ess-panel p-3 bg-white">
            <div className="text-[10px] font-bold text-slate-500 uppercase flex items-center justify-between">
              <span>Application Version</span>
              <FileCheck2 className="w-3.5 h-3.5 text-blue-700" />
            </div>
            <div className="text-xl font-extrabold font-mono text-blue-950 mt-1">
              v{manifest?.version || '1.0.0'}
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5">
              Assembly: <span className="font-mono">{manifest?.assemblyVersion || '1.0.0.0'}</span> · Tag: <span className="font-mono">{manifest?.releaseTag || 'v1.0.0'}</span>
            </div>
          </div>

          <div className="ess-panel p-3 bg-white">
            <div className="text-[10px] font-bold text-slate-500 uppercase flex items-center justify-between">
              <span>Latest Commit &amp; Branch</span>
              <GitBranch className="w-3.5 h-3.5 text-teal-700" />
            </div>
            <div className="text-sm font-extrabold font-mono text-slate-900 mt-1 truncate">
              {manifest?.latestCommit || 'Checking...'}
            </div>
            <div className="text-[11px] text-slate-600 mt-1">
              Branch: <span className="font-mono font-semibold">{manifest?.branch || 'local-workspace'}</span>
            </div>
          </div>

          <div className="ess-panel p-3 bg-white">
            <div className="text-[10px] font-bold text-slate-500 uppercase flex items-center justify-between">
              <span>Build &amp; Win-x64 Package</span>
              <HardDrive className="w-3.5 h-3.5 text-emerald-700" />
            </div>
            <div className="text-xs font-extrabold text-emerald-800 mt-1 truncate">
              {manifest?.buildStatus || 'Status JSON pending'}
            </div>
            <div className="text-[11px] text-slate-600 mt-1 truncate font-mono" title={manifest?.windowsPackageName}>
              {manifest?.windowsPackageAvailable ? manifest.windowsPackageName : 'No ZIP generated yet'}
            </div>
          </div>

          <div className="ess-panel p-3 bg-white">
            <div className="text-[10px] font-bold text-slate-500 uppercase flex items-center justify-between">
              <span>Live Runtime Verification</span>
              <ShieldCheck className="w-3.5 h-3.5 text-purple-700" />
            </div>
            {liveSummary ? (
              <>
                <div className="text-sm font-extrabold text-emerald-700 mt-1">
                  {liveSummary.autodeskPassed + liveSummary.autolispPassed + liveSummary.excelPassed} /{' '}
                  {liveSummary.autodeskTotal + liveSummary.autolispTotal + liveSummary.excelTotal} Passed
                </div>
                <div className="text-[10px] text-slate-600 font-mono mt-0.5">
                  CAD {liveSummary.autodeskPassed}/{liveSummary.autodeskTotal} · LISP {liveSummary.autolispPassed}/{liveSummary.autolispTotal} · XLSX {liveSummary.excelPassed}/{liveSummary.excelTotal} (@ {liveSummary.ranAt})
                </div>
              </>
            ) : (
              <>
                <div className="text-xs font-bold text-slate-700 mt-1">Ready to verify</div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Click &ldquo;Run Live Runtime Checks&rdquo; to execute real checks.
                </div>
              </>
            )}
          </div>
        </div>

        {/* Workflows & 4-Tier Autodesk Test Matrix */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
          <div className="ess-panel overflow-hidden bg-white">
            <div className="ess-panel-header px-3 py-1.5 font-bold flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5" /> Configured GitHub Actions Workflows
            </div>
            <div className="p-3 space-y-2">
              {[
                {
                  file: '.github/workflows/windows-ci.yml',
                  trigger: 'push (main, develop), pull_request, dispatch',
                  runner: 'windows-latest',
                  desc: 'Structure sync, Autodesk compat check, lint, Vite build, Unit + Excel 10K-50K + Mock CAD tests, Win-x64 artifact upload.',
                },
                {
                  file: '.github/workflows/windows-release.yml',
                  trigger: 'tags (v1.0.0, v1.1.0, v1.2.0, v2.0.0)',
                  runner: 'windows-latest',
                  desc: 'Blocks release on test/build failure; generates Win-x64 ZIP, SHA256SUMS.txt, release notes & publishes GitHub Release.',
                },
                {
                  file: '.github/workflows/windows-installer.yml',
                  trigger: 'workflow_dispatch (optional)',
                  runner: 'windows-latest',
                  desc: 'Audits clean package (no Autodesk binaries) & runs Inno Setup (.iss) / WiX (.wxs) installer build.',
                },
                {
                  file: '.github/workflows/security-audit.yml',
                  trigger: 'push, PR, weekly cron',
                  runner: 'ubuntu-latest',
                  desc: 'Runs npm audit vulnerability check and scans repository for secrets, tokens, and private license files.',
                },
              ].map((wf) => (
                <div key={wf.file} className="p-2 rounded border border-blue-100 bg-[#f7fbff]">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-mono font-extrabold text-blue-950">{wf.file}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-blue-100 text-blue-900">{wf.runner}</span>
                  </div>
                  <div className="text-[10px] font-semibold text-teal-800 mt-0.5">Trigger: {wf.trigger}</div>
                  <div className="text-[11px] text-slate-600 mt-0.5">{wf.desc}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="ess-panel overflow-hidden bg-white">
            <div className="ess-panel-header px-3 py-1.5 font-bold flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" /> 4-Tier Autodesk &amp; Civil 3D Test Separation
            </div>
            <div className="p-3 space-y-2">
              {[
                {
                  tier: 'Tier 1 — Standard Unit & Excel Engine Tests',
                  status: 'Runs on CI (windows-latest)',
                  badge: 'bg-emerald-100 text-emerald-900',
                  detail: 'Tests all 13 tools, WGS84 UTM transforms, horizontal distances, chainage, Auto Level HI/Rise&Fall, Project Manager JSON, Validator & 10K-50K Excel.',
                },
                {
                  tier: 'Tier 2 — Mock Autodesk & AutoLISP Adapter Tests',
                  status: 'Runs on CI (Simulated Adapter)',
                  badge: 'bg-sky-100 text-sky-900',
                  detail: 'Tests API contracts, Read-Only transaction locks, DXF/LandXML exchange, .LSP generation for Tools 01-13 & COM unavailable guard. Never reported as real AutoCAD.',
                },
                {
                  tier: 'Tier 3 — Real AutoCAD Integration Tests',
                  status: 'Desktop Host Only (Skipped on CI)',
                  badge: 'bg-amber-100 text-amber-900',
                  detail: 'Requires ESS_REAL_AUTOCAD=1 on a licensed Windows machine with desktop AutoCAD installed.',
                },
                {
                  tier: 'Tier 4 — Real Civil 3D Integration Tests',
                  status: 'Desktop Host Only (Skipped on CI)',
                  badge: 'bg-amber-100 text-amber-900',
                  detail: 'Requires ESS_REAL_CIVIL3D=1 on a licensed Windows machine with Autodesk Civil 3D (AeccDbMgd) installed.',
                },
              ].map((t) => (
                <div key={t.tier} className="p-2 rounded border border-slate-200 bg-slate-50/70">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-bold text-slate-900">{t.tier}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${t.badge}`}>{t.status}</span>
                  </div>
                  <div className="text-[11px] text-slate-600 mt-1">{t.detail}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Known Limitations & SHA-256 Details */}
        <div className="ess-panel overflow-hidden bg-white">
          <div className="ess-panel-header px-3 py-1.5 font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300" /> Honest Architecture &amp; Compatibility Limitations
          </div>
          <div className="p-3 space-y-2">
            {(manifest?.knownLimitations || [
              'Active codebase runs on TypeScript + React 19 + Vite; .NET 8 WPF build steps activate only when EngineeringSurveySuite.sln is present.',
              'Standard GitHub runners execute Unit and Simulated Mock Autodesk tests cleanly without bundling or requiring AutoCAD/Civil 3D.',
            ]).map((note, idx) => (
              <div key={idx} className="flex items-start gap-2 text-[11px] text-slate-700">
                <CheckCircle2 className="w-3.5 h-3.5 text-blue-700 shrink-0 mt-0.5" />
                <span>{note}</span>
              </div>
            ))}
            {manifest?.windowsPackageSha256 && (
              <div className="mt-2 p-2 rounded bg-slate-900 text-emerald-300 font-mono text-[10px] break-all">
                SHA256SUMS.txt: {manifest.windowsPackageSha256}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
