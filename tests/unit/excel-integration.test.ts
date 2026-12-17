import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  cellKey,
  ExcelCellFormattingService,
  ExcelChartService,
  ExcelConditionalFormattingService,
  ExcelDataValidationService,
  ExcelFilterService,
  ExcelHyperlinkService,
  ExcelImportService,
  ExcelIntegrationManager,
  ExcelNamedRangeService,
  ExcelOoxmlPackageService,
  ExcelPerformanceService,
  ExcelPivotDataService,
  ExcelPrintService,
  ExcelProtectionService,
  ExcelTableService,
  ExcelVerificationService,
  ExcelWorkbookService,
  ExcelWorksheetService,
  SUPPORTED_EXCEL_FUNCTIONS,
} from '../../src/services/excel';

test('Central Excel 21-Point OOXML & Engine Verification Suite passes 21/21', async () => {
  const res = await ExcelVerificationService.runAll21Checks();
  assert.equal(res.totalChecks, 21);
  assert.equal(res.failedChecks, 0, `Failed checks: ${res.checks.filter((c) => !c.passed).map((c) => c.name).join(', ')}`);
  assert.equal(res.passedChecks, 21);
});

test('Excel Workbook, Styles, Formulas (32+ & Deferred), Validation, CF, Tables, Filters, Charts, Print & Protection', async () => {
  let wb = ExcelWorkbookService.createWorkbook('Engineering_Test.xlsx', ['Sheet1']);
  wb = ExcelWorksheetService.renameSheet(wb, wb.activeSheetId, 'Stations').workbook;
  const s1Id = wb.activeSheetId;

  const sampleRows = [
    ['Station', 'Chainage', 'Easting', 'Northing', 'Elevation', 'FormulaSum', 'DeferredFunc'],
    ['S1', 0, 567100.123, 2468100.456, 51.25, '=SUM(C2:D2)', '=XLOOKUP("S1",A2:A4,E2:E4)'],
    ['S2', 100, 567150.5, 2468150.5, 52.8, '=ROUND(AVERAGE(E2:E2),2)', '=IF(E3>52,"HIGH","LOW")'],
    ['S3', 200, 567200.0, 2468200.0, 49.95, '=MAX(E2:E4)', '=CONCAT(A4,"-",B4)'],
  ];
  sampleRows.forEach((row, r) => {
    row.forEach((v, c) => {
      wb = ExcelWorkbookService.setCellInput(wb, s1Id, r, c, String(v));
    });
  });

  // Formatting, Freeze, Column Width
  wb = ExcelCellFormattingService.applyStyleToRange(wb, s1Id, 'A1:G1', { bold: true, fillColor: '#0F3C80', fontColor: '#FFFFFF' });
  wb = ExcelFilterService.setFreezePanes(wb, s1Id, 1, 0);
  wb = ExcelCellFormattingService.setColumnWidth(wb, s1Id, 2, 18);

  // Conditional Formatting + Data Validation + Table + Filter/Sort + Chart + Named Range + Hyperlink + Print + Protection
  wb = ExcelConditionalFormattingService.addRule(wb, s1Id, {
    sqref: 'E2:E4',
    type: 'greaterThan',
    priority: 1,
    formula1: '52',
    fillColor: '#DCFCE7',
    bold: true,
  });
  wb = ExcelDataValidationService.addRule(wb, s1Id, {
    sqref: 'A2:A4',
    type: 'list',
    formula1: 'S1,S2,S3,S4',
    allowBlank: false,
    errorTitle: 'Invalid Station',
    errorMessage: 'Must pick S1-S4',
  });
  wb = ExcelTableService.createTable(wb, s1Id, {
    name: 'tbl_Stations',
    displayName: 'tbl_Stations',
    ref: 'A1:E4',
    styleName: 'TableStyleMedium2',
    showRowStripes: true,
    showColumnStripes: false,
    totalsRowShown: false,
  });
  wb = ExcelFilterService.setAutoFilter(wb, s1Id, 'A1:G4');
  wb = ExcelChartService.addChart(wb, s1Id, {
    title: 'Elevation Profile',
    type: 'line',
    categoryRange: 'Stations!$A$2:$A$4',
    showLegend: true,
    showDataLabels: false,
    position: { fromCol: 0, fromRow: 6, toCol: 6, toRow: 18 },
    series: [{ name: 'Elevation', valuesRange: 'Stations!$E$2:$E$4', colorHex: '#1D4ED8' }],
  });
  wb = ExcelNamedRangeService.upsertNamedRange(wb, { name: 'Elevations', sheetName: 'Stations', ref: '$E$2:$E$4' });
  wb = ExcelHyperlinkService.addHyperlink(wb, s1Id, 'A1', 'https://epsg.io/32645', 'CRS Ref').workbook;
  wb = ExcelPrintService.updatePageSetup(wb, s1Id, { orientation: 'landscape', paperSize: 'A4', printTitleRows: '1:1' });
  wb = ExcelProtectionService.setSheetProtection(wb, s1Id, { sheetProtected: true, protectFormulas: true });
  wb = ExcelProtectionService.setWorkbookStructureLock(wb, true);

  // Verify Formula engine & honest deferral
  const sheet = wb.sheets[0];
  assert.equal(sheet.cells[cellKey(1, 5)].formulaStatus, 'verified');
  assert.equal(sheet.cells[cellKey(1, 6)].formulaStatus, 'deferred');
  assert.equal(sheet.cells[cellKey(2, 6)].value, 'HIGH');
  assert.equal(sheet.cells[cellKey(3, 5)].value, 52.8);

  // Verify Pivot-ready grouped summary
  const summary = ExcelPivotDataService.buildSummaryByGroup(sheet, 'Station', ['Elevation']);
  assert.equal(summary.rows.length, 3);
  assert.equal(summary.grandSums.Elevation, 154);

  // Build real XLSX ZIP package & re-import via ExcelImportService
  const blob = await ExcelOoxmlPackageService.buildXlsxBlob(wb);
  const zip = await JSZip.loadAsync(await blob.arrayBuffer());
  assert.ok(zip.file('xl/styles.xml'));
  assert.ok(zip.file('xl/tables/table1.xml'));
  assert.ok(zip.file('xl/charts/chart1.xml'));
  assert.ok(zip.file('xl/drawings/drawing1.xml'));

  const file = new File([blob], 'Engineering_Test.xlsx', {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const imported = await ExcelImportService.parseFile(file);
  assert.equal(imported.format, 'XLSX');
  assert.ok(imported.totalRowsImported >= 3);
});

test('Excel Import & Auto-Split Export handles 10,000, 25,000 & 50,000 rows without silent truncation', async () => {
  // 10,000-row CSV import
  const mkCsvFile = (count: number, name: string) => {
    const lines = new Array<string>(count + 1);
    lines[0] = 'PointID;Easting;Northing;Elevation';
    for (let i = 1; i <= count; i++) {
      lines[i] = `PT-${i};${(500000 + i * 0.25).toFixed(3)};${(2500000 + i * 0.15).toFixed(3)};${(100 + (i % 50) * 0.1).toFixed(3)}`;
    }
    return new File([lines.join('\n')], name, { type: 'text/csv' });
  };

  const f10k = mkCsvFile(10000, 'Survey_10k.csv');
  const imp10k = await ExcelImportService.parseFile(f10k, { delimiter: ';', detectDuplicates: false });
  assert.equal(imp10k.totalRowsImported, 10000);

  const f25k = mkCsvFile(25000, 'Survey_25k.csv');
  const imp25k = await ExcelImportService.parseFile(f25k, { delimiter: ';', detectDuplicates: false });
  assert.equal(imp25k.totalRowsImported, 25000);

  // 50,000-row matrix split export test (25,000 rows/sheet across 2 sheets = 50,000 exact rows preserved)
  const headers = ['PointID', 'Easting', 'Northing', 'Elevation'];
  const rows50k: Array<Array<string | number>> = new Array(50000);
  for (let i = 0; i < 50000; i++) {
    rows50k[i] = [`PT-${i + 1}`, 500000 + i, 2500000 + i, 50.123];
  }
  const splitOut = await ExcelPerformanceService.runLargeDatasetExport(headers, rows50k, {
    fileName: 'Survey_50K_Export.xlsx',
    maxRowsPerSheet: 25000,
    maxSheetsPerWorkbook: 4,
  });
  assert.equal(splitOut.length, 1);
  assert.equal(splitOut[0].rowCount, 50000);
  assert.equal(splitOut[0].sheetCount, 2);

  // Verify openFromToolPayload works through ExcelIntegrationManager
  const handoff = ExcelIntegrationManager.openFromToolPayload({
    title: 'CI Test Handoff',
    fileName: 'CI_Handoff.xlsx',
    sourceTool: 'CI Test Suite',
    sheetName: 'Survey',
    headers: ['Layer', 'Elevation'],
    rows: [
      ['ROAD_CL', 100.125],
      ['ROAD_EDGE', 99.875],
    ],
    groupByColumn: 'Layer',
    numericColumn: 'Elevation',
  });
  assert.equal(handoff.sheets.length, 3);
  assert.ok(SUPPORTED_EXCEL_FUNCTIONS.length >= 32);
});
