import {
  ExcelCellFormattingService,
  ExcelChartService,
  ExcelConditionalFormattingService,
  ExcelDataValidationService,
  ExcelHyperlinkService,
  ExcelNamedRangeService,
  ExcelPivotDataService,
  ExcelPrintService,
  ExcelTableService,
  ExcelWorkbookService,
  ExcelWorksheetService,
} from './ExcelCoreServices';
import { colIndexToLetters } from './ExcelFormulaService';
import { ExcelWorkbookModel } from './types';

export interface EngineeringReportInput {
  projectName: string;
  projectId: string;
  crsLabel: string;
  sourceTool: string;
  headers: string[];
  rows: Array<Array<string | number | boolean | null>>;
  groupByColumn?: string;
  numericSummaryColumn?: string;
  statusColumnName?: string;
}

export const ExcelReportService = {
  buildEngineeringReportWorkbook(input: EngineeringReportInput): ExcelWorkbookModel {
    let wb = ExcelWorkbookService.createWorkbook(
      `${input.projectId}_Engineering_Report.xlsx`,
      ['Executive_Summary'],
      {
        title: `${input.projectName} — Engineering Report`,
        subject: `${input.sourceTool} Output & Audit Report`,
        author: 'Engineering Survey Suite v1.0',
        keywords: `${input.projectId},${input.sourceTool},${input.crsLabel}`,
      }
    );

    const execId = wb.sheets[0].id;
    const summaryRows: Array<Array<string | number>> = [
      ['Project Name', input.projectName],
      ['Project ID', input.projectId],
      ['Source Module', input.sourceTool],
      ['Coordinate Reference System', input.crsLabel],
      ['Total Exported Records', input.rows.length],
      ['Generated Timestamp', new Date().toLocaleString()],
      ['Quick Navigation', 'Open Survey_Data worksheet'],
    ];
    wb.sheets[0] = ExcelWorkbookService.populateMatrix(
      wb.sheets[0],
      ['Engineering Report Parameter', 'Value / Summary'],
      summaryRows
    );
    wb = ExcelWorksheetService.setTabColor(wb, execId, '#0F766E');
    wb = ExcelCellFormattingService.applyStyleToRange(wb, execId, 'A1:A7', { bold: true, fillColor: '#EFF6FF' });

    // Detailed Dataset Sheet
    wb = ExcelWorksheetService.addSheet(wb, 'Survey_Data');
    const dataSheetId = wb.activeSheetId;
    wb.sheets = wb.sheets.map((s) =>
      s.id === dataSheetId ? ExcelWorkbookService.populateMatrix(s, input.headers, input.rows) : s
    );
    wb = ExcelWorksheetService.setTabColor(wb, dataSheetId, '#1D4ED8');

    if (input.headers.length > 0 && input.rows.length > 0) {
      const lastCol = colIndexToLetters(input.headers.length - 1);
      const lastRow = input.rows.length + 1;
      wb = ExcelTableService.createTable(wb, dataSheetId, {
        name: 'EngineeringDataTable',
        displayName: 'EngineeringDataTable',
        ref: `A1:${lastCol}${lastRow}`,
        styleName: 'TableStyleMedium9',
        showRowStripes: true,
        showColumnStripes: false,
        totalsRowShown: false,
      });
      wb = ExcelNamedRangeService.upsertNamedRange(wb, {
        name: 'Primary_Dataset',
        sheetName: 'Survey_Data',
        ref: `$A$2:$${lastCol}$${lastRow}`,
      });
    }

    // Optional Pivot-ready Summary + Chart
    if (input.groupByColumn && input.headers.includes(input.groupByColumn)) {
      const valueCols = input.numericSummaryColumn && input.headers.includes(input.numericSummaryColumn)
        ? [input.numericSummaryColumn]
        : [];
      wb = ExcelPivotDataService.addSummarySheetToWorkbook(wb, dataSheetId, input.groupByColumn, valueCols);
      const sumSheet = wb.sheets[wb.sheets.length - 1];
      const matrix = ExcelWorkbookService.extractSheetMatrix(sumSheet);
      if (matrix.rows.length > 0) {
        const endRow = Math.min(matrix.rows.length + 1, 16);
        wb = ExcelChartService.addChart(wb, sumSheet.id, {
          title: `Distribution by ${input.groupByColumn}`,
          type: 'column',
          categoryRange: `${sumSheet.name}!$A$2:$A$${endRow}`,
          xAxisTitle: input.groupByColumn,
          yAxisTitle: 'Record Count',
          showLegend: false,
          showDataLabels: true,
          position: { fromCol: 0, fromRow: endRow + 2, toCol: 6, toRow: endRow + 16 },
          series: [{ name: 'Count', valuesRange: `${sumSheet.name}!$B$2:$B$${endRow}`, colorHex: '#1D4ED8' }],
        });
      }
    }

    // Validation CF if status column present
    if (input.statusColumnName) {
      const stIdx = input.headers.indexOf(input.statusColumnName);
      if (stIdx >= 0 && input.rows.length > 0) {
        const colLet = colIndexToLetters(stIdx);
        const range = `${colLet}2:${colLet}${input.rows.length + 1}`;
        wb = ExcelDataValidationService.addRule(wb, dataSheetId, {
          sqref: range,
          type: 'list',
          formula1: 'Valid,Warning,Error',
        });
        wb = ExcelConditionalFormattingService.addRule(wb, dataSheetId, {
          sqref: range,
          type: 'equal',
          formula1: 'Valid',
          priority: 1,
          fillColor: '#DCFCE7',
          fontColor: '#166534',
          bold: true,
        });
        wb = ExcelConditionalFormattingService.addRule(wb, dataSheetId, {
          sqref: range,
          type: 'equal',
          formula1: 'Warning',
          priority: 2,
          fillColor: '#FEF9C3',
          fontColor: '#854D0E',
          bold: true,
        });
        wb = ExcelConditionalFormattingService.addRule(wb, dataSheetId, {
          sqref: range,
          type: 'equal',
          formula1: 'Error',
          priority: 3,
          fillColor: '#FEE2E2',
          fontColor: '#991B1B',
          bold: true,
        });
      }
    }

    wb = ExcelHyperlinkService.addHyperlink(wb, execId, 'B8', '#Survey_Data!A1', 'Jump to Survey_Data').workbook;
    wb = ExcelPrintService.updatePageSetup(wb, dataSheetId, {
      orientation: 'landscape',
      paperSize: 'A4',
      fitToWidth: 1,
      fitToHeight: 0,
    });

    wb = ExcelWorkbookService.setActiveSheet(wb, dataSheetId);
    wb = ExcelWorkbookService.recalculateAll(wb);
    wb.dirty = false;
    return wb;
  },
};
