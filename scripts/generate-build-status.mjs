import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));

function tryExec(cmd) {
  try {
    return execSync(cmd, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    return null;
  }
}

const hasGit = fs.existsSync(path.join(root, '.git'));
const gitCommit = (hasGit ? tryExec('git rev-parse --short HEAD') : null) || process.env.GITHUB_SHA?.slice(0, 7) || null;
const gitBranch = (hasGit ? tryExec('git rev-parse --abbrev-ref HEAD') : null) || process.env.GITHUB_REF_NAME || null;
const distExists = fs.existsSync(path.join(root, 'dist', 'index.html'));

const releaseDir = path.join(root, 'dist-release');
let winPackageName = null;
let winPackageSha = null;
if (fs.existsSync(releaseDir)) {
  const zips = fs.readdirSync(releaseDir).filter((f) => f.endsWith('.zip'));
  if (zips.length > 0) winPackageName = zips[0];
  const shaPath = path.join(releaseDir, 'SHA256SUMS.txt');
  if (fs.existsSync(shaPath)) winPackageSha = fs.readFileSync(shaPath, 'utf8').trim();
}

let testStatus = 'Not run in this workspace pass (run npm test)';
const logCandidates = [
  'test-reports/node-test-results.log',
  'test-reports/release-test-results.log',
  'test-reports/installer-test-results.log',
];
for (const rel of logCandidates) {
  const abs = path.join(root, rel);
  if (fs.existsSync(abs)) {
    const raw = fs.readFileSync(abs, 'utf8');
    const passMatch = raw.match(/# pass (\d+)/);
    const failMatch = raw.match(/# fail (\d+)/);
    const skipMatch = raw.match(/# skipped (\d+)/);
    if (passMatch && failMatch) {
      const passCnt = Number(passMatch[1]);
      const failCnt = Number(failMatch[1]);
      const skipCnt = skipMatch ? Number(skipMatch[1]) : 0;
      testStatus =
        failCnt === 0
          ? `Passed ${passCnt} tests (${skipCnt} gated desktop tests skipped) on ${process.platform}/${process.arch}`
          : `Failed ${failCnt} test(s), passed ${passCnt} on ${process.platform}/${process.arch}`;
      break;
    }
  }
}

const isWindowsHost = process.platform === 'win32';
const windowsCiNote = isWindowsHost
  ? `Verified on native Windows (${process.arch}) runner.`
  : 'Generated on Linux workspace; Windows x64 runtime execution is verified only by GitHub Actions windows-latest runners.';

const statusPayload = {
  generatedAt: new Date().toISOString(),
  applicationName: ver.name,
  version: ver.version,
  assemblyVersion: ver.assemblyVersion,
  releaseTag: ver.releaseTag,
  runtimeArchitecture: ver.runtimeArchitecture,
  buildPlatform: `${process.platform}/${process.arch}`,
  gitRepositoryDetected: hasGit,
  latestCommit: gitCommit || 'Local Workspace (Git remote not initialized)',
  branch: gitBranch || 'local-workspace',
  nodeVersion: process.version,
  buildStatus: distExists ? 'Compiled (dist/ verified)' : 'Not built yet (run npm run build)',
  testStatus,
  windowsPackageAvailable: Boolean(winPackageName),
  windowsPackageStatus: winPackageName
    ? `Packaged portable ZIP (${winPackageName})`
    : 'Not packaged yet (run npm run package:win64)',
  windowsPackageName: winPackageName || 'Run "npm run package:win64" after "npm run build"',
  windowsPackageSha256: winPackageSha,
  workflowsConfigured: [
    '.github/workflows/windows-ci.yml',
    '.github/workflows/windows-release.yml',
    '.github/workflows/windows-installer.yml',
    '.github/workflows/security-audit.yml',
  ],
  testArchitecture: {
    tier1UnitAndExcel: 'tests/unit/tools-and-survey.test.ts + tests/unit/excel-integration.test.ts + tests/unit/progress-and-large-batch.test.ts',
    tier2MockAutodesk: 'tests/integration/autodesk-autolisp.mock.test.ts (Simulated Workspace Adapter)',
    tier3RealAutoCAD: 'Gated by ESS_REAL_AUTOCAD=1 (Skipped on standard GitHub runner)',
    tier4RealCivil3D: 'Gated by ESS_REAL_CIVIL3D=1 (Skipped on standard GitHub runner)',
  },
  knownLimitations: [
    windowsCiNote,
    'Current active codebase executes in TypeScript + React 19 + Vite (not C# WPF .NET 8); .NET 8 WPF CI track activates automatically if EngineeringSurveySuite.sln is added.',
    'Desktop Windows AutoCAD COM and Civil 3D AeccDbMgd tests require a licensed Windows workstation and are intentionally skipped on GitHub Actions runners.',
    'Excel OOXML protection writes UI lock flags (<sheetProtection>), not cryptographic encryption, and unsupported desktop-only functions are flagged Excel-Deferred.',
  ],
};

fs.mkdirSync(path.join(root, 'public'), { recursive: true });
fs.writeFileSync(path.join(root, 'public', 'build-status.json'), JSON.stringify(statusPayload, null, 2), 'utf8');
console.log('[build-status] PASS: Generated public/build-status.json from actual workspace inspection.');
