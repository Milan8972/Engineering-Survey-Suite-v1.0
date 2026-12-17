import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  applyWorkflowPresetColumns,
  cellKey,
  createCleanSurveyWorkbook,
  ExcelExportService,
  ExcelIntegrationManager,
  ExcelOoxmlPackageService,
  ExcelWorkbookService,
  formatMatrixAsTsv,
  parseTabularClipboardText,
  SURVEY_WORKFLOW_PRESETS,
  SurveySheetBridge,
  validateSurveyWorksheet,
} from '../../src/services/excel';
import { buildTablePdfBlob } from '../../src/services/pdfExportService';
import { calculateHorizontalDistance, utmToLatLon } from '../../src/services/coordinateMath';

test('1. Manual cell entry starts clean with zero auto-inserted sample coordinates and editable columns', () => {
  const fresh = createCleanSurveyWorkbook('Field_Manual_Test.xlsx', 'standard');
  const sheet = fresh.sheets[0];

  // Header row 0 has default template columns; rows >= 1 contain ZERO sample coordinates
  assert.equal(sheet.cells[cellKey(0, 0)]?.value, 'Point No.');
  assert.equal(sheet.cells[cellKey(0, 1)]?.value, 'Easting');
  assert.equal(sheet.cells[cellKey(0, 2)]?.value, 'Northing');
  assert.equal(sheet.cells[cellKey(0, 3)]?.value, 'Elevation');
  assert.equal(sheet.cells[cellKey(0, 4)]?.value, 'Description');

  const matrixBefore = ExcelWorkbookService.extractSheetMatrix(sheet);
  assert.equal(matrixBefore.rows.length, 0);

  // Also check initial ExcelIntegrationManager workbook is clean
  const initialSummary = SurveySheetBridge.getActiveSummary();
  assert.equal(initialSummary.dataRowCount, 0);

  // Manual row entry + add/delete column
  let wb = ExcelWorkbookService.setCellInput(fresh, sheet.id, 1, 0, 'PT-1');
  wb = ExcelWorkbookService.setCellInput(wb, sheet.id, 1, 1, '500000.125');
  wb = ExcelWorkbookService.setCellInput(wb, sheet.id, 1, 2, '2500000.375');
  wb = ExcelWorkbookService.setCellInput(wb, sheet.id, 1, 3, '25.500');
  wb = ExcelWorkbookService.setCellInput(wb, sheet.id, 1, 4, 'BM-01');

  wb = ExcelWorkbookService.insertColumn(wb, sheet.id, 5, 'Zone');
  assert.equal(wb.sheets[0].cells[cellKey(0, 5)]?.value, 'Zone');
  wb = ExcelWorkbookService.setCellInput(wb, sheet.id, 1, 5, '45N');
  assert.equal(wb.sheets[0].cells[cellKey(1, 5)]?.value, '45N');

  wb = ExcelWorkbookService.deleteColumn(wb, sheet.id, 5);
  assert.equal(wb.sheets[0].cells[cellKey(0, 5)], undefined);
});

test('2. Copy and paste from Microsoft Excel (TSV, CSV, semicolon & auto-header detection + TSV copy)', () => {
  const excelTsv = [
    'Point No.\tEasting\tNorthing\tElevation\tDescription',
    'Point 1\t500000.000\t2500000.000\t25.500\tBM_Alpha',
    'Point 2\t500125.450\t2500080.220\t26.120\tRoad_CL',
  ].join('\n');

  const parsedTsv = parseTabularClipboardText(excelTsv);
  assert.equal(parsedTsv.delimiter, '\t');
  assert.equal(parsedTsv.hasHeaderRow, true);
  assert.equal(parsedTsv.columnCount, 5);
  assert.equal(parsedTsv.rows.length, 3);

  const semicolonText = 'P1;500010.5;2500010.5;101.2;Culvert\nP2;500020.5;2500020.5;101.8;Drain';
  const parsedSemi = parseTabularClipboardText(semicolonText);
  assert.equal(parsedSemi.delimiter, ';');
  assert.equal(parsedSemi.hasHeaderRow, false);
  assert.equal(parsedSemi.rows.length, 2);

  // Round-trip TSV formatting
  const roundTrip = formatMatrixAsTsv(parsedTsv.rows);
  assert.ok(roundTrip.includes('Point 1\t500000.000\t2500000.000'));
});

