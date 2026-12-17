# .NET 8 WPF Desktop & ClosedXML 0.104.2 Reference CI/CD Guide

The current active repository runs as a **React 19 + TypeScript + Vite** application (with automated GitHub CI/CD workflows running directly against `package.json`, `src/`, and `tests/`).

If you maintain a parallel Windows desktop **C# / WPF / .NET 8 MVVM** solution (`EngineeringSurveySuite.sln`) using **ClosedXML 0.104.2**, notice how `.github/workflows/windows-ci.yml` is already structured cleanly:
- It detects `if (Test-Path "EngineeringSurveySuite.sln")` so the active TypeScript repository **never breaks** on missing `.sln` files, while automatically activating the `.NET 8` restore/build/test/publish track if `.sln` sources are present.

## Reference Desktop Publish Command (Multi-File Self-Contained Notice)
```powershell
dotnet restore EngineeringSurveySuite.sln
dotnet build EngineeringSurveySuite.sln -c Release --no-restore
dotnet test EngineeringSurveySuite.sln -c Release --no-build --logger trx --results-directory test-reports
dotnet publish src/EngineeringSurveySuite/EngineeringSurveySuite.csproj `
  -c Release `
  -r win-x64 `
  --self-contained true `
  -p:PublishSingleFile=false `
  -p:Version=1.0.0 `
  -o publish/win-x64
```

> **Packaging Honesty Notice:** With `PublishSingleFile=false`, `dotnet publish` outputs `EngineeringSurveySuite.exe` plus supporting `.dll`, `.deps.json`, `.runtimeconfig.json`, resource folders, and `.lsp` templates inside `publish/win-x64/`. Never claim a single-file `.exe` unless `-p:PublishSingleFile=true` is explicitly enabled and verified.
