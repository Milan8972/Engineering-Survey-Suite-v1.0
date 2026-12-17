import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const androidAssetsWww = path.join(root, 'android', 'app', 'src', 'main', 'assets', 'www');

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('[android:bundle] FAIL: dist/index.html not found. Run "npm run build" before "npm run android:bundle".');
  process.exit(1);
}

fs.rmSync(androidAssetsWww, { recursive: true, force: true });
fs.mkdirSync(androidAssetsWww, { recursive: true });
fs.cpSync(distDir, androidAssetsWww, { recursive: true, force: true });

let fileCount = 0;
let totalBytes = 0;
function countTree(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      countTree(full);
    } else {
      fileCount += 1;
      totalBytes += fs.statSync(full).size;
    }
  }
}
countTree(androidAssetsWww);

const kb = (totalBytes / 1024).toFixed(1);
console.log(`[android:bundle] PASS: Staged ${fileCount} web assets (${kb} KB) into android/app/src/main/assets/www/`);