test('3. Bulk paste of 12,000+ coordinate rows performs in O(N) without truncation', () => {
  let wb = createCleanSurveyWorkbook('Large_12K_Paste.xlsx', 'standard');
  const sId = wb.activeSheetId;

  const matrix: string[][] = new Array(12000);
  for (let i = 0; i < 12000; i++) {
    matrix[i] = [
      `PT-${i + 1}`,
      (500000 + i * 0.5).toFixed(3),
      (2500000 + i * 0.25).toFixed(3),
      (45 + (i % 100) * 0.05).toFixed(3),
      `CORRIDOR_${i % 5}`,
    ];
  }

  const t0 = performance.now();
  wb = ExcelWorkbookService.setCellBlock(wb, sId, 1, 0, matrix);
  const elapsedMs = performance.now() - t0;

  assert.ok(elapsedMs < 5000, `12K bulk paste took unexpectedly long: ${elapsedMs.toFixed(1)}ms`);
  const extracted = ExcelWorkbookService.extractSheetMatrix(wb.sheets[0], 20000);
  assert.equal(extracted.rows.length, 12000);
  assert.equal(extracted.rows[0][0], 'PT-1');
  assert.equal(extracted.rows[11999][0], 'PT-12000');
});

test('4. Multi-column workflow presets and multi-column clipboard paste update headers & cells cleanly', () => {
  assert.ok(SURVEY_WORKFLOW_PRESETS.length >= 4);
  let wb = createCleanSurveyWorkbook('MultiCol.xlsx', 'standard');
  wb = applyWorkflowPresetColumns(wb, wb.activeSheetId, 'alignment');
  assert.equal(wb.sheets[0].cells[cellKey(0, 0)]?.value, 'Chainage');
  assert.equal(wb.sheets[0].cells[cellKey(0, 5)]?.value, 'Offset');

  ExcelIntegrationManager.addAndActivateWorkbook(wb);
  const pasteStats = SurveySheetBridge.pasteTabularTextIntoActiveSheet(
    [
      '0+000\tCL-1\t500000.000\t2500000.000\t100.000\t0.00\tCenterline',
      '0+050\tCL-2\t500050.000\t2500000.000\t100.450\t0.00\tCenterline',
      '0+100\tCL-3\t500100.000\t2500000.000\t100.900\t0.00\tCenterline',
    ].join('\n'),
    { replaceExistingRows: true, presetId: 'alignment' }
  );

  assert.equal(pasteStats.rowCount, 3);
  assert.equal(pasteStats.columnCount, 7);
  const { points } = SurveySheetBridge.extractCoordinatePoints();
  assert.equal(points.length, 3);
  assert.equal(Number(points[0].easting), 500000);
  assert.equal(Number(points[2].easting), 500100);
});

test('5. Undo / Redo state transitions restore cell values accurately', () => {
  let current = createCleanSurveyWorkbook('UndoRedo.xlsx', 'standard');
  const sId = current.activeSheetId;
  const undoStack: typeof current[] = [];
  const redoStack: typeof current[] = [];

  const commit = (next: typeof current) => {
    undoStack.push(current);
    redoStack.length = 0;
    current = next;
  };

  commit(ExcelWorkbookService.setCellInput(current, sId, 1, 0, 'A-101'));
  commit(ExcelWorkbookService.setCellInput(current, sId, 1, 1, '567890.123'));
  assert.equal(current.sheets[0].cells[cellKey(1, 0)]?.value, 'A-101');
  assert.equal(current.sheets[0].cells[cellKey(1, 1)]?.value, 567890.123);

  // Undo twice
  const prev1 = undoStack.pop()!;
  redoStack.push(current);
  current = prev1;
  assert.equal(current.sheets[0].cells[cellKey(1, 1)], undefined);
  assert.equal(current.sheets[0].cells[cellKey(1, 0)]?.value, 'A-101');

  // Redo once
  const next1 = redoStack.pop()!;
  undoStack.push(current);
  current = next1;
  assert.equal(current.sheets[0].cells[cellKey(1, 1)]?.value, 567890.123);
});

test('6. Non-destructive validation flags missing fields, duplicates & invalid numbers without deleting user data', () => {
  let wb = createCleanSurveyWorkbook('Validation_Test.xlsx', 'standard');
  const sId = wb.activeSheetId;
  wb = ExcelWorkbookService.setCellBlock(wb, sId, 1, 0, [
    ['P1', '500000.000', '2500000.000', '25.50', 'Valid Row'],
    ['P1', 'ABC_BAD', '2500050.000', 'BAD_Z', 'Duplicate Point + Invalid E/Z'],
    ['', '500000.000', '2500000.000', '25.50', 'Missing Point + Dup Coord'],
  ]);

  const report = validateSurveyWorksheet(wb.sheets[0]);
  assert.equal(report.totalDataRows, 3);
  assert.equal(report.validRowCount, 1);
  assert.equal(report.duplicatePointCount, 1);
  assert.ok(report.missingFieldCount >= 1);
  assert.ok(report.invalidNumberCount >= 2);
  assert.equal(report.duplicateCoordCount, 1);

  // Verify user's raw data remains completely intact in cells
  assert.equal(wb.sheets[0].cells[cellKey(2, 1)]?.rawInput, 'ABC_BAD');
  assert.equal(wb.sheets[0].cells[cellKey(3, 4)]?.value, 'Missing Point + Dup Coord');
});

