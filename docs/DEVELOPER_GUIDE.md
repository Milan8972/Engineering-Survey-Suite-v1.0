# Developer & Build Guide

## 1. Repository Layout (Adapted to Active TypeScript/Vite Workspace)
- `.github/workflows/` — `windows-ci.yml`, `windows-release.yml`, `windows-installer.yml`, `security-audit.yml`
- `src/components/tools/` — Exact 13 numbered tool modules (`Tool01TextPlotter` through `Tool13SurveyValidator`)
- `src/components/central/` — `AutodeskIntegrationStatusView`, `AutoLispManagerView`, `ExcelWorkspaceView`, `CentralImportExportView`, `BuildStatusDashboardView`
- `src/services/autodesk/` — Central Autodesk & Civil 3D services + CRS/Units + Transaction/Logging
- `src/services/autolisp/` — Central `.LSP` generation, syntax validation, safe load/execution, error handling
- `src/services/excel/` — Central OOXML `.xlsx` engine (19 services, 17 templates, 21-point verification suite)
- `tests/` — Automated Node/TSX unit & mock integration suites
- `scripts/` — Structure validation, Autodesk compatibility audit, build status generator, Windows x64 packager
- `installers/` — Inno Setup (`.iss`) and WiX (`.wxs`) installer definitions

## 2. Build & Verification Commands
```bash
npm ci
npm run verify:repo       # Checks 13 tools, Excel/Autodesk/AutoLISP core files, and version sync
npm run verify:autodesk   # Audits Autodesk adapters, AutoLISP registry, and confirms CI isolation
npm run lint              # Runs tsc --noEmit
npm run build             # Builds optimized production assets into dist/
npm test                  # Runs all unit + Excel 10K/25K/50K + mock Autodesk/AutoLISP tests
npm run build:status      # Generates public/build-status.json from actual run outputs
npm run package:win64     # Creates Windows x64 ZIP package + SHA256SUMS.txt in dist-release/
```

## 3. Versioning Synchronization Rules
All releases follow Semantic Versioning (`MAJOR.MINOR.PATCH`). Update these files together before tagging `vMAJOR.MINOR.PATCH`:
1. `version.json` (`version`, `assemblyVersion`, `fileVersion`, `releaseTag`)
2. `package.json` (`version`)
3. `CHANGELOG.md` (top release heading `## [MAJOR.MINOR.PATCH]`)

`scripts/verify-repo-structure.mjs` fails CI if any of these drift out of sync.

## 4. Failure Triage Policy
When a build or test fails in CI:
1. Inspect the workflow step summary and uploaded `test-reports/` artifact.
2. Identify the exact failing module, test case ID, and stack trace.
3. Fix the root cause cleanly without deleting working features or forcing tests to pass artificially.
4. Release workflows block automatically whenever `lint`, `build`, or `test` returns non-zero.
