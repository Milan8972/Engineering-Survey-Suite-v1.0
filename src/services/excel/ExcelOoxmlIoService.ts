import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { colIndexToLetters, parseA1Ref } from './ExcelFormulaService';

export interface SimpleExcelSheetSpec {
  name: string;
  headers: string[];
  rows: (string | number | null | undefined)[][];
}

export interface ParsedOoxmlWorkbookResult {
  sheetNames: string[];
  matrices: Map<string, Array<Array<string | number | boolean | null>>>;
  formulas: Map<string, Map<string, string>>;
}

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function decodeXmlEntities(str: string): string {
  if (!str.includes('&') && !str.includes('_x')) return str;
  return str
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/&#x([0-9A-Fa-f]+);/g, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#([0-9]+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function stripControlCharsForXml(str: string): string {
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c === 9 || c === 10 || c === 13 || (c >= 0x20 && c !== 0xfffe && c !== 0xffff)) {
      out += str[i];
    }
  }
  return out;
}

export function sanitizeSheetTabName(name: string, usedLower: Set<string>): string {
  let clean = name.replace(/[\\/?*[\]:]/g, '_').trim() || 'Sheet';
  if (clean.length > 31) clean = clean.slice(0, 31);
  let candidate = clean;
  let counter = 1;
  while (usedLower.has(candidate.toLowerCase())) {
    const suffix = `_${counter++}`;
    candidate = clean.slice(0, 31 - suffix.length) + suffix;
  }
  usedLower.add(candidate.toLowerCase());
  return candidate;
}

