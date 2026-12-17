import { cellKey, ExcelFormulaService } from './ExcelFormulaService';
import {
  ExcelCellModel,
  ExcelCellStyle,
  ExcelWorkbookModel,
  ExcelWorksheetModel,
} from './types';

export interface SurveyWorkflowPreset {
  id: 'standard' | 'traverse' | 'alignment' | 'coords_geo';
  label: string;
  description: string;
  headers: string[];
}

export const SURVEY_WORKFLOW_PRESETS: SurveyWorkflowPreset[] = [
  {
    id: 'standard',
    label: 'Standard Survey Coordinates',
    description: 'Point No., Easting, Northing, Elevation, Description',
    headers: ['Point No.', 'Easting', 'Northing', 'Elevation', 'Description'],
  },
  {
    id: 'traverse',
    label: 'Traverse & Total Station',
    description: 'Station setup, horizontal angle/distance, ENZ & description',
    headers: ['Point No.', 'Occupied Stn', 'Horiz. Angle', 'Horiz. Dist', 'Easting', 'Northing', 'Elevation', 'Description'],
  },
  {
    id: 'alignment',
    label: 'Road Alignment & Chainage',
    description: 'Chainage, Point No., Easting, Northing, Elevation, Offset, Description',
    headers: ['Chainage', 'Point No.', 'Easting', 'Northing', 'Elevation', 'Offset', 'Description'],
  },
  {
    id: 'coords_geo',
    label: 'Coordinate Transformation (UTM / Lat-Lon)',
    description: 'Point No., Easting, Northing, Latitude, Longitude, Elevation, Description',
    headers: ['Point No.', 'Easting', 'Northing', 'Latitude', 'Longitude', 'Elevation', 'Description'],
  },
];

export interface ParsedClipboardMatrix {
  rows: string[][];
  delimiter: '\t' | ',' | ';' | 'spaces' | 'single';
  columnCount: number;
  hasHeaderRow: boolean;
}

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch === sep) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function looksLikeHeaderRow(cells: string[]): boolean {
  if (cells.length === 0) return false;
  const headerKeywords = /^(point|pt|stn|station|easting|east|northing|north|elevation|elev|rl|description|desc|remarks?|code|latitude|lat|longitude|lon|lng|chainage|bs|is|fs|distance|dist|offset|zone|x|y|z)$/i;
  let keywordHits = 0;
  let numericCount = 0;
  for (const c of cells) {
    const t = c.trim();
    if (!t) continue;
    if (/^-?\d+(\.\d+)?$/.test(t)) numericCount++;
    const tokens = t.replace(/[^a-zA-Z0-9\s]/g, ' ').split(/\s+/);
    if (tokens.some((tok) => headerKeywords.test(tok))) keywordHits++;
  }
  return keywordHits >= 2 && numericCount === 0;
}

/**
 * Parses clipboard text copied directly from Microsoft Excel, LibreOffice Calc,
 * Google Sheets, or tabular plain text without requiring file import.
 */
export function parseTabularClipboardText(rawText: string): ParsedClipboardMatrix {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rawLines = normalized.split('\n');
  // Trim trailing completely empty line often appended by Excel copy
  while (rawLines.length > 0 && rawLines[rawLines.length - 1] === '') {
    rawLines.pop();
  }
  if (rawLines.length === 0) {
    return { rows: [], delimiter: 'single', columnCount: 0, hasHeaderRow: false };
  }

  const sample = rawLines.slice(0, 10).join('\n');
  let delimiter: ParsedClipboardMatrix['delimiter'] = 'single';
  if (sample.includes('\t')) {
    delimiter = '\t';
  } else if (rawLines[0].includes(',') && splitCsvLine(rawLines[0], ',').length > 1) {
    delimiter = ',';
  } else if (rawLines[0].includes(';') && splitCsvLine(rawLines[0], ';').length > 1) {
    delimiter = ';';
  } else if (/\s{2,}/.test(rawLines[0].trim())) {
    delimiter = 'spaces';
  }

  const rows: string[][] = new Array(rawLines.length);
  let maxCols = 1;
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    let cols: string[];
    if (delimiter === '\t') {
      cols = line.split('\t');
    } else if (delimiter === ',' || delimiter === ';') {
      cols = splitCsvLine(line, delimiter);
    } else if (delimiter === 'spaces') {
      cols = line.trim().split(/\s{2,}/);
    } else {
      cols = [line];
    }
    if (cols.length > maxCols) maxCols = cols.length;
    rows[i] = cols;
  }

  return {
    rows,
    delimiter,
    columnCount: maxCols,
    hasHeaderRow: looksLikeHeaderRow(rows[0] || []),
  };
}

