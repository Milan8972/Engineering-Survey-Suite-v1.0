import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const fail = (msg) => {
  console.error(`[verify-repo] FAIL: ${msg}`);
  process.exit(1);
};

const requiredFiles = [
  'package.json',
  'version.json',
  'README.md',
  'LICENSE',
  'CHANGELOG.md',
  '.gitignore',
  '.github/workflows/android-build.yml',
  '.github/workflows/windows-ci.yml',
  '.github/workflows/windows-release.yml',
  '.github/workflows/windows-installer.yml',
  '.github/workflows/security-audit.yml',
  '.github/PULL_REQUEST_TEMPLATE.md',
  'android/app/build.gradle.kts',
  'android/app/src/main/AndroidManifest.xml',
  'desktop/EngineeringSurveySuite.csproj',
  'docs/USER_MANUAL.md',
  'docs/DEVELOPER_GUIDE.md',
  'docs/AUTODESK_COMPATIBILITY_MATRIX.md',
  'docs/EXCEL_FUNCTIONALITY_GUIDE.md',
  'installers/EngineeringSurveySuite.iss',
  'installers/EngineeringSurveySuite.wxs',
  'src/services/autodesk/AutodeskIntegrationManager.ts',
  'src/services/excel/ExcelIntegrationManager.ts',
  'src/data/toolsCatalog.ts',
];

for (const rel of requiredFiles) {
  if (!fs.existsSync(path.join(root, rel))) {
    fail(`Missing required file: ${rel}`);
  }
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const verManifest = JSON.parse(fs.readFileSync(path.join(root, 'version.json'), 'utf8'));
const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');

if (pkg.version !== verManifest.version) {
  fail(`Version mismatch: package.json (${pkg.version}) !== version.json (${verManifest.version})`);
}
if (!changelog.includes(`## [${verManifest.version}]`)) {
  fail(`CHANGELOG.md missing heading for version ## [${verManifest.version}]`);
}

const catalogSrc = fs.readFileSync(path.join(root, 'src/data/toolsCatalog.ts'), 'utf8');
const toolIds = [...catalogSrc.matchAll(/id:\s*'(tool-\d{2})'/g)].map((m) => m[1]);
if (
  toolIds.length !== 10 ||
  toolIds.includes('tool-11') ||
  toolIds.includes('tool-12') ||
  toolIds.includes('tool-13') ||
  toolIds.includes('tool-14')
) {
  fail(`Expected strictly 10 numbered tools (tool-01..tool-10); found: ${toolIds.join(', ')}`);
}

console.log(`[verify-repo] PASS: Verified ${requiredFiles.length} core files, version ${verManifest.version} synchronized across package.json/version.json/CHANGELOG.md, and ${toolIds.length} numbered tools.`);