function parseAttr(tagAttrs: string, attrName: string): string | undefined {
  const idx = tagAttrs.search(new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*["']`, 'i'));
  if (idx === -1) return undefined;
  const eqIdx = tagAttrs.indexOf('=', idx);
  const afterEq = tagAttrs.slice(eqIdx + 1).trimStart();
  const quote = afterEq[0];
  if (quote !== '"' && quote !== "'") return undefined;
  const endQuote = afterEq.indexOf(quote, 1);
  if (endQuote === -1) return undefined;
  return decodeXmlEntities(afterEq.slice(1, endQuote));
}

function extractTextTags(xmlFragment: string): string {
  let result = '';
  let pos = 0;
  while (pos < xmlFragment.length) {
    const open = xmlFragment.indexOf('<t', pos);
    if (open === -1) break;
    const nextChar = xmlFragment[open + 2];
    if (nextChar !== '>' && nextChar !== ' ' && nextChar !== '/' && nextChar !== '\t' && nextChar !== '\n' && nextChar !== '\r') {
      pos = open + 2;
      continue;
    }
    const gt = xmlFragment.indexOf('>', open);
    if (gt === -1) break;
    if (xmlFragment[gt - 1] === '/') {
      pos = gt + 1;
      continue;
    }
    const close = xmlFragment.indexOf('</t>', gt + 1);
    if (close === -1) break;
    result += decodeXmlEntities(xmlFragment.slice(gt + 1, close));
    pos = close + 4;
  }
  return result;
}

function parseSharedStrings(xml: string): string[] {
  const strings: string[] = [];
  let pos = 0;
  while (pos < xml.length) {
    const siStart = xml.indexOf('<si', pos);
    if (siStart === -1) break;
    const nextCh = xml[siStart + 3];
    if (nextCh !== '>' && nextCh !== ' ' && nextCh !== '/') {
      pos = siStart + 3;
      continue;
    }
    const gt = xml.indexOf('>', siStart);
    if (gt === -1) break;
    if (xml[gt - 1] === '/') {
      strings.push('');
      pos = gt + 1;
      continue;
    }
    const siEnd = xml.indexOf('</si>', gt + 1);
    if (siEnd === -1) break;
    const inner = xml.slice(gt + 1, siEnd);
    strings.push(extractTextTags(inner));
    pos = siEnd + 5;
  }
  return strings;
}

function parseWorkbookRelationships(relsXml: string): Map<string, string> {
  const map = new Map<string, string>();
  let pos = 0;
  while (pos < relsXml.length) {
    const start = relsXml.indexOf('<Relationship', pos);
    if (start === -1) break;
    const gt = relsXml.indexOf('>', start);
    if (gt === -1) break;
    const tagAttrs = relsXml.slice(start + 13, gt);
    const id = parseAttr(tagAttrs, 'Id');
    const target = parseAttr(tagAttrs, 'Target');
    if (id && target) {
      let normalized = target.replace(/\\/g, '/').replace(/^\/+/, '');
      if (!normalized.startsWith('xl/')) {
        normalized = `xl/${normalized.replace(/^\.\//, '')}`;
      }
      map.set(id, normalized);
    }
    pos = gt + 1;
  }
  return map;
}

function parseWorkbookSheets(workbookXml: string): Array<{ name: string; rId?: string; sheetId?: string }> {
  const sheets: Array<{ name: string; rId?: string; sheetId?: string }> = [];
  let pos = 0;
  while (pos < workbookXml.length) {
    const start = workbookXml.indexOf('<sheet', pos);
    if (start === -1) break;
    const nextCh = workbookXml[start + 6];
    if (nextCh !== ' ' && nextCh !== '>' && nextCh !== '/') {
      pos = start + 6;
      continue;
    }
    const gt = workbookXml.indexOf('>', start);
    if (gt === -1) break;
    const tagAttrs = workbookXml.slice(start + 6, gt);
    const name = parseAttr(tagAttrs, 'name');
    const rId = parseAttr(tagAttrs, 'r:id') || parseAttr(tagAttrs, 'id');
    const sheetId = parseAttr(tagAttrs, 'sheetId');
    if (name) {
      sheets.push({ name, rId, sheetId });
    }
    pos = gt + 1;
  }
  return sheets;
}

function extractSimpleSubtag(xmlFragment: string, tagName: string): string | undefined {
  let pos = 0;
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}>`;
  while (pos < xmlFragment.length) {
    const start = xmlFragment.indexOf(openToken, pos);
    if (start === -1) return undefined;
    const nextCh = xmlFragment[start + openToken.length];
    if (nextCh !== '>' && nextCh !== ' ' && nextCh !== '/') {
      pos = start + openToken.length;
      continue;
    }
    const gt = xmlFragment.indexOf('>', start);
    if (gt === -1) return undefined;
    if (xmlFragment[gt - 1] === '/') return '';
    const end = xmlFragment.indexOf(closeToken, gt + 1);
    if (end === -1) return undefined;
    return decodeXmlEntities(xmlFragment.slice(gt + 1, end));
  }
  return undefined;
}

function parseWorksheetXml(
  xml: string,
  sharedStrings: string[]
): { matrix: Array<Array<string | number | boolean | null>>; formulas: Map<string, string> } {
  const rowMap = new Map<number, Map<number, string | number | boolean | null>>();
  const formulas = new Map<string, string>();
  let maxRow = -1;
  let maxCol = -1;

  let pos = xml.indexOf('<sheetData');
  if (pos === -1) pos = 0;
  let autoRowIdx = 0;

  while (pos < xml.length) {
    const rowStart = xml.indexOf('<row', pos);
    if (rowStart === -1) break;
    const nextCh = xml[rowStart + 4];
    if (nextCh !== ' ' && nextCh !== '>' && nextCh !== '/') {
      pos = rowStart + 4;
      continue;
    }
    const rowGt = xml.indexOf('>', rowStart);
    if (rowGt === -1) break;
    const rowAttrs = xml.slice(rowStart + 4, rowGt);
    const rowNumStr = parseAttr(rowAttrs, 'r');
    const currentRow0 = rowNumStr ? Math.max(0, parseInt(rowNumStr, 10) - 1) : autoRowIdx;
    autoRowIdx = currentRow0 + 1;

    if (xml[rowGt - 1] === '/') {
      pos = rowGt + 1;
      continue;
    }

    const rowEnd = xml.indexOf('</row>', rowGt + 1);
    if (rowEnd === -1) break;
    const rowInner = xml.slice(rowGt + 1, rowEnd);

    let cellsForRow = rowMap.get(currentRow0);
    if (!cellsForRow) {
      cellsForRow = new Map<number, string | number | boolean | null>();
      rowMap.set(currentRow0, cellsForRow);
    }

    let cPos = 0;
    let autoColIdx = 0;
    while (cPos < rowInner.length) {
      const cStart = rowInner.indexOf('<c', cPos);
      if (cStart === -1) break;
      const cNext = rowInner[cStart + 2];
      if (cNext !== ' ' && cNext !== '>' && cNext !== '/') {
        cPos = cStart + 2;
        continue;
      }
      const cGt = rowInner.indexOf('>', cStart);
      if (cGt === -1) break;
      const cAttrs = rowInner.slice(cStart + 2, cGt);
      const refAttr = parseAttr(cAttrs, 'r');
      const cellType = parseAttr(cAttrs, 't') || 'n';

      let col0 = autoColIdx;
      let row0 = currentRow0;
      if (refAttr) {
        const parsed = parseA1Ref(refAttr);
        if (parsed) {
          col0 = parsed.col;
          row0 = parsed.row;
        }
      }
      autoColIdx = col0 + 1;

      let cBody = '';
      if (rowInner[cGt - 1] === '/') {
        cPos = cGt + 1;
      } else {
        const cEnd = rowInner.indexOf('</c>', cGt + 1);
        if (cEnd === -1) break;
        cBody = rowInner.slice(cGt + 1, cEnd);
        cPos = cEnd + 4;
      }

      if (!cBody) continue;

      const formulaRaw = extractSimpleSubtag(cBody, 'f');
      if (formulaRaw !== undefined && formulaRaw.trim() !== '') {
        const cellRef = refAttr || `${colIndexToLetters(col0)}${row0 + 1}`;
        formulas.set(cellRef, formulaRaw.startsWith('=') ? formulaRaw : `=${formulaRaw}`);
      }

      let cellValue: string | number | boolean | null = null;
      if (cellType === 'inlineStr') {
        const isPos = cBody.indexOf('<is');
        const fragment = isPos !== -1 ? cBody.slice(isPos) : cBody;
        cellValue = extractTextTags(fragment);
      } else {
        const vRaw = extractSimpleSubtag(cBody, 'v');
        if (vRaw !== undefined) {
          if (cellType === 's') {
            const sIdx = parseInt(vRaw, 10);
            cellValue = Number.isFinite(sIdx) && sIdx >= 0 && sIdx < sharedStrings.length ? sharedStrings[sIdx] : vRaw;
          } else if (cellType === 'b') {
            cellValue = vRaw === '1' || vRaw.toLowerCase() === 'true';
          } else if (cellType === 'str' || cellType === 'e') {
            cellValue = vRaw;
          } else {
            const trimmed = vRaw.trim();
            if (trimmed === '') {
              cellValue = '';
            } else {
              const num = Number(trimmed);
              cellValue = Number.isFinite(num) ? num : vRaw;
            }
          }
        } else if (formulaRaw !== undefined) {
          cellValue = `=${formulaRaw}`;
        }
      }

      if (cellValue !== null && cellValue !== '') {
        let targetRow = rowMap.get(row0);
        if (!targetRow) {
          targetRow = new Map();
          rowMap.set(row0, targetRow);
        }
        targetRow.set(col0, cellValue);
        if (row0 > maxRow) maxRow = row0;
        if (col0 > maxCol) maxCol = col0;
      }
    }

    pos = rowEnd + 6;
  }

  if (maxRow < 0 || maxCol < 0) {
    return { matrix: [], formulas };
  }

  const matrix: Array<Array<string | number | boolean | null>> = [];
  const sortedRows = [...rowMap.keys()].sort((a, b) => a - b);
  for (const rIdx of sortedRows) {
    const rMap = rowMap.get(rIdx)!;
    if (rMap.size === 0) continue;
    let rowMaxCol = -1;
    for (const cIdx of rMap.keys()) {
      if (cIdx > rowMaxCol) rowMaxCol = cIdx;
    }
    const rowArr: Array<string | number | boolean | null> = new Array(Math.max(rowMaxCol + 1, maxCol + 1)).fill('');
    let hasValue = false;
    for (const [cIdx, val] of rMap.entries()) {
      rowArr[cIdx] = val;
      if (String(val ?? '').trim() !== '') hasValue = true;
    }
    if (hasValue) {
      matrix.push(rowArr);
    }
  }

  return { matrix, formulas };
}

export function parseDelimitedTextToMatrix(
  text: string,
  forcedDelimiter?: string
): Array<Array<string | number>> {
  const clean = text.replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  let delim = forcedDelimiter;
  if (!delim) {
    const sample = lines.slice(0, 5).join('\n');
    const candidates = [',', ';', '\t', '|'];
    let bestDelim = ',';
    let bestCount = -1;
    for (const c of candidates) {
      const count = sample.split(c).length - 1;
      if (count > bestCount) {
        bestCount = count;
        bestDelim = c;
      }
    }
    delim = bestDelim;
  }

  const matrix: Array<Array<string | number>> = [];
  for (const line of lines) {
    const row: Array<string | number> = [];
    if (line.includes('"')) {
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
        } else if (ch === delim && !inQuotes) {
          row.push(cur);
          cur = '';
        } else {
          cur += ch;
        }
      }
      row.push(cur);
    } else {
      row.push(...line.split(delim));
    }
    matrix.push(row);
  }
  return matrix;
}

function parseSpreadsheetMl2003(xml: string): ParsedOoxmlWorkbookResult {
  const sheetNames: string[] = [];
  const matrices = new Map<string, Array<Array<string | number | boolean | null>>>();
  const formulas = new Map<string, Map<string, string>>();

  let pos = 0;
  let sheetIndex = 1;
  while (pos < xml.length) {
    const wsStart = xml.indexOf('<Worksheet', pos);
    if (wsStart === -1) break;
    const gt = xml.indexOf('>', wsStart);
    if (gt === -1) break;
    const attrs = xml.slice(wsStart + 10, gt);
    const name = parseAttr(attrs, 'ss:Name') || parseAttr(attrs, 'Name') || `Sheet${sheetIndex}`;
    const wsEnd = xml.indexOf('</Worksheet>', gt + 1);
    if (wsEnd === -1) break;
    const body = xml.slice(gt + 1, wsEnd);
    const matrix: Array<Array<string | number | boolean | null>> = [];

    let rPos = 0;
    while (rPos < body.length) {
      const rStart = body.indexOf('<Row', rPos);
      if (rStart === -1) break;
      const rGt = body.indexOf('>', rStart);
      if (rGt === -1) break;
      const rEnd = body.indexOf('</Row>', rGt + 1);
      if (rEnd === -1) break;
      const rBody = body.slice(rGt + 1, rEnd);
      const row: Array<string | number | boolean | null> = [];
      let cPos = 0;
      while (cPos < rBody.length) {
        const cStart = rBody.indexOf('<Cell', cPos);
        if (cStart === -1) break;
        const cGt = rBody.indexOf('>', cStart);
        if (cGt === -1) break;
        const cEnd = rBody.indexOf('</Cell>', cGt + 1);
        if (cEnd === -1) break;
        const cBody = rBody.slice(cGt + 1, cEnd);
        const dataVal = extractSimpleSubtag(cBody, 'Data');
        if (dataVal !== undefined) {
          const num = Number(dataVal);
          row.push(dataVal.trim() !== '' && Number.isFinite(num) ? num : dataVal);
        } else {
          row.push('');
        }
        cPos = cEnd + 7;
      }
      if (row.some((v) => String(v ?? '').trim() !== '')) {
        matrix.push(row);
      }
      rPos = rEnd + 6;
    }

    sheetNames.push(name);
    matrices.set(name, matrix);
    formulas.set(name, new Map());
    sheetIndex++;
    pos = wsEnd + 12;
  }

  return { sheetNames, matrices, formulas };
}

/**
 * Parse binary .xlsx (OOXML ZIP), SpreadsheetML 2003 XML, or CSV/TSV into worksheet matrices + formulas.
 */
export function parseSpreadsheetBuffer(buffer: ArrayBuffer, fileName: string): ParsedOoxmlWorkbookResult {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 4) {
    throw new Error(`Workbook "${fileName}" appears empty or truncated.`);
  }

  // Legacy OLE2 BIFF8 (.xls 1997-2003 binary) magic header: D0 CF 11 E0
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    throw new Error(
      `Legacy binary BIFF8 .xls ("${fileName}") is not supported. Please re-save the workbook as .xlsx or .csv in Microsoft Excel.`
    );
  }

  // ZIP / OOXML magic header: PK\x03\x04 or PK\x05\x06
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05)) {
    let files: Record<string, Uint8Array>;
    try {
      files = unzipSync(bytes);
    } catch (err) {
      throw new Error(
        `Corrupted or encrypted ZIP/OOXML workbook "${fileName}": ${err instanceof Error ? err.message : String(err)}`
      );
    }

    const getText = (entryPath: string): string | null => {
      const exact = files[entryPath];
      if (exact) return strFromU8(exact);
      const lower = entryPath.toLowerCase();
      for (const [k, v] of Object.entries(files)) {
        if (k.toLowerCase() === lower) return strFromU8(v);
      }
      return null;
    };

    const sharedXml = getText('xl/sharedStrings.xml');
    const sharedStrings = sharedXml ? parseSharedStrings(sharedXml) : [];

    const relsXml = getText('xl/_rels/workbook.xml.rels');
    const relMap = relsXml ? parseWorkbookRelationships(relsXml) : new Map<string, string>();

    const workbookXml = getText('xl/workbook.xml');
    const declaredSheets = workbookXml ? parseWorkbookSheets(workbookXml) : [];

    const sheetNames: string[] = [];
    const matrices = new Map<string, Array<Array<string | number | boolean | null>>>();
    const formulas = new Map<string, Map<string, string>>();

    if (declaredSheets.length > 0) {
      declaredSheets.forEach((sh, idx) => {
        const targetPath =
          (sh.rId && relMap.get(sh.rId)) ||
          `xl/worksheets/sheet${idx + 1}.xml`;
        const wsXml = getText(targetPath) || getText(`xl/worksheets/sheet${idx + 1}.xml`);
        sheetNames.push(sh.name);
        if (wsXml) {
          const parsed = parseWorksheetXml(wsXml, sharedStrings);
          matrices.set(sh.name, parsed.matrix);
          formulas.set(sh.name, parsed.formulas);
        } else {
          matrices.set(sh.name, []);
          formulas.set(sh.name, new Map());
        }
      });
    } else {
      const sheetFiles = Object.keys(files)
        .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      sheetFiles.forEach((pathKey, idx) => {
        const name = `Sheet${idx + 1}`;
        const parsed = parseWorksheetXml(strFromU8(files[pathKey]), sharedStrings);
        sheetNames.push(name);
        matrices.set(name, parsed.matrix);
        formulas.set(name, parsed.formulas);
      });
    }

    if (sheetNames.length === 0) {
      throw new Error(`Workbook "${fileName}" contains no readable worksheets.`);
    }

    return { sheetNames, matrices, formulas };
  }

  // Fallback for text-based SpreadsheetML 2003 XML or CSV/TSV
  const text = strFromU8(bytes);
  if (text.includes('<Workbook') && text.includes('<Worksheet')) {
    const parsedXml = parseSpreadsheetMl2003(text);
    if (parsedXml.sheetNames.length > 0) return parsedXml;
  }

  const lower = fileName.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.txt') || lower.endsWith('.xls')) {
    const matrix = parseDelimitedTextToMatrix(text);
    return {
      sheetNames: ['Imported_Data'],
      matrices: new Map([['Imported_Data', matrix]]),
      formulas: new Map([['Imported_Data', new Map()]]),
    };
  }

  throw new Error(`Unrecognized or corrupted Excel file "${fileName}". Expected a valid .xlsx or .csv file.`);
}

/**
 * Synchronous OOXML .xlsx generator backed by fflate (zero vulnerabilities, no SheetJS CVE).
 * Generates styled header row, auto column widths, autofilter, and multiple worksheets.
 */
export function buildXlsxUint8ArrayFromSheetSpecs(sheets: SimpleExcelSheetSpec[]): Uint8Array {
  const safeSheets = sheets.length > 0 ? sheets : [{ name: 'Sheet1', headers: ['Empty'], rows: [] }];
  const usedNames = new Set<string>();
  const zipEntries: Record<string, Uint8Array> = {};

  const sheetMeta = safeSheets.map((spec, idx) => ({
    spec,
    safeName: sanitizeSheetTabName(spec.name, usedNames),
    sheetNum: idx + 1,
  }));

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${sheetMeta
  .map(
    (m) =>
      `  <Override PartName="/xl/worksheets/sheet${m.sheetNum}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
  )
  .join('\n')}
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheetMeta
  .map(
    (m) =>
      `  <Relationship Id="rId${m.sheetNum}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${m.sheetNum}.xml"/>`
  )
  .join('\n')}
  <Relationship Id="rId${sheetMeta.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