test('7 & 8. Export entered spreadsheet data cleanly to .XLSX, .CSV, and .PDF', async () => {
  let wb = createCleanSurveyWorkbook('Export_Verify.xlsx', 'standard');
  wb = ExcelWorkbookService.setCellBlock(wb, wb.activeSheetId, 1, 0, [
    ['BM-1', '625750.100', '2609650.200', '18.450', 'Bridge_West'],
    ['BM-2', '625810.400', '2609695.800', '19.120', 'Bridge_East'],
  ]);

  // Export .XLSX
  const xlsxBlob = await ExcelOoxmlPackageService.buildXlsxBlob(wb);
  const zip = await JSZip.loadAsync(await xlsxBlob.arrayBuffer());
  assert.ok(zip.file('xl/workbook.xml'));
  assert.ok(zip.file('xl/worksheets/sheet1.xml'));
  const sheetXml = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
  assert.ok(sheetXml.includes('625750.1'));

  // Export .CSV
  const csvBlob = ExcelExportService.exportSheetToCsvBlob(wb.sheets[0]);
  const csvText = await csvBlob.text();
  assert.ok(csvText.includes('Point No.,Easting,Northing,Elevation,Description'));
  assert.ok(csvText.includes('BM-1,625750.1,2609650.2,18.45,Bridge_West'));

  // Export .PDF
  const matrix = ExcelWorkbookService.extractSheetMatrix(wb.sheets[0]);
  const pdfBlob = buildTablePdfBlob({
    fileName: 'Survey_Data_Export.pdf',
    title: 'Engineering Survey Sheet Export',
    projectLabel: 'PRJ-001',
    headers: matrix.headers,
    rows: matrix.rows,
  });
  const pdfText = await pdfBlob.text();
  assert.ok(pdfText.startsWith('%PDF-1.4'));
  assert.ok(pdfText.trim().endsWith('%%EOF'));
  assert.ok(pdfText.includes('BM-1'));
});

test('9. Direct cross-module workflow runs UTM conversion, Distance & CAD Exchange without file export/re-import', () => {
  // Paste coordinates into active Data Sheet
  const fresh = createCleanSurveyWorkbook('CrossModule_Coords.xlsx', 'standard');
  ExcelIntegrationManager.addAndActivateWorkbook(fresh);

  const pasted = SurveySheetBridge.pasteTabularTextIntoActiveSheet(
    [
      'Point No.\tEasting\tNorthing\tElevation\tDescription',
      'S1\t625750.000\t2609650.000\t51.250\tRoad_CL',
      'S2\t625850.000\t2609650.000\t51.900\tRoad_Edge',
    ].join('\n'),
    { replaceExistingRows: true }
  );
  assert.equal(pasted.rowCount, 2);

  // Tool 01 / 02 / 04: extract points and compute WGS84 Lat/Lon
  const { points } = SurveySheetBridge.extractCoordinatePoints();
  assert.equal(points.length, 2);
  const geo = utmToLatLon(Number(points[0].easting), Number(points[0].northing), 45, 'N');
  assert.ok(geo.latitude > 23 && geo.longitude > 87);

  // Tool 03: extract sequential point pairs and compute distance (100.000 m due East)
  const pairs = SurveySheetBridge.extractDistancePairs();
  assert.equal(pairs.length, 1);
  const distRes = calculateHorizontalDistance(
    Number(pairs[0].e1),
    Number(pairs[0].n1),
    Number(pairs[0].e2),
    Number(pairs[0].n2)
  );
  assert.equal(Number(distRes.horizontalDistance.toFixed(3)), 100);

  // Tabular dataset extraction for Tool 01 & downstream modules
  const tabDs = SurveySheetBridge.extractTabularDataset();
  assert.equal(tabDs.headers.length, 5);
  assert.equal(tabDs.rows.length, 2);

  // Central CAD / Exchange bridge records
  const exRecs = SurveySheetBridge.extractExchangeRecords();
  assert.equal(exRecs.length, 2);
  assert.equal(exRecs[0].x, 625750);
});
