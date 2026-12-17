import { CentralExchangeRecord } from '../autodesk/CentralImportExportService';
import { ExcelWorkbookService } from './ExcelCoreServices';
import { cellKey } from './ExcelFormulaService';
import { ExcelIntegrationManager } from './ExcelIntegrationManager';
import {
  applyWorkflowPresetColumns,
  parseTabularClipboardText,
  SurveyWorkflowPreset,
  validateSurveyWorksheet,
} from './SpreadsheetClipboardService';

export interface SheetSurveyPoint {
  rowIndex: number; // 1-indexed sheet row
  pointId: string;
  easting: string;
  northing: string;
  elevation: string;
  description: string;
  latitude: string;
  longitude: string;
}

export interface SheetDistancePair {
  fromId: string;
  e1: string;
  n1: string;
  toId: string;
  e2: string;
  n2: string;
}

function findColIndex(headers: string[], patterns: RegExp[], fallback = -1): number {
  for (const pat of patterns) {
    const idx = headers.findIndex((h) => pat.test(h.trim()));
    if (idx >= 0) return idx;
  }
  return fallback;
}

/**
 * Unified direct bridge connecting the integrated Excel-style Data Sheet
 * with Survey, Alignment, CAD, Civil 3D, and Reports modules.
 */
export const SurveySheetBridge = {
  getActiveSheet() {
    const wb = ExcelIntegrationManager.getActiveWorkbook();
    return wb.sheets.find((s) => s.id === wb.activeSheetId) || wb.sheets[0];
  },

  getActiveSummary() {
    const wb = ExcelIntegrationManager.getActiveWorkbook();
    const sheet = wb.sheets.find((s) => s.id === wb.activeSheetId) || wb.sheets[0];
    const matrix = ExcelWorkbookService.extractSheetMatrix(sheet, 50000);
    const validation = validateSurveyWorksheet(sheet);
    return {
      workbookFileName: wb.fileName,
      sheetName: sheet.name,
      headers: matrix.headers,
      dataRowCount: matrix.rows.length,
      validation,
    };
  },

  extractCoordinatePoints(maxRows = 50000): {
    sheetName: string;
    headers: string[];
    points: SheetSurveyPoint[];
  } {
    const sheet = this.getActiveSheet();
    const matrix = ExcelWorkbookService.extractSheetMatrix(sheet, maxRows);
    const h = matrix.headers;
    const pCol = findColIndex(h, [/^point/i, /^pt/i, /station/i, /label/i, /^id$/i, /name/i], 0);
    const eCol = findColIndex(h, [/^easting/i, /^e1?$/i, /^x$/i, /\(x\)/i], 1);
    const nCol = findColIndex(h, [/^northing/i, /^n1?$/i, /^y$/i, /\(y\)/i], 2);
    const zCol = findColIndex(h, [/elev/i, /^rl$/i, /^z$/i, /level/i], 3);
    const dCol = findColIndex(h, [/desc/i, /remark/i, /code/i, /note/i, /layer/i], 4);
    const latCol = findColIndex(h, [/lat/i], -1);
    const lonCol = findColIndex(h, [/lon|lng/i], -1);

    const points: SheetSurveyPoint[] = matrix.rows.map((r, idx) => ({
      rowIndex: idx + 2,
      pointId: String(r[pCol] ?? `P${idx + 1}`).trim(),
      easting: eCol >= 0 ? String(r[eCol] ?? '').trim() : '',
      northing: nCol >= 0 ? String(r[nCol] ?? '').trim() : '',
      elevation: zCol >= 0 ? String(r[zCol] ?? '').trim() : '',
      description: dCol >= 0 ? String(r[dCol] ?? '').trim() : '',
      latitude: latCol >= 0 ? String(r[latCol] ?? '').trim() : '',
      longitude: lonCol >= 0 ? String(r[lonCol] ?? '').trim() : '',
    }));

    return { sheetName: sheet.name, headers: h, points };
  },

  extractDistancePairs(): SheetDistancePair[] {
    const sheet = this.getActiveSheet();
    const matrix = ExcelWorkbookService.extractSheetMatrix(sheet, 20000);
    const h = matrix.headers;
    const hasPairs = h.some((col) => /e2|x2|easting.*2/i.test(col));

    if (hasPairs) {
      const f1c = findColIndex(h, [/from|p1|point.*1/i], 0);
      const e1c = findColIndex(h, [/e1|x1|easting.*1/i], 1);
      const n1c = findColIndex(h, [/n1|y1|northing.*1/i], 2);
      const f2c = findColIndex(h, [/to|p2|point.*2/i], 3);
      const e2c = findColIndex(h, [/e2|x2|easting.*2/i], 4);
      const n2c = findColIndex(h, [/n2|y2|northing.*2/i], 5);
      return matrix.rows.map((r, i) => ({
        fromId: String(r[f1c] ?? `P${i * 2 + 1}`).trim(),
        e1: String(r[e1c] ?? '').trim(),
        n1: String(r[n1c] ?? '').trim(),
        toId: String(r[f2c] ?? `P${i * 2 + 2}`).trim(),
        e2: String(r[e2c] ?? '').trim(),
        n2: String(r[n2c] ?? '').trim(),
      }));
    }

    const { points } = this.extractCoordinatePoints(20000);
    const pairs: SheetDistancePair[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      pairs.push({
        fromId: points[i].pointId || `P${i + 1}`,
        e1: points[i].easting,
        n1: points[i].northing,
        toId: points[i + 1].pointId || `P${i + 2}`,
        e2: points[i + 1].easting,
        n2: points[i + 1].northing,
      });
    }
    return pairs;
  },

  extractTabularDataset(): {
    fileName: string;
    headers: string[];
    rows: Record<string, string>[];
  } {
    const wb = ExcelIntegrationManager.getActiveWorkbook();
    const sheet = this.getActiveSheet();
    const matrix = ExcelWorkbookService.extractSheetMatrix(sheet, 50000);
    const rows = matrix.rows.map((arr) => {
      const obj: Record<string, string> = {};
      matrix.headers.forEach((hdr, i) => {
        obj[hdr] = arr[i] !== null && arr[i] !== undefined ? String(arr[i]) : '';
      });
      return obj;
    });
    return {
      fileName: `${wb.fileName.replace(/\.xlsx$/i, '')} (${sheet.name})`,
      headers: matrix.headers,
      rows,
    };
  },

  extractExchangeRecords(): CentralExchangeRecord[] {
    const { points } = this.extractCoordinatePoints(50000);
    return points.map((p, idx) => ({
      id: `ss-ex-${idx}`,
      label: p.pointId || `P${idx + 1}`,
      x: parseFloat(p.easting),
      y: parseFloat(p.northing),
      z: parseFloat(p.elevation) || 0,
      layer: 'SPREADSHEET_DATA',
      entityType: 'POINT',
      description: p.description,
    }));
  },

  /**
   * Pastes raw spreadsheet clipboard text directly into the active workbook sheet
   * and returns parsed row statistics.
   */
  pasteTabularTextIntoActiveSheet(
    rawText: string,
    opts?: {
      replaceExistingRows?: boolean;
      presetId?: SurveyWorkflowPreset['id'];
    }
  ): { rowCount: number; columnCount: number; hadHeaders: boolean } {
    const parsed = parseTabularClipboardText(rawText);
    if (parsed.rows.length === 0) {
      return { rowCount: 0, columnCount: 0, hadHeaders: false };
    }

    let wb = ExcelIntegrationManager.getActiveWorkbook();
    const sheetId = wb.activeSheetId;
    if (opts?.presetId) {
      wb = applyWorkflowPresetColumns(wb, sheetId, opts.presetId);
    }

    const activeSheet = wb.sheets.find((s) => s.id === sheetId) || wb.sheets[0];
    const startRow = parsed.hasHeaderRow
      ? 0
      : opts?.replaceExistingRows
      ? 1
      : (() => {
          // Find next empty row after last populated data row
          let maxR = 0;
          for (const k of Object.keys(activeSheet.cells)) {
            const r = Number(k.split(',')[0]);
            if (r > maxR) maxR = r;
          }
          return maxR + 1;
        })();

    if (opts?.replaceExistingRows) {
      const sheet = wb.sheets.find((s) => s.id === sheetId)!;
      const keptCells: typeof sheet.cells = {};
      if (!parsed.hasHeaderRow) {
        for (const [k, v] of Object.entries(sheet.cells)) {
          if (k.startsWith('0,')) keptCells[k] = v;
        }
      }
      wb = {
        ...wb,
        sheets: wb.sheets.map((s) => (s.id === sheetId ? { ...s, cells: keptCells } : s)),
      };
    }

    wb = ExcelWorkbookService.setCellBlock(wb, sheetId, startRow, 0, parsed.rows);
    // Keep row 1 bold styled if pasted with headers
    if (parsed.hasHeaderRow) {
      const sh = wb.sheets.find((s) => s.id === sheetId)!;
      for (let c = 0; c < parsed.columnCount; c++) {
        const k = cellKey(0, c);
        if (sh.cells[k]) {
          sh.cells[k] = {
            ...sh.cells[k],
            style: {
              ...sh.cells[k].style,
              bold: true,
              fontColor: '#F5F7FA',
              fillColor: '#134B96',
            },
          };
        }
      }
    }
    ExcelIntegrationManager.updateActiveWorkbook(wb);

    return {
      rowCount: parsed.hasHeaderRow ? Math.max(0, parsed.rows.length - 1) : parsed.rows.length,
      columnCount: parsed.columnCount,
      hadHeaders: parsed.hasHeaderRow,
    };
  },
};
