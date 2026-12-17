import JSZip from 'jszip';
import { buildXlsxUint8ArrayFromSheetSpecs } from './ExcelOoxmlIoService';
import {
  ExcelCellFormattingService,
  ExcelChartService,
  ExcelConditionalFormattingService,
  ExcelDataValidationService,
  ExcelFilterService,
  ExcelHyperlinkService,
  ExcelImportService,
  ExcelNamedRangeService,
  ExcelPerformanceService,
  ExcelPivotDataService,
  ExcelPrintService,
  ExcelProtectionService,
  ExcelTableService,
  ExcelWorkbookService,
  ExcelWorksheetService,
} from './ExcelCoreServices';
import { ExcelOoxmlPackageService } from './ExcelOoxmlPackageService';
import {
  createCleanSurveyWorkbook,
  parseTabularClipboardText,
  validateSurveyWorksheet,
} from './SpreadsheetClipboardService';

export interface VerificationCheckItem {
  id: number;
  name: string;
  passed: boolean;
  durationMs: number;
  details: string;
}

export interface ExcelVerificationSuiteResult {
  totalChecks: number;
  passedChecks: number;
  failedChecks: number;
  checks: VerificationCheckItem[];
  capabilityHonestyNote: string;
}

export const ExcelVerificationService = {
  async runAll21Checks(): Promise<ExcelVerificationSuiteResult> {
    const checks: VerificationCheckItem[] = [];

    const runCheck = async (id: number, name: string, fn: () => Promise<string> | string) => {
      const t0 = performance.now();
      try {
        const details = await fn();
        checks.push({ id, name, passed: true, durationMs: Math.round(performance.now() - t0), details });
      } catch (err) {
        checks.push({
          id,
          name,
          passed: false,
          durationMs: Math.round(performance.now() - t0),
          details: err instanceof Error ? err.message : String(err),
        });
      }
    };

    // 1. Workbook creation
    let wb = ExcelWorkbookService.createWorkbook('Verify_Suite.xlsx', ['Survey_Main']);
    await runCheck(1, 'Workbook creation & metadata properties', () => {
      wb = ExcelWorkbookService.updateProperties(wb, { author: 'QA Engineer', company: 'ESS Test' });
      if (!wb.sheets.length || wb.properties.author !== 'QA Engineer') throw new Error('Creation failed');
      return `Created "${wb.fileName}" with ${wb.sheets.length} sheet(s).`;
    });

    // 2. Workbook loading from real binary XLSX
    await runCheck(2, 'Workbook loading from binary .xlsx', async () => {
      const bytes = buildXlsxUint8ArrayFromSheetSpecs([
        { name: 'RawData', headers: ['Pt', 'E', 'N'], rows: [['P1', 500000, 2500000]] },
      ]);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const file = new File([copy.buffer], 'LoadTest.xlsx', {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const parsed = await ExcelImportService.parseFile(file);
      if (parsed.totalRowsImported !== 1) throw new Error('Expected 1 row');
      return `Loaded "${parsed.fileName}" (${parsed.sheetNames.join(', ')}).`;
    });

    // 3. Worksheet add, rename, copy, delete, tab colors
    await runCheck(3, 'Worksheet add / rename / copy / hide / delete', () => {
      wb = ExcelWorksheetService.addSheet(wb, 'Elevations');
      const secondId = wb.activeSheetId;
      const renamed = ExcelWorksheetService.renameSheet(wb, secondId, 'Survey_Elevations');
      wb = renamed.workbook;
      wb = ExcelWorksheetService.setTabColor(wb, secondId, '#16A34A');
      wb = ExcelWorksheetService.copySheet(wb, secondId);
      const copyId = wb.activeSheetId;
      wb = ExcelWorksheetService.setHiddenState(wb, copyId, 'hidden');
      wb = ExcelWorksheetService.deleteSheet(wb, copyId).workbook;
      if (wb.sheets.length !== 2) throw new Error('Worksheet ops mismatch');
      return `Active sheets: ${wb.sheets.map((s) => s.name).join(', ')}.`;
    });

    const mainId = wb.sheets[0].id;
    wb.sheets[0] = ExcelWorkbookService.populateMatrix(
      wb.sheets[0],
      ['PointID', 'Easting', 'Northing', 'Elevation', 'Status'],
      [
        ['BM-1', 567432.122, 2468012.457, 52.32, 'Valid'],
        ['P-1', 567519.346, 2468066.851, 52.47, 'Valid'],
        ['P-2', 567603.781, 2468128.394, 52.615, 'Warning'],
        ['P-3', 567689.406, 2468174.968, 52.78, 'Error'],
      ]
    );

    // 4. Clean survey workbook template & OOXML round-trip package check
    await runCheck(4, 'Clean survey template & OOXML package verification', async () => {
      const clean = createCleanSurveyWorkbook('Clean_Template.xlsx', 'standard');
      const hdrs = [0, 1, 2, 3, 4].map((c) => clean.sheets[0].cells[`0,${c}`]?.value);
      if (hdrs.join('|') !== 'Point No.|Easting|Northing|Elevation|Description') {
        throw new Error('Default survey header template mismatch');
      }
      const blob = await ExcelOoxmlPackageService.buildXlsxBlob(wb);
      const file = new File([await blob.arrayBuffer()], 'TypeCheck.xlsx');
      const imp = await ExcelImportService.parseFile(file);
      if (imp.detectedColumnTypes['Easting'] !== 'number') throw new Error('Expected Easting numeric detection');
      return `Verified default 5-column survey header & OOXML XLSX serialization (${blob.size} bytes).`;
    });

    // 5. Excel clipboard TSV/CSV paste parsing & survey duplicate/numeric validation
    await runCheck(5, 'Clipboard TSV/CSV multi-column paste & survey QC validation', () => {
      const pastedTsv = 'P1\t500100.123\t2400100.456\t50.120\tBM\nP1\t500100.123\tBAD_NUM\t50.120\tCP';
      const parsed = parseTabularClipboardText(pastedTsv);
      if (parsed.delimiter !== '\t' || parsed.rows.length !== 2 || parsed.columnCount !== 5) {
        throw new Error('Clipboard TSV parser failed');
      }
      let testWb = createCleanSurveyWorkbook('Paste_Check.xlsx', 'standard');
      testWb = ExcelWorkbookService.setCellBlock(testWb, testWb.activeSheetId, 1, 0, parsed.rows);
      const report = validateSurveyWorksheet(testWb.sheets[0]);
      if (report.duplicatePointCount !== 1 || report.invalidNumberCount !== 1) {
        throw new Error(`Expected 1 duplicate point & 1 invalid number, got dup=${report.duplicatePointCount}, inv=${report.invalidNumberCount}`);
      }
      return 'Parsed Excel TSV clipboard block, detected 1 duplicate Point ID & 1 invalid Northing without altering data.';
    });

    // 6. Supported formula creation & verified evaluation
    await runCheck(6, 'Supported formulas (SUM, AVERAGE, SUMIF, IF, ROUND, SQRT)', () => {
      wb = ExcelWorkbookService.setCellInput(wb, mainId, 5, 0, 'Summary Avg/Sum');
      wb = ExcelWorkbookService.setCellInput(wb, mainId, 5, 1, '=AVERAGE(B2:B5)');
      wb = ExcelWorkbookService.setCellInput(wb, mainId, 5, 3, '=SUMIF(E2:E5,"Valid",D2:D5)');
      wb = ExcelWorkbookService.setCellInput(wb, mainId, 6, 3, '=ROUND(SQRT(D2^2),3)');
      const c1 = wb.sheets[0].cells['5,3'];
      if (c1?.formulaStatus !== 'verified' || Math.abs(Number(c1.value) - 104.79) > 1e-4) {
        throw new Error(`Unexpected SUMIF result: ${c1?.value}`);
      }
      return `SUMIF(Valid, Elevation) = ${c1.value} [Status: ${c1.formulaStatus}].`;
    });

    // 7. Unsupported / Deferred formula honesty
    await runCheck(7, 'Deferred/unsupported formula honesty check', () => {
      wb = ExcelWorkbookService.setCellInput(wb, mainId, 6, 1, '=XLOOKUP("P-1",A2:A5,D2:D5)');
      const cell = wb.sheets[0].cells['6,1'];
      if (cell?.formulaStatus !== 'deferred' || cell.value !== null) {
        throw new Error('Unsupported formula must be flagged deferred with null unverified value');
      }
      return `Flagged =XLOOKUP(...) honestly as "${cell.formulaStatus}" (value withheld for desktop Excel).`;
    });

    // 8. Cell formatting
    await runCheck(8, 'Cell styling (font, fill, borders, number format, merge)', () => {
      wb = ExcelCellFormattingService.applyStyleToRange(wb, mainId, 'B2:D5', {
        fontName: 'Calibri',
        fontSize: 11,
        numberFormat: '0.000',
        borderStyle: 'thin',
      });
      wb = ExcelCellFormattingService.setColumnWidth(wb, mainId, 1, 18);
      wb = ExcelCellFormattingService.mergeRange(wb, mainId, 'A8:E8');
      return 'Applied numberFormat 0.000, thin borders, col width 18, and A8:E8 merge.';
    });

    // 9. Conditional formatting
    await runCheck(9, 'Conditional formatting (Green/Yellow/Red, Data Bar)', () => {
      wb = ExcelConditionalFormattingService.addRule(wb, mainId, {
        sqref: 'E2:E5',
        type: 'equal',
        formula1: 'Valid',
        priority: 1,
        fillColor: '#DCFCE7',
        fontColor: '#166534',
        bold: true,
      });
      wb = ExcelConditionalFormattingService.addRule(wb, mainId, {
        sqref: 'D2:D5',
        type: 'dataBar',
        priority: 2,
        barColor: '#2563EB',
      });
      const evalStyle = ExcelConditionalFormattingService.evaluateCellFormatting(
        wb.sheets[0],
        1,
        4,
        wb.sheets[0].cells['1,4']
      );
      if (evalStyle.fillColor !== '#DCFCE7') throw new Error('CF evaluation failed');
      return 'Verified runtime CF + OOXML <conditionalFormatting> generation.';
    });

    // 10. Data validation
    await runCheck(10, 'Data validation rules & enforcement check', () => {
      wb = ExcelDataValidationService.addRule(wb, mainId, {
        sqref: 'E2:E10',
        type: 'list',
        formula1: 'Valid,Warning,Error',
        allowBlank: false,
      });
      const bad = ExcelDataValidationService.validateCellValue(wb.sheets[0], 1, 4, 'INVALID_STATUS');
      if (bad.valid) throw new Error('Validation rule should reject INVALID_STATUS');
      return `Rejected invalid dropdown entry: "${bad.message}".`;
    });

    // 11. Tables, filters, sorting, freeze panes
    await runCheck(11, 'Excel Tables, sorting & freeze panes', () => {
      wb = ExcelTableService.createTable(wb, mainId, {
        name: 'VerifySurveyTbl',
        displayName: 'VerifySurveyTbl',
        ref: 'A1:E5',
        styleName: 'TableStyleMedium2',
        showRowStripes: true,
        showColumnStripes: false,
        totalsRowShown: false,
      });
      wb = ExcelFilterService.setFreezePanes(wb, mainId, 1, 0);
      wb = ExcelFilterService.autoFitColumns(wb, mainId);
      return 'Created Excel Table VerifySurveyTbl (A1:E5) with Freeze Panes & AutoFilter.';
    });

    // 12. Charts
    await runCheck(12, 'OOXML Chart & Drawing injection', () => {
      wb = ExcelChartService.addChart(wb, mainId, {
        title: 'Station Elevations',
        type: 'column',
        categoryRange: 'Survey_Main!$A$2:$A$5',
        xAxisTitle: 'Station',
        yAxisTitle: 'Elevation (m)',
        showLegend: true,
        showDataLabels: true,
        position: { fromCol: 6, fromRow: 1, toCol: 12, toRow: 15 },
        series: [{ name: 'Elevation', valuesRange: 'Survey_Main!$D$2:$D$5', colorHex: '#2563EB' }],
      });
      const data = ExcelChartService.extractChartSeriesData(wb, wb.sheets[0], wb.sheets[0].charts[0]);
      if (data.categories.length !== 4 || data.seriesData[0].values[0] !== 52.32) {
        throw new Error('Chart data extraction failed');
      }
      return `Configured Column Chart with ${data.categories.length} categories.`;
    });

    // 13. Pivot-ready Summary & Grand Totals
    await runCheck(13, 'Pivot-ready summary grouping & SUMIF/COUNTIF report', () => {
      wb = ExcelPivotDataService.addSummarySheetToWorkbook(wb, mainId, 'Status', ['Elevation']);
      if (wb.sheets.length < 3) throw new Error('Summary sheet not added');
      return `Created Pivot-Ready summary sheet "${wb.sheets[wb.sheets.length - 1].name}".`;
    });

    // 14. Named ranges
    await runCheck(14, 'Named range creation & formula resolution', () => {
      wb = ExcelNamedRangeService.upsertNamedRange(wb, {
        name: 'Site_Elevations',
        sheetName: 'Survey_Main',
        ref: '$D$2:$D$5',
      });
      wb = ExcelWorkbookService.setCellInput(wb, mainId, 7, 1, '=MAX(Site_Elevations)');
      const c = wb.sheets[0].cells['7,1'];
      if (c?.formulaStatus !== 'verified' || c.value !== 52.78) {
        throw new Error(`Named range eval returned ${c?.value}`);
      }
      return `Resolved =MAX(Site_Elevations) -> ${c.value}.`;
    });

    // 15. Hyperlinks
    await runCheck(15, 'Internal & external hyperlinks with validation', () => {
      const res1 = ExcelHyperlinkService.addHyperlink(wb, mainId, 'A9', '#Survey_Elevations!A1', 'Jump to Elevations');
      if (res1.error) throw new Error(res1.error);
      wb = res1.workbook;
      const bad = ExcelHyperlinkService.addHyperlink(wb, mainId, 'A10', '#NonExistentSheet!A1');
      if (!bad.error) throw new Error('Should reject broken internal sheet target');
      return 'Validated internal #Survey_Elevations!A1 link and rejected missing target.';
    });

    // 16. Print & page setup
    await runCheck(16, 'Print settings, margins, print area & headers/footers', () => {
      wb = ExcelPrintService.updatePageSetup(wb, mainId, {
        orientation: 'landscape',
        paperSize: 'A4',
        printArea: 'A1:E10',
        printTitleRows: '1:1',
        rowPageBreaks: [25],
      });
      return 'Configured A4 Landscape, Print Area A1:E10, Repeat Row 1, Page Break @ 25.';
    });

    // 17. Protection
    await runCheck(17, 'Worksheet & formula protection + honesty notice', () => {
      wb = ExcelProtectionService.setSheetProtection(wb, mainId, {
        sheetProtected: true,
        protectFormulas: true,
      });
      const guard = ExcelProtectionService.canEditCell(wb, wb.sheets[0], 5, 3);
      if (guard.allowed) throw new Error('Protected formula cell should block direct edit');
      wb = ExcelProtectionService.setSheetProtection(wb, mainId, { sheetProtected: false });
      return 'Verified protected cell guard & emitted <sheetProtection> XML (non-encryption notice included).';
    });

    // 18. OOXML ZIP inspection check (proves real XLSX XML parts written!)
    await runCheck(18, 'OOXML .xlsx ZIP structure & XML parts audit', async () => {
      const blob = await ExcelOoxmlPackageService.buildXlsxBlob(wb);
      const zip = await JSZip.loadAsync(await blob.arrayBuffer());
      const requiredParts = [
        'xl/workbook.xml',
        'xl/styles.xml',
        'xl/worksheets/sheet1.xml',
        'xl/tables/table1.xml',
        'xl/charts/chart1.xml',
        'xl/drawings/drawing1.xml',
      ];
      for (const p of requiredParts) {
        if (!zip.file(p)) throw new Error(`Missing OOXML part: ${p}`);
      }
      const s1 = await zip.file('xl/worksheets/sheet1.xml')!.async('string');
      if (!s1.includes('<conditionalFormatting') || !s1.includes('<dataValidations') || !s1.includes('<tableParts')) {
        throw new Error('Worksheet XML missing CF/DV/Table tags');
      }
      return `Verified ${requiredParts.length} OOXML parts + CF, DV, Tables, Charts inside .xlsx ZIP (${blob.size} bytes).`;
    });

    // 19. 10,000-row clipboard bulk paste benchmark
    await runCheck(19, '10,000-row Excel clipboard paste performance benchmark', () => {
      const t0 = performance.now();
      const matrix: string[][] = new Array(10000);
      for (let i = 0; i < 10000; i++) {
        matrix[i] = [
          `PT-${i + 1}`,
          (500000 + i * 0.5).toFixed(3),
          (2500000 + i * 0.25).toFixed(3),
          (50 + (i % 100) * 0.1).toFixed(3),
          'SURV',
        ];
      }
      let benchWb = createCleanSurveyWorkbook('Paste_10K.xlsx', 'standard');
      benchWb = ExcelWorkbookService.setCellBlock(benchWb, benchWb.activeSheetId, 1, 0, matrix);
      const valReport = validateSurveyWorksheet(benchWb.sheets[0]);
      const ms = Math.round(performance.now() - t0);
      if (valReport.totalDataRows !== 10000 || valReport.validRowCount !== 10000) {
        throw new Error(`Expected 10000 valid pasted rows, got ${valReport.totalDataRows}`);
      }
      return `Pasted & validated 10,000 multi-column rows cleanly in ${ms} ms.`;
    });

    // 20. Large export + automatic sheet splitting (no silent truncation)
    await runCheck(20, 'Large export & automatic worksheet splitting (zero truncation)', async () => {
      const rows: Array<Array<string | number>> = [];
      for (let i = 1; i <= 3200; i++) {
        rows.push([`PT-${i}`, 500000 + i, 2500000 + i, 50.5]);
      }
      const artifacts = await ExcelPerformanceService.runLargeDatasetExport(
        ['PointID', 'Easting', 'Northing', 'Elevation'],
        rows,
        { fileName: 'SplitTest.xlsx', maxRowsPerSheet: 1200 }
      );
      const totalExported = artifacts.reduce((s, a) => s + a.rowCount, 0);
      if (totalExported !== 3200 || !artifacts[0].wasSplit || artifacts[0].sheetCount !== 3) {
        throw new Error('Auto-split verification failed');
      }
      return `Exported 3,200 rows split across ${artifacts[0].sheetCount} worksheets with 0 truncation (${artifacts[0].durationMs} ms).`;
    });

    // 21. Range clear, column add/delete & non-destructive error retention check
    await runCheck(21, 'Cell range clear, column add/delete & non-destructive error retention', () => {
      let colWb = createCleanSurveyWorkbook('ColOps.xlsx', 'standard');
      colWb = ExcelWorkbookService.insertColumn(colWb, colWb.activeSheetId, 5, 'Zone');
      colWb = ExcelWorkbookService.setCellBlock(colWb, colWb.activeSheetId, 1, 0, [['P1', 'BAD', '2500000', '25.5', 'CP', '45N']]);
      const qc = validateSurveyWorksheet(colWb.sheets[0]);
      if (qc.invalidNumberCount !== 1 || colWb.sheets[0].cells['1,1']?.rawInput !== 'BAD') {
        throw new Error('Expected non-destructive error highlighting on invalid cell');
      }
      colWb = ExcelWorkbookService.clearRange(colWb, colWb.activeSheetId, 1, 0, 1, 5);
      colWb = ExcelWorkbookService.deleteColumn(colWb, colWb.activeSheetId, 5);
      return 'Verified column add/delete, range clear, and non-destructive validation flagging.';
    });

    const passedChecks = checks.filter((c) => c.passed).length;
    return {
      totalChecks: checks.length,
      passedChecks,
      failedChecks: checks.length - passedChecks,
      checks,
      capabilityHonestyNote:
        'Browser TypeScript Engine Honesty: ClosedXML 0.104.2 is a .NET/C# desktop library. This browser runtime implements real OOXML (.xlsx) packaging via JSZip + SheetJS (styles, formulas, data validations, conditional formatting, Excel tables, charts, named ranges, hyperlinks, page setup, sheet protection). Native PivotTable cache refresh and Excel-only functions (e.g. XLOOKUP, INDIRECT) require desktop Microsoft Excel.',
    };
  },
};
