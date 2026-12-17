export type ExcelFileFormat = 'XLSX' | 'XLS' | 'CSV' | 'TXT';

export type HorizontalAlign = 'left' | 'center' | 'right';
export type VerticalAlign = 'top' | 'middle' | 'bottom';
export type BorderStyleKind = 'none' | 'thin' | 'medium' | 'thick' | 'dashed' | 'dotted';

export interface ExcelCellStyle {
  fontName?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  fontColor?: string; // #RRGGBB
  fillColor?: string; // #RRGGBB
  hAlign?: HorizontalAlign;
  vAlign?: VerticalAlign;
  wrapText?: boolean;
  indent?: number;
  borderStyle?: BorderStyleKind;
  borderColor?: string;
  numberFormat?: string; // e.g. 'General', '0.000', '#,##0.00', '0.00%', 'yyyy-mm-dd', '$#,##0.00', '0.00E+00'
}

export type FormulaEvalStatus = 'none' | 'verified' | 'deferred' | 'error';

export interface ExcelCellModel {
  rawInput: string;
  value: string | number | boolean | null;
  formula?: string; // stored without leading '=' in OOXML, normalized with or without '=' in helpers
  formulaStatus?: FormulaEvalStatus;
  formulaMessage?: string;
  style?: ExcelCellStyle;
  locked?: boolean;
}

export type ValidationRuleType =
  | 'whole'
  | 'decimal'
  | 'list'
  | 'date'
  | 'time'
  | 'textLength'
  | 'custom';

export type ValidationOperator =
  | 'between'
  | 'notBetween'
  | 'equal'
  | 'notEqual'
  | 'greaterThan'
  | 'lessThan'
  | 'greaterThanOrEqual'
  | 'lessThanOrEqual';

export interface ExcelDataValidationRule {
  id: string;
  sqref: string; // e.g. "C2:C500"
  type: ValidationRuleType;
  operator?: ValidationOperator;
  formula1: string; // comma list for 'list' (e.g. "Active,Completed,Archived") or min value
  formula2?: string;
  allowBlank?: boolean;
  showInputMessage?: boolean;
  inputTitle?: string;
  inputMessage?: string;
  showErrorMessage?: boolean;
  errorStyle?: 'stop' | 'warning' | 'information';
  errorTitle?: string;
  errorMessage?: string;
}

export type ConditionalRuleType =
  | 'greaterThan'
  | 'lessThan'
  | 'equal'
  | 'between'
  | 'duplicateValues'
  | 'uniqueValues'
  | 'containsBlanks'
  | 'notContainsBlanks'
  | 'containsText'
  | 'expression'
  | 'dataBar'
  | 'colorScale';

export interface ExcelConditionalFormatRule {
  id: string;
  sqref: string; // e.g. "G2:G100"
  type: ConditionalRuleType;
  priority: number;
  formula1?: string;
  formula2?: string;
  text?: string;
  fillColor?: string;
  fontColor?: string;
  bold?: boolean;
  barColor?: string;
  scaleMinColor?: string;
  scaleMidColor?: string;
  scaleMaxColor?: string;
  label?: string;
}

export interface ExcelTableSpec {
  id: string;
  name: string;
  displayName: string;
  ref: string; // e.g. "A1:F20"
  styleName:
    | 'TableStyleMedium2'
    | 'TableStyleMedium9'
    | 'TableStyleMedium4'
    | 'TableStyleLight9'
    | 'TableStyleDark1';
  showRowStripes: boolean;
  showColumnStripes: boolean;
  totalsRowShown: boolean;
}

export interface ExcelAutoFilterSpec {
  ref: string; // e.g. "A1:H50"
  columnFilters: Record<number, { mode: 'contains' | 'equals' | 'gt' | 'lt' | 'nonEmpty'; value: string }>;
}

export type ExcelChartType = 'column' | 'bar' | 'line' | 'pie' | 'doughnut' | 'scatter' | 'area' | 'combo';

export interface ExcelChartSeries {
  name: string;
  valuesRange: string; // e.g. "Sheet1!$C$2:$C$15"
  colorHex?: string;
}

export interface ExcelChartSpec {
  id: string;
  title: string;
  type: ExcelChartType;
  categoryRange: string; // e.g. "Sheet1!$A$2:$A$15"
  xAxisTitle?: string;
  yAxisTitle?: string;
  showLegend: boolean;
  showDataLabels: boolean;
  position: { fromCol: number; fromRow: number; toCol: number; toRow: number };
  series: ExcelChartSeries[];
}

export interface ExcelNamedRange {
  id: string;
  name: string;
  sheetName: string;
  ref: string; // e.g. "$B$2:$B$50"
  comment?: string;
}

export interface ExcelHyperlink {
  id: string;
  cellRef: string; // e.g. "A2"
  target: string; // https://... or #Sheet2!A1
  display?: string;
  tooltip?: string;
  isInternal: boolean;
}

