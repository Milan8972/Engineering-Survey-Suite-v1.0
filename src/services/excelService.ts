import * as XLSX from 'xlsx';
import { ProgressCallback, throwIfAborted, yieldToMainThread } from './progressUtils';

export interface ParsedWorkbook {
  fileName: string;
  sheetNames: string[];
  sheets: Record<string, { headers: string[]; rows: Record<string, string | number>[] }>;
}

export interface ParseExcelOptions {
  onProgress?: ProgressCallback;
  signal?: AbortSignal;
  chunkSize?: number;
}

/**
 * Parse an uploaded .xlsx, .xls, or .csv File into sheets, headers, and row objects.
 * Supports smooth main-thread yielding and granular progress callbacks for 10,000+ rows.
 */
export async function parseExcelOrCsvFile(
  file: File,
  options?: ParseExcelOptions
): Promise<ParsedWorkbook> {
  const lower = file.name.toLowerCase();
  if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls') && !lower.endsWith('.csv') && !lower.endsWith('.txt')) {
    throw new Error(`Unsupported file format "${file.name}". Please select an .xlsx, .xls, or .csv file.`);
  }

  throwIfAborted(options?.signal);
  options?.onProgress?.(5, `Reading "${file.name}" (${(file.size / 1024).toFixed(1)} KB)...`, {
    processed: 0,
    total: 0,
    stage: 'Reading File',
  });

  const buffer = await file.arrayBuffer();
  throwIfAborted(options?.signal);

  options?.onProgress?.(20, `Decoding workbook structure for "${file.name}"...`, {
    processed: 0,
    total: 0,
    stage: 'Decoding Workbook',
  });
  if (file.size > 150 * 1024) {
    await yieldToMainThread();
  }

  const workbook = XLSX.read(buffer, { type: 'array' });
  throwIfAborted(options?.signal);

  if (!workbook.SheetNames.length) {
    throw new Error('The selected workbook contains no worksheets.');
  }

  const sheets: ParsedWorkbook['sheets'] = {};
  const chunkSize = Math.max(500, options?.chunkSize ?? 3000);
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  for (let sIdx = 0; sIdx < workbook.SheetNames.length; sIdx++) {
    const name = workbook.SheetNames[sIdx];
    const ws = workbook.Sheets[name];
    const matrix = XLSX.utils.sheet_to_json<(string | number | null)[]>(ws, {
      header: 1,
      defval: '',
      blankrows: false,
    });

    if (matrix.length === 0) {
      sheets[name] = { headers: [], rows: [] };
      continue;
    }

    const rawHeaders = matrix[0].map((cell, idx) => {
      const str = String(cell ?? '').trim();
      return str || `Column_${idx + 1}`;
    });

    // Deduplicate headers cleanly
    const seen = new Map<string, number>();
    const headers = rawHeaders.map((h) => {
      const count = seen.get(h) || 0;
      seen.set(h, count + 1);
      return count === 0 ? h : `${h}_${count + 1}`;
    });

    const totalDataRows = Math.max(0, matrix.length - 1);
    const rows: Record<string, string | number>[] = [];

    for (let r = 1; r < matrix.length; r++) {
      if ((r - 1) % chunkSize === 0 && r > 1) {
        throwIfAborted(options?.signal);
        const processed = r - 1;
        const elapsedSec = Math.max(
          0.001,
          ((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) / 1000
        );
        const pct = Math.min(96, 25 + Math.round((processed / Math.max(1, totalDataRows)) * 70));
        options?.onProgress?.(
          pct,
          `Parsing ${name}: ${processed.toLocaleString()} / ${totalDataRows.toLocaleString()} records`,
          {
            processed,
            total: totalDataRows,
            stage: 'Parsing Coordinate Records',
            ratePerSec: Math.round(processed / elapsedSec),
          }
        );
        await yieldToMainThread();
      }

      const line = matrix[r];
      const hasAnyValue = line.some((v) => String(v ?? '').trim() !== '');
      if (!hasAnyValue) continue;
      const obj: Record<string, string | number> = {};
      for (let cIdx = 0; cIdx < headers.length; cIdx++) {
        const val = line[cIdx];
        obj[headers[cIdx]] = val === null || val === undefined ? '' : val;
      }
      rows.push(obj);
    }

    sheets[name] = { headers, rows };
  }

  const totalParsed = Object.values(sheets).reduce((acc, sh) => acc + sh.rows.length, 0);
  options?.onProgress?.(100, `Loaded ${totalParsed.toLocaleString()} records from "${file.name}".`, {
    processed: totalParsed,
    total: totalParsed,
    stage: 'Completed',
  });

  return {
    fileName: file.name,
    sheetNames: workbook.SheetNames,
    sheets,
  };
}

