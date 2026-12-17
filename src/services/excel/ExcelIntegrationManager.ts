import {
  ExcelCellFormattingService,
  ExcelChartService,
  ExcelConditionalFormattingService,
  ExcelDataValidationService,
  ExcelExportService,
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
import { ExcelFormulaService } from './ExcelFormulaService';
import { ExcelReportService } from './ExcelReportService';
import { buildEngineeringExcelTemplate, ENGINEERING_EXCEL_TEMPLATES } from './ExcelTemplates';
import { ExcelVerificationService } from './ExcelVerificationService';
import { createCleanSurveyWorkbook, SpreadsheetClipboardService } from './SpreadsheetClipboardService';
import { ExcelWorkbookModel } from './types';

export interface ExcelToolHandoffPayload {
  title: string;
  fileName: string;
  sourceTool: string;
  sheetName: string;
  headers: string[];
  rows: Array<Array<string | number | boolean | null>>;
  groupByColumn?: string;
  numericColumn?: string;
}

class ExcelIntegrationManagerClass {
  private openWorkbooks: ExcelWorkbookModel[] = [];
  private activeWorkbookId: string | null = null;
  private listeners = new Set<() => void>();

  // Expose all central services as named capabilities
  public readonly importService = ExcelImportService;
  public readonly clipboardService = SpreadsheetClipboardService;
  public readonly exportService = ExcelExportService;
  public readonly workbookService = ExcelWorkbookService;
  public readonly worksheetService = ExcelWorksheetService;
  public readonly cellFormattingService = ExcelCellFormattingService;
  public readonly formulaService = ExcelFormulaService;
  public readonly dataValidationService = ExcelDataValidationService;
  public readonly conditionalFormattingService = ExcelConditionalFormattingService;
  public readonly chartService = ExcelChartService;
  public readonly tableService = ExcelTableService;
  public readonly filterService = ExcelFilterService;
  public readonly pivotDataService = ExcelPivotDataService;
  public readonly namedRangeService = ExcelNamedRangeService;
  public readonly hyperlinkService = ExcelHyperlinkService;
  public readonly printService = ExcelPrintService;
  public readonly protectionService = ExcelProtectionService;
  public readonly reportService = ExcelReportService;
  public readonly performanceService = ExcelPerformanceService;
  public readonly verificationService = ExcelVerificationService;

  constructor() {
    const initial = createCleanSurveyWorkbook('Survey_Data_Sheet.xlsx', 'standard');
    this.openWorkbooks = [initial];
    this.activeWorkbookId = initial.id;
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  getOpenWorkbooks(): ExcelWorkbookModel[] {
    return this.openWorkbooks;
  }

  getActiveWorkbook(): ExcelWorkbookModel {
    return this.openWorkbooks.find((w) => w.id === this.activeWorkbookId) || this.openWorkbooks[0];
  }

  setActiveWorkbookId(id: string): void {
    if (this.openWorkbooks.some((w) => w.id === id)) {
      this.activeWorkbookId = id;
      this.emit();
    }
  }

  updateActiveWorkbook(next: ExcelWorkbookModel): void {
    this.openWorkbooks = this.openWorkbooks.map((w) => (w.id === next.id ? next : w));
    this.activeWorkbookId = next.id;
    this.emit();
  }

  addAndActivateWorkbook(wb: ExcelWorkbookModel): void {
    const existingIdx = this.openWorkbooks.findIndex((w) => w.id === wb.id);
    if (existingIdx >= 0) {
      this.openWorkbooks = this.openWorkbooks.map((w) => (w.id === wb.id ? wb : w));
    } else {
      this.openWorkbooks = [wb, ...this.openWorkbooks].slice(0, 8);
    }
    this.activeWorkbookId = wb.id;
    this.emit();
  }

  closeWorkbookById(id: string): void {
    if (this.openWorkbooks.length <= 1) {
      const fresh = createCleanSurveyWorkbook('Survey_Data_Sheet.xlsx', 'standard');
      this.openWorkbooks = [fresh];
      this.activeWorkbookId = fresh.id;
      this.emit();
      return;
    }
    const nextList = this.openWorkbooks.filter((w) => w.id !== id);
    this.openWorkbooks = nextList;
    if (this.activeWorkbookId === id) {
      this.activeWorkbookId = nextList[0].id;
    }
    this.emit();
  }

  openTemplate(templateId: string): ExcelWorkbookModel {
    const wb = buildEngineeringExcelTemplate(templateId);
    this.addAndActivateWorkbook(wb);
    return wb;
  }

  openFromToolPayload(payload: ExcelToolHandoffPayload): ExcelWorkbookModel {
    const wb = ExcelReportService.buildEngineeringReportWorkbook({
      projectName: payload.title,
      projectId: payload.sourceTool.replace(/[^A-Za-z0-9]+/g, '_'),
      crsLabel: 'Active Project CRS',
      sourceTool: payload.sourceTool,
      headers: payload.headers,
      rows: payload.rows,
      groupByColumn: payload.groupByColumn,
      numericSummaryColumn: payload.numericColumn,
    });
    wb.fileName = payload.fileName.endsWith('.xlsx') ? payload.fileName : `${payload.fileName}.xlsx`;
    this.addAndActivateWorkbook(wb);
    return wb;
  }

  getTemplatesCatalog() {
    return ENGINEERING_EXCEL_TEMPLATES;
  }
}

export const ExcelIntegrationManager = new ExcelIntegrationManagerClass();
