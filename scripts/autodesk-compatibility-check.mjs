import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const requiredModules = [
  'src/services/autodesk/AutodeskIntegrationManager.ts',
  'src/services/autodesk/AutoCADServices.ts',
  'src/services/autodesk/Civil3DServices.ts',
  'src/services/autodesk/CoordinateAndUnitServices.ts',
  'src/services/autodesk/AutodeskTransactionService.ts',
  'src/services/autodesk/AutodeskLoggingService.ts',
  'src/services/autolisp/AutoLispIntegrationManager.ts',
  'src/services/autolisp/AutoLispGeneratorService.ts',
  'src/services/autolisp/AutoLispExecutionService.ts',
  'src/services/autolisp/AutoLispTemplateManager.ts',
];

for (const rel of requiredModules) {
  if (!fs.existsSync(path.join(root, rel))) {
    console.error(`[verify-autodesk] FAIL: Missing adapter module ${rel}`);
    process.exit(1);
  }
}

// Verify no proprietary Autodesk binaries or license files exist in repo
const forbiddenNames = new Set(['acdbmgd.dll', 'acmgd.dll', 'aeccdbmgd.dll', 'accoremgd.dll']);
const hits = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', '.git', 'dist', 'dist-release'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (forbiddenNames.has(entry.name.toLowerCase()) || entry.name.toLowerCase().endsWith('.lic')) {
      hits.push(full);
    }
  }
}
walk(root);

if (hits.length > 0) {
  console.error(`[verify-autodesk] FAIL: Proprietary Autodesk binary/license files must NOT be stored in repo: ${hits.join(', ')}`);
  process.exit(1);
}

console.log('[verify-autodesk] PASS: Central Autodesk & AutoLISP adapter modules verified. No proprietary Autodesk assemblies bundled; standard CI runner operates safely without local CAD host.');
