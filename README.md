# Engineering Survey Suite v1.0.0

**Tagline:** `AutoCAD | Survey | GIS | Road | Excel Tools`

Engineering Survey Suite is an integrated engineering application providing **13 specialized survey, CAD, GIS, levelling, project management, and QC validation tools**, backed by three central shared engines (**Central Autodesk Integration Manager**, **Central AutoLISP `.LSP` Engine**, and **Central Microsoft Excel `.XLSX` Studio**).

---

## Core Modules (Strictly 13 Numbered Tools)

| # | Tool Name | Purpose |
|---|---|---|
| **01** | AutoCAD Text Plotter | Plot point labels & elevations from Excel/CSV/manual data to `.SCR` & CAD workspace |
| **02** | AutoCAD Polyline Creator | Create open/closed polylines with vertex points & labels |
| **03** | Coordinate Distance Calculator | Horizontal distances (`sqrt(ΔE² + ΔN²)`), chain sums, and polygon area |
| **04** | Coordinate Converter | WGS84 UTM (Zones 1–60 N/S) ↔ Latitude/Longitude (Decimal Degrees & DMS) |
| **05** | KML / KMZ Converter & Generator | Google Earth KML 2.2 & compressed `.kmz` archive import/export |
| **06** | AutoCAD Chainage Generator | Stationing (`0+000.000`), ticks, and alignment labels |
| **07** | Automatic Line Dimensioning | Offset length dimensions along straight `LINE` entities |
| **08** | Selected Polyline Coordinates to Excel | Extract vertices, Z elevations, and segment lengths |
| **09** | Custom Line Patterns Along Polyline | Zigzag, Circle/Square Markers, `GAS`, `HV`, and perpendicular ticks |
| **10** | Layer-Wise Coordinate Export to Excel | Group drawing coordinates by AutoCAD layer + Layer Summary |
| **11** | Auto Level Fly Levelling & Adjustment | Conventional optical levelling (HI & Rise/Fall), 3 arithmetic checks, closure & adjustments |
| **12** | Project Manager | Engineering project tracking, folder hierarchy (`01_Input`–`05_Backup`), JSON recovery |
| **13** | Survey Data Validator | Field QC audit (duplicates, missing XY, elevation jumps, CRS warnings, clean handoff) |

### Central Shared Engines (Non-Numbered)
- **Central Autodesk Integration Manager:** CAD/DXF workspace, Civil 3D COGO/Alignment/TIN store, LandXML 1.2 exchange, Read-Only transaction lock, and 4-tier test separation.
- **Central AutoLISP (`.LSP`) Integration Manager:** Reusable common & tool-specific `.LSP` routine generator, balanced-parenthesis validator, trust confirmation guard, and command conflict detector.
- **Central Microsoft Excel Engine & Studio (`Alt + X`):** Office-independent OOXML `.xlsx` generator/parser, 32+ evaluated formulas + honest `Excel-Deferred` marker, Conditional Formatting, Data Validation, Excel Tables, Charts, Pivot-ready summaries, Named Ranges, Hyperlinks, Print/Page Setup, Sheet/Workbook protection XML, 17 engineering templates, virtualized grid, and 10,000–50,000 row benchmark/auto-split export.

---

## System Requirements & Runtime Architecture

- **Current Repository Runtime:** Cross-platform TypeScript + React 19 + Vite web application (runs in Chrome, Edge, Firefox, or packaged Windows x64 portable bundle).
- **Supported Windows Versions (Portable / Desktop Reference):** Windows 10 (64-bit 21H2+) and Windows 11 (64-bit).
- **Node.js / Build Tooling:** Node.js `>= 20.x` (tested on Node 22 LTS on `windows-latest` & Linux), `npm`.
- **Desktop WPF `.NET 8` / ClosedXML 0.104.2 Port Reference:** See [`docs/WPF_DOTNET8_PORTING_AND_CI_GUIDE.md`](docs/WPF_DOTNET8_PORTING_AND_CI_GUIDE.md) for the `.sln`/`.csproj` desktop C# publish instructions.

---

## Quick Start (Local Development & Verification)

```bash
# 1. Install dependencies
npm ci

# 2. Run repository structure & version synchronization check
npm run verify:repo

# 3. Run Autodesk & AutoLISP compatibility verification
npm run verify:autodesk

# 4. Run TypeScript typecheck & Vite production build
npm run lint
npm run build

# 5. Run full automated test suite (Unit + 10K/25K/50K Excel + Mock Autodesk/AutoLISP)
npm test

# 6. Generate real Build Status JSON & package Windows x64 portable ZIP + SHA-256
npm run build:status
npm run package:win64

# 7. Launch development server on http://localhost:3000
npm run dev
```

---

## Documentation Index

- [User Manual](docs/USER_MANUAL.md)
- [Developer & Build Guide](docs/DEVELOPER_GUIDE.md)
- [Autodesk & Civil 3D Compatibility Matrix](docs/AUTODESK_COMPATIBILITY_MATRIX.md)
- [Microsoft Excel Integration Guide](docs/EXCEL_FUNCTIONALITY_GUIDE.md)
- [Branch Protection & Security Guide](docs/BRANCH_AND_SECURITY_GUIDE.md)
- [.NET 8 WPF & ClosedXML Porting Guide](docs/WPF_DOTNET8_PORTING_AND_CI_GUIDE.md)
- [Changelog](CHANGELOG.md)