export function formatMatrixAsTsv(matrix: Array<Array<string | number | boolean | null | undefined>>): string {
  return matrix
    .map((r) =>
      r
        .map((val) => {
          const s = val === null || val === undefined ? '' : String(val);
          return s.includes('\t') || s.includes('\n') ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join('\t')
    )
    .join('\n');
}

export type ValidationIssueKind =
  | 'MISSING_POINT_NO'
  | 'DUPLICATE_POINT_ID'
  | 'MISSING_EASTING'
  | 'MISSING_NORTHING'
  | 'INVALID_EASTING'
  | 'INVALID_NORTHING'
  | 'INVALID_ELEVATION'
  | 'DUPLICATE_COORDINATES';

export interface SurveyValidationIssue {
  row: number; // 0-indexed sheet row
  col: number;
  excelRowNumber: number; // 1-indexed
  kind: ValidationIssueKind;
  message: string;
}

export interface SurveySheetValidationReport {
  totalDataRows: number;
  validRowCount: number;
  errorRowIndices: number[];
  duplicatePointCount: number;
  missingFieldCount: number;
  invalidNumberCount: number;
  duplicateCoordCount: number;
  cellErrors: Record<string, string>; // key = "r,c"
  issues: SurveyValidationIssue[];
  detectedColumns: {
    pointCol: number;
    eastingCol: number;
    northingCol: number;
    elevationCol: number;
    descCol: number;
  };
}

function findHeaderColumn(headers: string[], patterns: RegExp[]): number {
  for (const pat of patterns) {
    const idx = headers.findIndex((h) => pat.test(h.trim()));
    if (idx >= 0) return idx;
  }
  return -1;
}

/**
 * Validates survey coordinate rows non-destructively inside the live spreadsheet.
 * Never deletes or alters user-entered data.
 */
export function validateSurveyWorksheet(sheet: ExcelWorksheetModel): SurveySheetValidationReport {
  const cellErrors: Record<string, string> = {};
  const issues: SurveyValidationIssue[] = [];
  const errorRowSet = new Set<number>();

  // Scan keys to discover max populated row & headers
  let maxRow = 0;
  let maxCol = Math.max(4, sheet.colCount - 1);
  const populatedRowSet = new Set<number>();
  for (const key of Object.keys(sheet.cells)) {
    const c = sheet.cells[key];
    if (!c || (c.rawInput === '' && (c.value === '' || c.value === null || c.value === undefined))) continue;
    const comma = key.indexOf(',');
    const r = Number(key.slice(0, comma));
    const col = Number(key.slice(comma + 1));
    if (r > maxRow) maxRow = r;
    if (col > maxCol) maxCol = col;
    if (r >= 1) populatedRowSet.add(r);
  }

  const headers: string[] = [];
  for (let c = 0; c <= maxCol; c++) {
    const cell = sheet.cells[cellKey(0, c)];
    headers.push(cell?.value !== null && cell?.value !== undefined ? String(cell.value) : '');
  }

  const pointCol = findHeaderColumn(headers, [/^point/i, /^pt/i, /station/i, /stn/i, /name/i, /^id$/i]);
  const eastingCol = findHeaderColumn(headers, [/^easting/i, /^e$/i, /^x$/i, /\(x\)/i, /lon/i]);
  const northingCol = findHeaderColumn(headers, [/^northing/i, /^n$/i, /^y$/i, /\(y\)/i, /lat/i]);
  const elevationCol = findHeaderColumn(headers, [/elev/i, /^rl$/i, /^z$/i, /level/i, /known.*rl/i]);
  const descCol = findHeaderColumn(headers, [/desc/i, /remark/i, /code/i, /note/i, /layer/i]);

  const isLevelBook = false;

  const seenPointIds = new Map<string, number>();
  const seenCoords = new Map<string, number>();

  let duplicatePointCount = 0;
  let missingFieldCount = 0;
  let invalidNumberCount = 0;
  let duplicateCoordCount = 0;

  const sortedRows = Array.from(populatedRowSet).sort((a, b) => a - b);

  const pushError = (row: number, col: number, kind: ValidationIssueKind, message: string) => {
    const k = cellKey(row, Math.max(0, col));
    cellErrors[k] = cellErrors[k] ? `${cellErrors[k]}; ${message}` : message;
    errorRowSet.add(row);
    if (issues.length < 300) {
      issues.push({ row, col: Math.max(0, col), excelRowNumber: row + 1, kind, message });
    }
  };

  for (const r of sortedRows) {
    const getCellStr = (col: number): string => {
      if (col < 0) return '';
      const cell = sheet.cells[cellKey(r, col)];
      if (!cell) return '';
      if (cell.formula && cell.formulaStatus === 'error') return '#ERR';
      const val = cell.value !== null && cell.value !== undefined && cell.value !== '' ? cell.value : cell.rawInput;
      return String(val ?? '').trim();
    };

    const ptVal = pointCol >= 0 ? getCellStr(pointCol) : '';
    if (pointCol >= 0) {
      if (!ptVal) {
        missingFieldCount++;
        pushError(r, pointCol, 'MISSING_POINT_NO', `Row ${r + 1}: Missing Point No.`);
      } else {
        const norm = ptVal.toUpperCase();
        const firstRow = seenPointIds.get(norm);
        if (firstRow !== undefined) {
          duplicatePointCount++;
          pushError(r, pointCol, 'DUPLICATE_POINT_ID', `Row ${r + 1}: Duplicate Point ID "${ptVal}" (first at Row ${firstRow + 1})`);
        } else {
          seenPointIds.set(norm, r);
        }
      }
    }

    if (!isLevelBook) {
      let eNum: number | null = null;
      let nNum: number | null = null;

      if (eastingCol >= 0) {
        const eStr = getCellStr(eastingCol);
        if (!eStr) {
          missingFieldCount++;
          pushError(r, eastingCol, 'MISSING_EASTING', `Row ${r + 1}: Missing Easting value`);
        } else {
          const parsed = Number(eStr);
          if (!Number.isFinite(parsed)) {
            invalidNumberCount++;
            pushError(r, eastingCol, 'INVALID_EASTING', `Row ${r + 1}: Invalid numeric Easting "${eStr}"`);
          } else {
            eNum = parsed;
          }
        }
      }

      if (northingCol >= 0) {
        const nStr = getCellStr(northingCol);
        if (!nStr) {
          missingFieldCount++;
          pushError(r, northingCol, 'MISSING_NORTHING', `Row ${r + 1}: Missing Northing value`);
        } else {
          const parsed = Number(nStr);
          if (!Number.isFinite(parsed)) {
            invalidNumberCount++;
            pushError(r, northingCol, 'INVALID_NORTHING', `Row ${r + 1}: Invalid numeric Northing "${nStr}"`);
          } else {
            nNum = parsed;
          }
        }
      }

      if (eNum !== null && nNum !== null) {
        const coordKey = `${eNum.toFixed(3)},${nNum.toFixed(3)}`;
        const firstCoordRow = seenCoords.get(coordKey);
        if (firstCoordRow !== undefined) {
          duplicateCoordCount++;
          pushError(
            r,
            eastingCol,
            'DUPLICATE_COORDINATES',
            `Row ${r + 1}: Duplicate coordinates (${coordKey}) matching Row ${firstCoordRow + 1}`
          );
        } else {
          seenCoords.set(coordKey, r);
        }
      }
    }

    if (elevationCol >= 0) {
      const zStr = getCellStr(elevationCol);
      if (zStr) {
        const parsedZ = Number(zStr);
        if (!Number.isFinite(parsedZ)) {
          invalidNumberCount++;
          pushError(r, elevationCol, 'INVALID_ELEVATION', `Row ${r + 1}: Invalid numeric Elevation "${zStr}"`);
        }
      }
    }
  }

  const totalDataRows = sortedRows.length;
  const errorRowIndices = Array.from(errorRowSet).sort((a, b) => a - b);
  return {
    totalDataRows,
    validRowCount: Math.max(0, totalDataRows - errorRowIndices.length),
    errorRowIndices,
    duplicatePointCount,
    missingFieldCount,
    invalidNumberCount,
    duplicateCoordCount,
    cellErrors,
    issues,
    detectedColumns: {
      pointCol,
      eastingCol,
      northingCol,
      elevationCol,
      descCol,
    },
  };
}

const DEFAULT_HEADER_STYLE: ExcelCellStyle = {
  bold: true,
  fontColor: '#F5F7FA',
  fillColor: '#134B96',
  hAlign: 'left',
  borderStyle: 'thin',
  borderColor: '#34495C',
};

/**
 * Creates a clean survey spreadsheet workbook with configured headers ONLY and
 * zero pre-populated sample coordinates.
 */
export function createCleanSurveyWorkbook(
  fileName = 'Survey_Data_Sheet.xlsx',
  presetId: SurveyWorkflowPreset['id'] = 'standard'
): ExcelWorkbookModel {
  const preset = SURVEY_WORKFLOW_PRESETS.find((p) => p.id === presetId) || SURVEY_WORKFLOW_PRESETS[0];
  const now = new Date().toISOString();
  const sheetId = `ws-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const cells: Record<string, ExcelCellModel> = {};
  const colWidths: Record<number, number> = {};

  preset.headers.forEach((h, colIdx) => {
    cells[cellKey(0, colIdx)] = {
      rawInput: h,
      value: h,
      formulaStatus: 'none',
      style: { ...DEFAULT_HEADER_STYLE },
    };
    colWidths[colIdx] = /easting|northing|description|remarks/i.test(h) ? 18 : 14;
  });

  const sheet: ExcelWorksheetModel = {
    id: sheetId,
    name: 'Survey_Data',
    tabColor: '#078BEE',
    hiddenState: 'visible',
    rowCount: 150,
    colCount: Math.max(10, preset.headers.length + 3),
    freezePanes: { row: 1, col: 0 },
    colWidths,
    rowHeights: {},
    mergedRanges: [],
    cells,
    dataValidations: [],
    conditionalFormats: [],
    tables: [],
    autoFilter: null,
    charts: [],
    hyperlinks: [],
    pageSetup: {
      paperSize: 'A4',
      orientation: 'landscape',
      marginTopIn: 0.75,
      marginBottomIn: 0.75,
      marginLeftIn: 0.6,
      marginRightIn: 0.6,
      marginHeaderIn: 0.3,
      marginFooterIn: 0.3,
      printTitleRows: '1:1',
      rowPageBreaks: [],
      headerText: '&LEngineering Survey Suite v1.0&R&F',
      footerText: '&L&D &T&RPage &P of &N',
      fitToWidth: 1,
      fitToHeight: 0,
      gridLines: true,
    },
    protection: {
      sheetProtected: false,
      allowSelectLockedCells: true,
      allowSelectUnlockedCells: true,
      allowSort: true,
      allowAutoFilter: true,
      allowFormatCells: false,
      protectFormulas: false,
      disclaimerAcceptedNote:
        'Worksheet/workbook protection locks UI editing in Excel; it is NOT cryptographic encryption or strong security.',
    },
  };

  return {
    id: `wb-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    fileName: fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx`,
    sourceFormat: 'XLSX',
    isOpen: true,
    dirty: false,
    lastSavedAt: null,
    activeSheetId: sheetId,
    properties: {
      title: fileName.replace(/\.xlsx$/i, ''),
      subject: 'Engineering Survey Data Entry Sheet',
      author: 'Survey Engineer',
      company: 'Engineering Survey Suite v1.0',
      keywords: 'Survey, Coordinates, Levelling, Alignment',
      comments: 'Manual and clipboard-entered survey worksheet.',
      createdAt: now,
      modifiedAt: now,
    },
    workbookProtected: false,
    workbookStructureLocked: false,
    sheets: [sheet],
    namedRanges: [],
    importWarnings: [],
  };
}

export function applyWorkflowPresetColumns(
  wb: ExcelWorkbookModel,
  sheetId: string,
  presetId: SurveyWorkflowPreset['id']
): ExcelWorkbookModel {
  const preset = SURVEY_WORKFLOW_PRESETS.find((p) => p.id === presetId) || SURVEY_WORKFLOW_PRESETS[0];
  const nextSheets = wb.sheets.map((s) => {
    if (s.id !== sheetId) return s;
    const nextCells = { ...s.cells };
    const nextWidths = { ...s.colWidths };
    // Clear existing row 0 headers up to max colCount
    for (let c = 0; c < Math.max(s.colCount, preset.headers.length); c++) {
      delete nextCells[cellKey(0, c)];
    }
    preset.headers.forEach((h, c) => {
      nextCells[cellKey(0, c)] = {
        rawInput: h,
        value: h,
        formulaStatus: 'none',
        style: { ...DEFAULT_HEADER_STYLE },
      };
      nextWidths[c] = /easting|northing|description|remarks/i.test(h) ? 18 : 14;
    });
    return {
      ...s,
      freezePanes: { row: 1, col: 0 },
      colCount: Math.max(s.colCount, preset.headers.length + 2),
      colWidths: nextWidths,
      cells: nextCells,
    };
  });
  return ExcelFormulaService ? { ...wb, dirty: true, sheets: nextSheets } : wb;
}

export const SpreadsheetClipboardService = {
  parseTabularClipboardText,
  formatMatrixAsTsv,
  validateSurveyWorksheet,
  createCleanSurveyWorkbook,
  applyWorkflowPresetColumns,
};