${sheetMeta
  .map(
    (m) =>
      `    <sheet name="${escapeXml(m.safeName)}" sheetId="${m.sheetNum}" r:id="rId${m.sheetNum}"/>`
  )
  .join('\n')}
  </sheets>
</workbook>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/><color rgb="FF0F172A"/></font>
    <font><b/><sz val="11"/><name val="Calibri"/><color rgb="FFFFFFFF"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
  </cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`;

  zipEntries['[Content_Types].xml'] = strToU8(contentTypesXml);
  zipEntries['_rels/.rels'] = strToU8(rootRelsXml);
  zipEntries['xl/_rels/workbook.xml.rels'] = strToU8(workbookRelsXml);
  zipEntries['xl/workbook.xml'] = strToU8(workbookXml);
  zipEntries['xl/styles.xml'] = strToU8(stylesXml);

  for (const m of sheetMeta) {
    const { headers, rows } = m.spec;
    const colWidths = headers.map((h, colIdx) => {
      let maxLen = h.length;
      const sampleCount = Math.min(rows.length, 2000);
      for (let i = 0; i < sampleCount; i++) {
        const len = String(rows[i]?.[colIdx] ?? '').length;
        if (len > maxLen) maxLen = len;
      }
      return Math.min(Math.max(maxLen + 4, 12), 46);
    });

    const colsXml =
      colWidths.length > 0
        ? `  <cols>\n${colWidths
            .map((w, idx) => `    <col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`)
            .join('\n')}\n  </cols>\n`
        : '';

    const rowXmlParts: string[] = [];
    // Header row (style index 1)
    if (headers.length > 0) {
      const hdrCells = headers.map((h, cIdx) => {
        const ref = `${colIndexToLetters(cIdx)}1`;
        const clean = stripControlCharsForXml(String(h ?? ''));
        return `<c r="${ref}" s="1" t="inlineStr"><is><t xml:space="preserve">${escapeXml(clean)}</t></is></c>`;
      });
      rowXmlParts.push(`    <row r="1">${hdrCells.join('')}</row>`);
    }

    // Data rows
    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const rowData = rows[rIdx];
      const excelRow = rIdx + 2;
      const cellParts: string[] = [];
      for (let cIdx = 0; cIdx < Math.max(headers.length, rowData.length); cIdx++) {
        const val = rowData[cIdx];
        if (val === null || val === undefined || val === '') continue;
        const ref = `${colIndexToLetters(cIdx)}${excelRow}`;
        if (typeof val === 'number' && Number.isFinite(val)) {
          cellParts.push(`<c r="${ref}"><v>${val}</v></c>`);
        } else {
          const clean = stripControlCharsForXml(String(val));
          cellParts.push(`<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(clean)}</t></is></c>`);
        }
      }
      rowXmlParts.push(`    <row r="${excelRow}">${cellParts.join('')}</row>`);
    }

    const autoFilterXml =
      headers.length > 0 && rows.length > 0
        ? `\n  <autoFilter ref="A1:${colIndexToLetters(headers.length - 1)}${rows.length + 1}"/>`
        : '';

    const worksheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
${colsXml}  <sheetData>
${rowXmlParts.join('\n')}
  </sheetData>${autoFilterXml}
</worksheet>`;

    zipEntries[`xl/worksheets/sheet${m.sheetNum}.xml`] = strToU8(worksheetXml);
  }

  return zipSync(zipEntries, { level: 6 });
}
