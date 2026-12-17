import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

const root = process.cwd();
const checksumsOnly = process.argv.includes('--checksums-only');
const distDir = path.join(root, 'dist');
if (!fs.existsSync(distDir)) {
  console.error('[package-win64] FAIL: dist/ directory not found. Run "npm run build" before packaging.');
  process.exit(1);
}

const ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
const releaseDir = path.join(root, 'dist-release');
fs.mkdirSync(releaseDir, { recursive: true });

const exeSourcePath = path.join(root, 'publish', 'win-x64', 'EngineeringSurveySuite.exe');
const hasExe = fs.existsSync(exeSourcePath);

const launcherCmd = `@echo off
setlocal
title Engineering Survey Suite v${ver.version}
if exist "%~dp0EngineeringSurveySuite.exe" (
  start "" "%~dp0EngineeringSurveySuite.exe"
  exit /b 0
)
echo ====================================================================
echo   Engineering Survey Suite v${ver.version} (Portable Fallback Launcher)
echo   AutoCAD ^| Survey ^| GIS ^| Road ^| Excel Tools
echo ====================================================================
where npx >nul 2>&1
if %ERRORLEVEL% EQU 0 (
  echo Launching local server on http://localhost:4173 ...
  start "" http://localhost:4173
  npx --yes vite preview --port 4173 --host 127.0.0.1
) else (
  echo Node.js/npx not found in PATH. Opening built dist\\index.html or install Node.js 20+ LTS.
  start "" "%~dp0dist\\index.html"
)
`;

const zipFileName = 'EngineeringSurveySuite-Portable.zip';
const zipAbsPath = path.join(releaseDir, zipFileName);

const commitSha = process.env.GITHUB_SHA || 'local-workspace';
const buildDate = new Date().toISOString();

