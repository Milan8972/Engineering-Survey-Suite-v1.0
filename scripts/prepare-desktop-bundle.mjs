import fs from 'node:fs';
import path from 'node:path';
import { zipSync } from 'fflate';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const distIndex = path.join(distDir, 'index.html');
if (!fs.existsSync(distIndex)) {
  console.error('[desktop:bundle] FAIL: dist/index.html not found. Run "npm run build" first.');
  process.exit(1);
}

const entries = {};
let fileCount = 0;

function walk(dir, prefix) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      walk(abs, rel);
    } else {
      entries[rel] = new Uint8Array(fs.readFileSync(abs));
      fileCount++;
    }
  }
}

walk(distDir, '');
const outPath = path.join(root, 'desktop', 'dist-bundle.zip');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
const zipped = zipSync(entries, { level: 6 });
fs.writeFileSync(outPath, zipped);

console.log(`[desktop:bundle] PASS: Packed ${fileCount} files from dist/ into desktop/dist-bundle.zip (${(zipped.length / 1024).toFixed(1)} KB).`);
