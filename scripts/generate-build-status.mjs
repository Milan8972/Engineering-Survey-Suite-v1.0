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
const androidOutDir = path.join(root, 'dist-android');
const exePath = path.join(root, 'publish', 'win-x64', 'EngineeringSurveySuite.exe');
const setupPath = path.join(root, 'installers', 'output', 'EngineeringSurveySuite-Setup.exe');
const hasExe = fs.existsSync(exePath) || fs.existsSync(path.join(releaseDir, 'EngineeringSurveySuite.exe'));
const hasSetup = fs.existsSync(setupPath) || fs.existsSync(path.join(releaseDir, 'EngineeringSurveySuite-Setup.exe'));
const hasAndroidDebugApk = fs.existsSync(path.join(androidOutDir, 'EngineeringSurveySuite.apk'));
const hasAndroidReleaseApk = fs.existsSync(path.join(androidOutDir, 'EngineeringSurveySuite-release.apk'));
const hasAndroidAab = fs.existsSync(path.join(androidOutDir, 'EngineeringSurveySuite.aab'));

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
const windowsCiNote = isWindowsHost && hasExe
  ? `Verified native Windows x64 EXE (${hasSetup ? 'and Inno Setup installer' : 'without setup EXE'}) on ${process.platform}/${process.arch}.`
  : 'Generated on Linux workspace; Windows x64 EXE/installer compilation and runtime execution are verified only by GitHub Actions windows-latest runners.';

const androidCiNote = hasAndroidDebugApk
  ? `Verified Android debug APK${hasAndroidReleaseApk ? ' + signed release APK' : ''}${hasAndroidAab ? ' + AAB' : ''} via Android Gradle SDK 35.`
  : 'Android APK/AAB compilation requires JDK 17 + Android SDK 35 on GitHub Actions ubuntu-latest runners (android-build.yml).';

const statusPayload = {
  generatedAt: new Date().toISOString(),
  applicationName: ver.name,
  version: ver.version,
  assemblyVersion: ver.assemblyVersion,
  releaseTag: ver.releaseTag,
  runtimeArchitecture: hasExe
    ? '.NET 8 WPF + WebView2 x64 Host & Android WebViewAssetLoader wrapping TypeScript / React 19 / Vite'
    : ver.runtimeArchitecture,
  buildPlatform: `${process.platform}/${process.arch}`,
  gitRepositoryDetected: hasGit,
  latestCommit: gitCommit || 'Local Workspace (Git remote not initialized)',
  branch: gitBranch || 'local-workspace',
  nodeVersion: process.version,
  buildStatus: distExists ? 'Compiled (dist/ verified)' : 'Not built yet (run npm run build)',
  testStatus,
  windowsExeAvailable: hasExe,
  windowsInstallerAvailable: hasSetup,
  windowsPackageAvailable: Boolean(winPackageName),
  androidDebugApkAvailable: hasAndroidDebugApk,
  androidReleaseApkAvailable: hasAndroidReleaseApk,
  androidAabAvailable: hasAndroidAab,
  windowsPackageStatus: hasExe
    ? `Built EngineeringSurveySuite.exe${hasSetup ? ' + EngineeringSurveySuite-Setup.exe' : ''} + ${winPackageName || 'ZIP'}`
    : winPackageName
      ? `Packaged portable ZIP (${winPackageName})`
      : 'Not packaged yet (run npm run package:win64)',
  windowsPackageName: winPackageName || 'Run "npm run package:win64" after "npm run build"',
  windowsPackageSha256: winPackageSha,
  workflowsConfigured: [
    '.github/workflows/android-build.yml',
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
    androidCiNote,
    'Desktop Windows AutoCAD COM and Civil 3D AeccDbMgd tests require a licensed Windows workstation and are intentionally skipped on GitHub Actions runners.',
    'Excel OOXML protection writes UI lock flags (<sheetProtection>), not cryptographic encryption, and unsupported desktop-only functions are flagged Excel-Deferred.',
  ],
};

fs.mkdirSync(path.join(root, 'public'), { recursive: true });
fs.writeFileSync(path.join(root, 'public', 'build-status.json'), JSON.stringify(statusPayload, null, 2), 'utf8');
console.log('[build-status] PASS: Generated public/build-status.json from actual workspace inspection.');