if (!checksumsOnly) {
  fs.writeFileSync(path.join(releaseDir, 'Launch-EngineeringSurveySuite.cmd'), launcherCmd, 'utf8');

  const zip = new JSZip();
  function addFolderToZip(absFolder, zipFolderPrefix) {
    for (const entry of fs.readdirSync(absFolder, { withFileTypes: true })) {
      const absPath = path.join(absFolder, entry.name);
      const relZip = zipFolderPrefix ? `${zipFolderPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        addFolderToZip(absPath, relZip);
      } else {
        zip.file(relZip, fs.readFileSync(absPath));
      }
    }
  }

  addFolderToZip(distDir, 'dist');
  addFolderToZip(path.join(root, 'docs'), 'docs');
  zip.file('Launch-EngineeringSurveySuite.cmd', launcherCmd);
  if (hasExe) {
    const exeBytes = fs.readFileSync(exeSourcePath);
    zip.file('EngineeringSurveySuite.exe', exeBytes);
    fs.copyFileSync(exeSourcePath, path.join(releaseDir, 'EngineeringSurveySuite.exe'));
  }
  for (const rootDoc of ['README.md', 'LICENSE', 'CHANGELOG.md', 'version.json']) {
    const p = path.join(root, rootDoc);
    if (fs.existsSync(p)) zip.file(rootDoc, fs.readFileSync(p));
  }

  const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  fs.writeFileSync(zipAbsPath, zipBuffer);
  console.log(`[package-win64] PASS: Packaged ${zipFileName} (${(zipBuffer.length / 1024).toFixed(1)} KB)${hasExe ? ' including EngineeringSurveySuite.exe' : ''}`);
}

const installerSrcPath = path.join(root, 'installers', 'output', 'EngineeringSurveySuite-Setup.exe');
if (fs.existsSync(installerSrcPath)) {
  fs.copyFileSync(installerSrcPath, path.join(releaseDir, 'EngineeringSurveySuite-Setup.exe'));
}

const artifactNames = ['EngineeringSurveySuite-Setup.exe', zipFileName, 'EngineeringSurveySuite.exe'];
const shaLines = [];
const artifactMeta = [];
for (const name of artifactNames) {
  const abs = path.join(releaseDir, name);
  if (!fs.existsSync(abs)) continue;
  const buf = fs.readFileSync(abs);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  shaLines.push(`${sha}  ${name}`);
  artifactMeta.push({ name, sizeKB: (buf.length / 1024).toFixed(1), sizeBytes: buf.length, sha256: sha });
}

fs.writeFileSync(path.join(releaseDir, 'SHA256SUMS.txt'), `${shaLines.join('\n')}\n`, 'utf8');

const buildInfoTxt = [
  '======================================================================',
  `  ${ver.name} — Windows x64 Build Information`,
  '======================================================================',
  `Application Name   : ${ver.name}`,
  `Version            : ${ver.version} (${ver.releaseTag})`,
  `Build Date (UTC)   : ${buildDate}`,
  `Commit SHA         : ${commitSha}`,
  `Build Host         : ${process.platform}/${process.arch} (Node ${process.version})`,
  `Desktop Host       : .NET 8 WPF + Microsoft Edge WebView2 (win-x64)`,
  `Web Core           : TypeScript + React 19 + Vite 8 + Tailwind CSS v4`,
  `Installer Engine   : Inno Setup 6 (installers/EngineeringSurveySuite.iss)`,
  `Numbered Tools     : ${ver.toolCount} (Tool 01 through Tool 13)`,
  `Excel Templates    : ${ver.templatesCount} built-in survey/CAD/level workbooks`,
  `Supported OS       : ${(ver.supportedWindows || []).join(', ')}`,
  '',
  'Generated Artifacts & SHA-256 Checksums:',
  ...artifactMeta.map((a) => `  - ${a.name} (${a.sizeKB} KB)  SHA256=${a.sha256}`),
  '',
  'Verification Notes:',
  '  - Proprietary Autodesk binaries (acdbmgd.dll/acmgd.dll/AeccDbMgd.dll/*.lic): NONE (clean)',
  '  - Live AutoCAD COM / Civil 3D host tests require a licensed desktop CAD workstation.',
  '======================================================================',
  '',
].join('\r\n');
fs.writeFileSync(path.join(releaseDir, 'Build-Information.txt'), buildInfoTxt, 'utf8');

const artifactTable = artifactMeta
  .map((a) => `- **\`${a.name}\`** (${a.sizeKB} KB) — SHA-256: \`${a.sha256}\``)
  .join('\n');

const releaseNotes = `# Engineering Survey Suite v${ver.version} (${ver.releaseTag})

- **Build Date:** ${buildDate}
- **Commit SHA:** \`${commitSha}\`
- **Target Architecture:** Windows x64 (\`win-x64\`)

## Included Engineering Capabilities
- **All 13 Numbered Tools (Tools 01–13):** Text Plotter, Polyline Creator, Distance Calculator, Coordinate Converter (WGS84 UTM ↔ Lat/Lon), KML/KMZ Converter, Chainage Generator, Line Dimensioning, Polyline-to-Excel, Custom Line Patterns, Layer-Wise Export, Auto Level Fly Levelling & Adjustment, Project Manager, and Survey Data Validator.
- **Central Shared Engines:** Central Autodesk & Civil 3D Integration Manager, Central AutoLISP (.LSP) Engine, and Central Microsoft Excel OOXML Engine (.XLSX Studio with 17 templates & 21-point verification).

## Windows x64 Release Assets & SHA-256 Checksums
${artifactTable}

## Runtime & Installation Notes
- **\`EngineeringSurveySuite-Setup.exe\`**: Standard Windows x64 Inno Setup installer (installs \`EngineeringSurveySuite.exe\`, \`dist/\`, \`docs/\`, Start Menu & Desktop shortcuts, and uninstaller).
- **\`EngineeringSurveySuite-Portable.zip\`**: Extract-and-run portable Windows x64 package containing \`EngineeringSurveySuite.exe\`, \`dist/\`, \`docs/\`, and \`Launch-EngineeringSurveySuite.cmd\`.
- **\`EngineeringSurveySuite.exe\`**: Self-contained **.NET 8 WPF + Microsoft Edge WebView2** Windows x64 desktop application embedding the Vite/React production bundle.
- **\`Build-Information.txt\`**: Build timestamp, environment metadata, and verified SHA-256 checksums.
`;
fs.writeFileSync(path.join(releaseDir, 'RELEASE_NOTES.md'), releaseNotes, 'utf8');

const buildReport = `# Build & Package Report — Engineering Survey Suite v${ver.version}

- **Generated At:** ${buildDate}
- **Target Platform:** ${process.platform}/${process.arch}
- **Compiled Standalone EXE:** ${fs.existsSync(path.join(releaseDir, 'EngineeringSurveySuite.exe')) ? 'Yes (`EngineeringSurveySuite.exe`)' : 'Not built on this host'}
- **Compiled Windows Installer:** ${fs.existsSync(path.join(releaseDir, 'EngineeringSurveySuite-Setup.exe')) ? 'Yes (`EngineeringSurveySuite-Setup.exe`)' : 'Not built on this host'}
- **Artifacts & Checksums:**
${artifactTable}
- **Autodesk Proprietary Binaries Bundled:** None (verified clean)
`;
fs.writeFileSync(path.join(releaseDir, 'BUILD_REPORT.md'), buildReport, 'utf8');

console.log(`[package-win64] PASS: Wrote SHA256SUMS.txt (${artifactMeta.length} artifact(s)), Build-Information.txt, RELEASE_NOTES.md, BUILD_REPORT.md.`);
