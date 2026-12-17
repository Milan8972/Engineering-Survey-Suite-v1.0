import {
  buildXlsxUint8ArrayFromSheetSpecs,
  parseSpreadsheetBuffer,
} from './excel/ExcelOoxmlIoService';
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

  const parsedOoxml = parseSpreadsheetBuffer(buffer, file.name);
  throwIfAborted(options?.signal);

  if (!parsedOoxml.sheetNames.length) {
    throw new Error('The selected workbook contains no worksheets.');
  }

  const sheets: ParsedWorkbook['sheets'] = {};
  const chunkSize = Math.max(500, options?.chunkSize ?? 3000);
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();

  for (let sIdx = 0; sIdx < parsedOoxml.sheetNames.length; sIdx++) {
    const name = parsedOoxml.sheetNames[sIdx];
    const matrix = parsedOoxml.matrices.get(name) || [];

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
        if (val === null || val === undefined) {
          obj[headers[cIdx]] = '';
        } else if (typeof val === 'boolean') {
          obj[headers[cIdx]] = val ? 'TRUE' : 'FALSE';
        } else {
          obj[headers[cIdx]] = val;
        }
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
    sheetNames: parsedOoxml.sheetNames,
    sheets,
  };
}

export interface ExcelSheetSpec {
  name: string;
  headers: string[];
  rows: (string | number | null | undefined)[][];
}

/**
 * Create a real .xlsx Blob in memory synchronously (used by Bulk Processing output folder & ZIP packaging)
 */
export function buildMultiSheetExcelBlob(sheets: ExcelSheetSpec[]): Blob {
  const bytes = buildXlsxUint8ArrayFromSheetSpecs(sheets);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/**
 * Export one or multiple worksheets to a real formatted .xlsx file
 * Features: styled headers, frozen top row, auto column widths, autofilter on header row
 */
export function exportMultiSheetExcel(fileName: string, sheets: ExcelSheetSpec[]): void {
  const blob = buildMultiSheetExcelBlob(sheets);
  const outName = fileName.toLowerCase().endsWith('.xlsx') ? fileName : `${fileName}.xlsx`;
  triggerFileDownload(blob, outName);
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