export interface ExcelPageSetup {
  paperSize: 'A4' | 'A3' | 'Letter' | 'Legal';
  orientation: 'portrait' | 'landscape';
  marginTopIn: number;
  marginBottomIn: number;
  marginLeftIn: number;
  marginRightIn: number;
  marginHeaderIn: number;
  marginFooterIn: number;
  printArea?: string; // e.g. "A1:H40"
  printTitleRows?: string; // e.g. "1:1"
  rowPageBreaks: number[];
  headerText: string;
  footerText: string;
  fitToWidth: number;
  fitToHeight: number;
  gridLines: boolean;
}

export interface ExcelProtectionSpec {
  sheetProtected: boolean;
  passwordHint?: string;
  allowSelectLockedCells: boolean;
  allowSelectUnlockedCells: boolean;
  allowSort: boolean;
  allowAutoFilter: boolean;
  allowFormatCells: boolean;
  protectFormulas: boolean;
  disclaimerAcceptedNote: string;
}

export interface ExcelWorksheetModel {
  id: string;
  name: string;
  tabColor?: string;
  hiddenState: 'visible' | 'hidden' | 'veryHidden';
  rowCount: number;
  colCount: number;
  freezePanes: { row: number; col: number };
  colWidths: Record<number, number>; // 0-indexed col -> character width
  rowHeights: Record<number, number>; // 0-indexed row -> points
  mergedRanges: string[]; // e.g. ["A1:F1"]
  cells: Record<string, ExcelCellModel>; // key = "R,C" (0-indexed)
  dataValidations: ExcelDataValidationRule[];
  conditionalFormats: ExcelConditionalFormatRule[];
  tables: ExcelTableSpec[];
  autoFilter: ExcelAutoFilterSpec | null;
  charts: ExcelChartSpec[];
  hyperlinks: ExcelHyperlink[];
  pageSetup: ExcelPageSetup;
  protection: ExcelProtectionSpec;
}

export interface ExcelWorkbookProperties {
  title: string;
  subject: string;
  author: string;
  company: string;
  keywords: string;
  comments: string;
  createdAt: string;
  modifiedAt: string;
}

export interface ExcelWorkbookModel {
  id: string;
  fileName: string;
  sourceFormat: ExcelFileFormat;
  isOpen: boolean;
  dirty: boolean;
  lastSavedAt: string | null;
  activeSheetId: string;
  properties: ExcelWorkbookProperties;
  workbookProtected: boolean;
  workbookStructureLocked: boolean;
  sheets: ExcelWorksheetModel[];
  namedRanges: ExcelNamedRange[];
  importWarnings: string[];
  originalPreserveNote?: string;
}

export interface ExcelProgressMetrics {
  processed?: number;
  total?: number;
  ratePerSec?: number;
  chunkIndex?: number;
  chunkCount?: number;
  stage?: string;
}

export interface ExcelImportOptions {
  sheetName?: string;
  delimiter: ',' | '\t' | ';' | '|' | ' ';
  detectHeaders: boolean;
  headerRowIndex: number; // 1-indexed
  dataStartRowIndex: number; // 1-indexed
  detectDuplicates: boolean;
  preservePrecision: boolean;
  maxPreviewRows?: number;
  onProgress?: (pct: number, message: string, metrics?: ExcelProgressMetrics) => void;
  abortSignal?: AbortSignal;
}

export interface ExcelImportResult {
  workbook: ExcelWorkbookModel;
  fileName: string;
  format: ExcelFileFormat;
  sheetNames: string[];
  selectedSheetName: string;
  headers: string[];
  totalRowsImported: number;
  duplicateRowIndices: number[];
  detectedColumnTypes: Record<string, 'number' | 'date' | 'boolean' | 'formula' | 'text'>;
  formulaCellsDetected: number;
  blankCellsCount: number;
  durationMs: number;
  warnings: string[];
}

export interface ExcelLargeExportOptions {
  fileName: string;
  maxRowsPerSheet: number; // Excel hard cap 1,048,576; configurable lower for responsive batching
  maxSheetsPerWorkbook?: number;
  onProgress?: (pct: number, message: string, metrics?: ExcelProgressMetrics) => void;
  abortSignal?: AbortSignal;
}

export interface ExcelExportArtifact {
  fileName: string;
  blob: Blob;
  rowCount: number;
  sheetCount: number;
  wasSplit: boolean;
  splitReason?: string;
  durationMs: number;
}

export interface ExcelSummaryGroupResult {
  groupColumn: string;
  valueColumns: string[];
  rows: Array<{
    groupKey: string;
    count: number;
    sums: Record<string, number>;
    averages: Record<string, number>;
    mins: Record<string, number>;
    maxs: Record<string, number>;
  }>;
  grandTotalCount: number;
  grandSums: Record<string, number>;
}
