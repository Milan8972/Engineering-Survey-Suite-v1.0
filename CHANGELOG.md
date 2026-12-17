# Changelog

All notable changes to **Engineering Survey Suite** are documented in this file.
This project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-16

### Added
- **13 Core Engineering & Surveying Tools (Tools 01–13):**
  - Tool 01: AutoCAD Text Plotter (Excel/CSV & manual plot to `.SCR` / DXF workspace)
  - Tool 02: AutoCAD Polyline Creator (2D/3D vertices, closed polylines, vertex labels)
  - Tool 03: Coordinate Distance Calculator (strict horizontal distance `sqrt(dE^2 + dN^2)`, multi-point chains, polygon Shoelace area)
  - Tool 04: Coordinate Converter (WGS84 UTM Zones 1–60 N/S <-> Geographic Lat/Lon DD & DMS)
  - Tool 05: KML / KMZ Converter & Generator (KML 2.2 XML & ZIP-compressed KMZ round-trip)
  - Tool 06: AutoCAD Chainage Generator (`0+000.000` stationing, perpendicular ticks & `.SCR`)
  - Tool 07: Automatic Line Dimensioning (straight LINE offset dimensions & labels)
  - Tool 08: Selected Polyline Coordinates to Excel (vertex extraction + segment lengths)
  - Tool 09: Custom Line Patterns Along Polyline (Zigzag, Circle Markers, Square Markers, GAS, HV, Ticks)
  - Tool 10: Layer-Wise Coordinate Export to Excel (Layer Summary + per-layer sheets)
  - Tool 11: Auto Level Fly Levelling Calculation & Adjustment (HI & Rise/Fall methods, 3/3 arithmetic checks, closure tolerances, Equal/Proportional adjustments)
  - Tool 12: Project Manager (project lifecycle, folder hierarchy `01_Input`–`05_Backup`, JSON schema validation & recovery, file inventory)
  - Tool 13: Survey Data Validator (QC checks for duplicate IDs/coords, elevation bounds, CRS conflicts, tracked correction audit log, clean dataset handoff)
- **Central Shared Engines:**
  - **Central Autodesk & Civil 3D Integration Manager:** CAD/DXF workspace serialization, COGO/Alignment/TIN queries, Read-Only edit lock, API adapter isolation.
  - **Central AutoLISP (`.LSP`) Integration Engine:** Generator, syntax checker, safe trust load guard, command conflict checker, data exchange, execution logging.
  - **Central Microsoft Excel Engine & Studio (`Alt + X`):** Real OOXML `.xlsx` generator with cell styles, 32+ evaluated formulas + honest `Excel-Deferred` marker, Conditional Formatting, Data Validation, Excel Tables, Filtering/Sorting/Freeze Panes, 8 Chart types, Pivot-ready grouped summaries, Named Ranges, Hyperlinks, Print/Page Setup, Sheet/Workbook structure lock notices, 17 reusable engineering templates, virtualized 10K–50K+ grid, auto-split export, and 21-point verification suite.
- **GitHub Repository & CI/CD Pipeline:**
  - Automated CI workflow (`.github/workflows/windows-ci.yml`) running on `windows-latest`
  - Automated Release workflow (`.github/workflows/windows-release.yml`) creating GitHub Releases with ZIP & SHA-256 checksums on `v*.*.*` tags
  - Security audit workflow (`.github/workflows/security-audit.yml`) & optional Windows Installer workflow (`.github/workflows/windows-installer.yml`)
  - Automated unit, 10K/25K/50K Excel, and separated 4-tier Autodesk/AutoLISP tests
  - In-app CI/CD & Build Status Dashboard reading actual workflow verification output
