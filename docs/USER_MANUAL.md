# Engineering Survey Suite v1.0.0 — User Manual

## 1. Installation & Launching
### Portable Windows x64 Bundle
1. Download `Engineering-Survey-Suite-v1.0.0-win-x64-portable.zip` and `SHA256SUMS.txt` from the GitHub Releases page.
2. Verify checksum in PowerShell:
   ```powershell
   Get-FileHash Engineering-Survey-Suite-v1.0.0-win-x64-portable.zip -Algorithm SHA256
   ```
3. Extract the archive and launch the application (`Launch-EngineeringSurveySuite.cmd` or serve `dist/` locally via static host / Node HTTP server).
4. Optional Windows Installer: see [`installers/EngineeringSurveySuite.iss`](../installers/EngineeringSurveySuite.iss) for Inno Setup installation with Start Menu and Desktop shortcut options.

### Supported Windows Operating Systems
- Windows 11 (64-bit)
- Windows 10 (64-bit, Version 21H2 or newer)

## 2. Using the 13 Numbered Tools
1. **Tool 01 – AutoCAD Text Plotter:** Import XLSX/CSV or type coordinates manually, map X/Y/Text columns, preview dark CAD plot, generate `.SCR` or plot into CAD workspace.
2. **Tool 02 – AutoCAD Polyline Creator:** Build open or closed polylines with vertex points & point ID labels.
3. **Tool 03 – Coordinate Distance Calculator:** Computes strict 2D horizontal distance `sqrt(ΔE² + ΔN²)`, multi-point chains, and closed polygon Shoelace area.
4. **Tool 04 – Coordinate Converter:** Converts single points or XLSX/CSV batches between WGS84 UTM (Zones 1–60 N/S) and Latitude/Longitude (Decimal Degrees & DMS).
5. **Tool 05 – KML / KMZ Converter & Generator:** Converts survey points/polylines/polygons to Google Earth `.kml` / `.kmz` and parses KML/KMZ back to coordinates.
6. **Tool 06 – AutoCAD Chainage Generator:** Generates `0+000.000` alignment stationing, perpendicular ticks, and `.SCR` plot scripts.
7. **Tool 07 – Automatic Line Dimensioning:** Adds aligned offset dimensions to straight `LINE` entities.
8. **Tool 08 – Selected Polyline Coordinates to Excel:** Extracts polyline vertices, segment lengths, and elevations into multi-sheet Excel or opens directly in Excel Studio.
9. **Tool 09 – Custom Line Patterns Along Polyline:** Applies Zigzag, Circle/Square Markers, `GAS`, `HV`, and perpendicular ticks along polylines.
10. **Tool 10 – Layer-Wise Coordinate Export to Excel:** Groups drawing entities by layer with a `Layer_Summary` worksheet and per-layer tabs.
11. **Tool 11 – Auto Level Fly Levelling & Adjustment:** Performs conventional differential optical levelling (HI method, Rise & Fall method, 3 arithmetic checks, closure tolerances `12√K` / `20√K`, Equal / Distance-Proportional adjustments).
12. **Tool 12 – Project Manager:** Manages survey/highway projects, standardized folder trees (`01_Input`–`05_Backup`), file inventory, JSON backup & corruption recovery.
13. **Tool 13 – Survey Data Validator:** Audits imported field files for duplicate IDs/coordinates, missing XY, elevation jumps, and CRS conflicts with tracked audit logs and clean dataset publishing.

## 3. Keyboard Shortcuts (`Alt + K` / `?`)
- `Alt + X`: Open Microsoft Excel Studio
- `Alt + L`: Open AutoLISP (`.LSP`) Engine
- `Alt + D`: Return to Dashboard
- `Alt + P`: Open Tool 12 — Project Manager
- `Alt + V`: Open Tool 13 — Survey Data Validator

## 4. Troubleshooting
- **Corrupted Project JSON:** Tool 12 automatically catches malformed JSON on startup/import and falls back to the last clean snapshot without data loss.
- **Unsupported Excel Formulas:** Functions requiring desktop Excel (such as `XLOOKUP` or `INDIRECT`) are explicitly flagged as `Excel-Deferred` rather than guessing values.
- **Desktop AutoCAD / Civil 3D COM Notice:** Browser sessions generate standard `.SCR`, `.DXF`, `.LSP`, and `LandXML` artifacts; live COM / `AeccDbMgd` automation requires a licensed Windows AutoCAD/Civil 3D desktop host.