export interface ExcelSheetSpec {
  name: string;
  headers: string[];
  rows: (string | number | null | undefined)[][];
}

function sanitizeSheetName(name: string, used: Set<string>): string {
  // Excel sheet name rules: max 31 chars, no \ / ? * [ ] :
  let clean = name.replace(/[\\/?*[\]:]/g, '_').trim() || 'Sheet';
  if (clean.length > 31) clean = clean.slice(0, 31);
  let candidate = clean;
  let counter = 1;
  while (used.has(candidate.toLowerCase())) {
    const suffix = `_${counter++}`;
    candidate = clean.slice(0, 31 - suffix.length) + suffix;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Build a formatted SheetJS Workbook from ExcelSheetSpec[]
 */
function buildWorkbookFromSheets(sheets: ExcelSheetSpec[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  for (const spec of sheets) {
    const aoa = [spec.headers, ...spec.rows.map((r) => r.map((v) => (v === undefined || v === null ? '' : v)))];
    const ws = XLSX.utils.aoa_to_sheet(aoa);

    // Compute auto column widths
    const colWidths = spec.headers.map((h, colIdx) => {
      let maxLen = h.length;
      for (const row of spec.rows) {
        const len = String(row[colIdx] ?? '').length;
        if (len > maxLen) maxLen = len;
      }
      return { wch: Math.min(Math.max(maxLen + 4, 12), 46) };
    });
    ws['!cols'] = colWidths;

    // Add autofilter across header columns
    if (spec.headers.length > 0 && spec.rows.length > 0) {
      const lastCol = XLSX.utils.encode_col(spec.headers.length - 1);
      ws['!autofilter'] = { ref: `A1:${lastCol}${spec.rows.length + 1}` };
    }

    const safeName = sanitizeSheetName(spec.name, usedNames);
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  }

  return wb;
}

/**
 * Create a real .xlsx Blob in memory (used by Bulk Processing output folder & ZIP packaging)
 */
export function buildMultiSheetExcelBlob(sheets: ExcelSheetSpec[]): Blob {
  const wb = buildWorkbookFromSheets(sheets);
  const arrayBuf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([arrayBuf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/**
 * Export one or multiple worksheets to a real formatted .xlsx file
 * Features: auto column widths, autofilter on header row
 */
export function exportMultiSheetExcel(fileName: string, sheets: ExcelSheetSpec[]): void {
  const wb = buildWorkbookFromSheets(sheets);
  const outName = fileName.toLowerCase().endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  XLSX.writeFile(wb, outName);
}

/**
 * Export tabular data directly to RFC 4180 CSV
 */
export function exportToCsv(
  fileName: string,
  headers: string[],
  rows: (string | number | null | undefined)[][]
): void {
  const escapeCsv = (val: string | number | null | undefined) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const lines = [
    headers.map(escapeCsv).join(','),
    ...rows.map((r) => r.map(escapeCsv).join(',')),
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  triggerFileDownload(blob, fileName.toLowerCase().endsWith('.csv') ? fileName : `${fileName}.csv`);
}

/**
 * Generic Blob file download helper
 */
export function triggerFileDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Smart header auto-detector for Easting / Northing / Text / Elevation / Lat / Lon
 */
export function guessColumn(headers: string[], patterns: RegExp[]): string {
  for (const pat of patterns) {
    const found = headers.find((h) => pat.test(h.trim()));
    if (found) return found;
  }
  return headers[0] || '';
}
