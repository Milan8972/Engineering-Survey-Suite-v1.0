# Autodesk & Civil 3D Compatibility Matrix

## 1. Supported Host Versions & API Adapters

| Host Application | Supported Versions | Adapter Mode | Available on GitHub CI Runner? |
|---|---|---|---|
| **AutoCAD** | 2020, 2021, 2022, 2023, 2024, 2025, 2026 | `IN_APP_CAD_WORKSPACE` / `OFFLINE_FILE_EXCHANGE` (DXF, SCR, LSP) | **Yes** (no Autodesk install needed) |
| **AutoCAD Desktop COM** | 2020–2026 (Windows x64) | `AUTODESK_COM_HOST_BRIDGE` | **No** (requires licensed Windows AutoCAD) |
| **AutoCAD Managed .NET** | 2020–2026 (`acdbmgd.dll`, `acmgd.dll`) | `AUTOCAD_NET_PLUGIN` | **No** (requires AutoCAD host process) |
| **Autodesk Civil 3D** | 2020, 2021, 2022, 2023, 2024, 2025, 2026 | `IN_APP_CAD_WORKSPACE` (COGO / LandXML 1.2) | **Yes** (no Civil 3D install needed) |
| **Civil 3D Managed .NET** | 2020–2026 (`AeccDbMgd.dll`) | `AUTOCAD_NET_PLUGIN` | **No** (requires licensed Civil 3D host) |

## 2. 4-Tier Separated Testing Policy

1. **Tier 1 — Standard Unit Tests (`tests/unit/*.test.ts`):**
   Pure TypeScript/math tests (coordinates, distances, chainage, Auto Level HI/Rise&Fall, Excel OOXML & 10K–50K datasets, Project Manager JSON, Survey Validator). Always runs on CI.
2. **Tier 2 — Mock Autodesk & AutoLISP Integration Tests (`tests/integration/autodesk-autolisp.mock.test.ts`):**
   Tests the `AutodeskIntegrationManager` & `AutoLispIntegrationManager` contracts, Read-Only transaction locks, DXF/LandXML serialization, `.LSP` generation across all 13 tools, syntax traps, untrusted load blocking, and COM-unavailable rejection. Always runs on CI and is explicitly labeled **Simulated / Mock Adapter**.
3. **Tier 3 — Real AutoCAD Integration Tests (Desktop Only):**
   Gated behind environment flag `ESS_REAL_AUTOCAD=1` on a licensed Windows machine with AutoCAD installed. Skipped cleanly on standard GitHub Actions runners (`windows-latest`) so CI never requires proprietary AutoCAD binaries.
4. **Tier 4 — Real Civil 3D Integration Tests (Desktop Only):**
   Gated behind environment flag `ESS_REAL_CIVIL3D=1` on a licensed Windows workstation running Autodesk Civil 3D. Skipped cleanly on standard GitHub Actions runners.

> **Proprietary Binary & License Policy:** Never commit `acdbmgd.dll`, `acmgd.dll`, `AeccDbMgd.dll`, `Autodesk.*` binaries, or Autodesk license keys/files into Git or installers. Users must use their own licensed Autodesk installation.
