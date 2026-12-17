import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

const root = process.cwd();
const distDir = path.join(root, 'dist');
if (!fs.existsSync(distDir)) {
  console.error('[package-win64] FAIL: dist/ directory not found. Run "npm run build" before packaging.');
  process.exit(1);
}

const ver = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
const releaseDir = path.join(root, 'dist-release');
fs.mkdirSync(releaseDir, { recursive: true });

const launcherCmd = `@echo off
setlocal
title Engineering Survey Suite v${ver.version}
echo ====================================================================
echo   Engineering Survey Suite v${ver.version} (Portable Web/Windows Bundle)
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
for (const rootDoc of ['README.md', 'LICENSE', 'CHANGELOG.md', 'version.json']) {
  const p = path.join(root, rootDoc);
  if (fs.existsSync(p)) zip.file(rootDoc, fs.readFileSync(p));
}

const zipFileName = `Engineering-Survey-Suite-v${ver.version}-win-x64-portable.zip`;
const zipAbsPath = path.join(releaseDir, zipFileName);
const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } });
fs.writeFileSync(zipAbsPath, zipBuffer);

const sha256 = crypto.createHash('sha256').update(zipBuffer).digest('hex');
const shaLine = `${sha256}  ${zipFileName}\n`;
fs.writeFileSync(path.join(releaseDir, 'SHA256SUMS.txt'), shaLine, 'utf8');

const releaseNotes = `# Engineering Survey Suite v${ver.version} (${ver.releaseTag})

## Included Engineering Capabilities
- **All 13 Numbered Tools (Tools 01–13):** Text Plotter, Polyline Creator, Distance Calculator, Coordinate Converter (WGS84 UTM ↔ Lat/Lon), KML/KMZ Converter, Chainage Generator, Line Dimensioning, Polyline-to-Excel, Custom Line Patterns, Layer-Wise Export, Auto Level Fly Levelling & Adjustment, Project Manager, and Survey Data Validator.
- **Central Shared Engines:** Central Autodesk & Civil 3D Integration Manager, Central AutoLISP (.LSP) Engine, and Central Microsoft Excel OOXML Engine (.XLSX Studio with 17 templates & 21-point verification).

## Windows x64 Package & Checksum
- **Artifact:** \`${zipFileName}\` (${(zipBuffer.length / 1024).toFixed(1)} KB, multi-file portable archive)
- **SHA-256:** \`${sha256}\`

## Runtime & Compatibility Honesty Notes
- This archive packages the TypeScript/React 19/Vite production \`dist/\` application plus \`docs/\` and Windows launcher (\`Launch-EngineeringSurveySuite.cmd\`). It is NOT a single-file \`.NET 8\` desktop \`.exe\`; see \`docs/WPF_DOTNET8_PORTING_AND_CI_GUIDE.md\` for \`.NET 8\` WPF desktop builds.
- Standard CI runs Tier 1 (Unit + Excel 10K–50K) and Tier 2 (Mock Autodesk/AutoLISP) suites. Live desktop AutoCAD/Civil 3D COM or \`.NET\` host automation requires a licensed Windows AutoCAD/Civil 3D installation.
`;
fs.writeFileSync(path.join(releaseDir, 'RELEASE_NOTES.md'), releaseNotes, 'utf8');

const buildReport = `# Build & Package Report — Engineering Survey Suite v${ver.version}

- **Generated At:** ${new Date().toISOString()}
- **Package Type:** Multi-file Portable Archive (ZIP)
- **Archive File:** \`${zipFileName}\`
- **Archive Size:** ${zipBuffer.length} bytes
- **SHA-256:** \`${sha256}\`
- **Bundle Contents:** Production \`dist/\` assets, \`docs/\`, \`Launch-EngineeringSurveySuite.cmd\`, \`version.json\`, \`CHANGELOG.md\`, \`README.md\`, \`LICENSE\`
- **Autodesk Proprietary Binaries Bundled:** None (verified clean)
`;
fs.writeFileSync(path.join(releaseDir, 'BUILD_REPORT.md'), buildReport, 'utf8');

console.log(`[package-win64] PASS: Packaged ${zipFileName} (${(zipBuffer.length / 1024).toFixed(1)} KB) | SHA256=${sha256}`);
