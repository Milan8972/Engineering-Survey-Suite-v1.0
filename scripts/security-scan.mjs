import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const skipDirs = new Set(['node_modules', '.git', 'dist', 'dist-release', 'dist-android', 'test-reports', 'installers', '.gradle', 'publish', 'bin', 'obj']);
const skipRelPrefixes = ['android/build', 'android/app/build', 'android/app/src/main/assets/www'];
const forbiddenAutodesk = new Set(['acdbmgd.dll', 'acmgd.dll', 'aeccdbmgd.dll', 'accoremgd.dll']);
const textExtRe = /\.(ts|tsx|js|mjs|cjs|cs|csproj|kt|kts|gradle|pro|properties|json|yml|yaml|md|txt|env|iss|wxs|xml|html|css)$/i;

const secretRules = [
  { name: 'PEM Private Key', re: /-----BEGIN (RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { name: 'Google / Firebase API Key', re: /AIza[0-9A-Za-z_-]{35}/ },
  { name: 'GitHub Personal Access Token', re: /(ghp_[0-9A-Za-z]{36}|gho_[0-9A-Za-z]{36}|ghu_[0-9A-Za-z]{36}|github_pat_[0-9A-Za-z_]{20,})/ },
  { name: 'AWS Access Key ID', re: /AKIA[0-9A-Z]{16}/ },
  { name: 'Slack API Token', re: /xox[baprs]-[0-9A-Za-z-]{10,}/ },
  { name: 'Firebase Admin Service Account Key', re: /"type"\s*:\s*"service_account"[\s\S]{0,500}"private_key"/ },
  { name: 'Autodesk Network License Block', re: /(?:ADSKFLEX_LICENSE_FILE|INCREMENT\s+\w+\s+adskflex)/i },
  { name: 'Hardcoded Client Secret Literal', re: /client_secret\s*[:=]\s*["'][A-Za-z0-9._~+/-]{16,}["']/i },
  { name: 'Hardcoded Bearer / Access Token', re: /access_token\s*[:=]\s*["'][A-Za-z0-9._~+/-]{20,}["']/i },
];

const findings = [];
let filesScanned = 0;

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const rel = path.relative(root, full);
    const relUnix = rel.replace(/\\/g, '/');
    if (skipRelPrefixes.some((p) => relUnix === p || relUnix.startsWith(`${p}/`))) continue;

    if (entry.isDirectory()) {
      walk(full);
      continue;
    }

    const lower = entry.name.toLowerCase();
    if (lower.startsWith('.env') && lower !== '.env.example') {
      findings.push({ file: rel, line: 0, rule: 'Tracked Secret Environment File (.env*)' });
    }
    if (lower.endsWith('.jks') || lower.endsWith('.keystore')) {
      findings.push({ file: rel, line: 0, rule: 'Committed Android Signing Keystore (.jks/.keystore)' });
    }
    if (forbiddenAutodesk.has(lower) || lower.endsWith('.lic')) {
      findings.push({ file: rel, line: 0, rule: 'Proprietary Autodesk Binary or License File' });
    }
    if (!textExtRe.test(entry.name)) continue;

    filesScanned++;
    const content = fs.readFileSync(full, 'utf8');
    // Skip regex definition files themselves if self-scanning scripts/security-scan.mjs
    if (rel.replace(/\\/g, '/') === 'scripts/security-scan.mjs') continue;

    const lines = content.split(/\r?\n/);
    for (const rule of secretRules) {
      if (rule.re.test(content)) {
        let matchedLine = 1;
        for (let i = 0; i < lines.length; i++) {
          if (rule.re.test(lines[i])) {
            matchedLine = i + 1;
            break;
          }
        }
        // IMPORTANT: Never log matched secret values — log file, line, and rule name only.
        findings.push({ file: rel, line: matchedLine, rule: rule.name });
      }
    }
  }
}

walk(root);

if (findings.length > 0) {
  console.error(`[security-scan] FAIL: Detected ${findings.length} potential security/license violation(s) across ${filesScanned} files:`);
  for (const f of findings) {
    console.error(`  - ${f.file}${f.line ? `:${f.line}` : ''} [${f.rule}]`);
  }
  process.exit(1);
}

console.log(`[security-scan] PASS: Scanned ${filesScanned} files — 0 exposed API keys, Firebase/private keys, tokens, .env files, or Autodesk licenses.`);
