# Microsoft Excel Integration Guide

## 1. Central Excel Architecture (19 Named Services)
All 13 engineering tools share one unified Excel subsystem in `src/services/excel/`:
- `ExcelIntegrationManager` — Central facade, multi-workbook state, tool payload handoffs (`openFromToolPayload`)
- `ExcelImportService` — `.xlsx`, `.xls`, `.csv`, `.txt` parsing, configurable delimiters/header/data rows, duplicate detection, 10,000–50,000+ row ingestion
- `ExcelExportService` — Real OOXML `.xlsx` packaging via `JSZip` + `.csv` export
- `ExcelWorkbookService` & `ExcelWorksheetService` — Create, open, save, properties, sheet add/rename/duplicate/hide/reorder/freeze panes/column widths
- `ExcelCellFormattingService` — Fonts, fills, borders, alignments, numeric formats (`0.000`, currency, percent, dates)
- `ExcelFormulaService` — 32+ evaluated functions (`SUM`, `AVERAGE`, `MIN`, `MAX`, `COUNT`, `COUNTA`, `COUNTIF`, `SUMIF`, `SUMIFS`, `COUNTIFS`, `IF`, `IFERROR`, `AND`, `OR`, `NOT`, `ROUND`, `ROUNDUP`, `ROUNDDOWN`, `ABS`, `SQRT`, `POWER`, `MOD`, `CONCATENATE`, `CONCAT`, `TEXT`, `LEFT`, `RIGHT`, `MID`, `LEN`, `TRIM`, `UPPER`, `LOWER`, `INDEX`, `MATCH`, `VLOOKUP`, `HLOOKUP`, `TODAY`, `DATE`, `YEAR`, `MONTH`, `DAY`)
- `ExcelDataValidationService` — Dropdown lists, numeric whole/decimal bounds, text length, custom alerts
- `ExcelConditionalFormattingService` — Greater/Less/Between/Duplicate/Contains/DataBar rules emitted to `<conditionalFormatting>`
- `ExcelChartService` — 8 chart types (`column`, `bar`, `line`, `pie`, `doughnut`, `scatter`, `area`, `combo`) emitted to `xl/drawings/drawing*.xml` & `xl/charts/chart*.xml`
- `ExcelTableService`, `ExcelFilterService`, `ExcelPivotDataService` — Structured Excel Tables (`xl/tables/table*.xml`), search/sort/filter, Pivot-ready grouped summary tables
- `ExcelNamedRangeService`, `ExcelHyperlinkService`, `ExcelPrintService`, `ExcelProtectionService`
- `ExcelReportService`, `ExcelPerformanceService` (chunked async yielding, cancellation, auto-split at threshold/1,048,576 Excel row limit)

## 2. Explicit Compatibility Honesty Boundaries
1. **Desktop-Only Excel Functions:** Formulas outside the 32+ evaluated function set (e.g., `XLOOKUP`, `INDIRECT`) are preserved in `<f>` tags and marked **`Excel-Deferred`** rather than fabricating unverified calculated values.
2. **PivotTables:** Summary sheets produce real Pivot-ready grouped summary tables + OOXML charts; native Excel PivotTable binary cache refresh requires opening the `.xlsx` in desktop Microsoft Excel.
3. **Protection Tags:** `<sheetProtection>` and `<workbookProtection>` prevent accidental editing in spreadsheet UIs; they are **NOT** cryptographic file encryption.
4. **ClosedXML Reference:** When compiled under the `.NET 8 WPF` desktop target, use `ClosedXML 0.104.2`; in the current TypeScript browser/portable runtime, OOXML packages are built directly in strict ECMA-376 XML.
