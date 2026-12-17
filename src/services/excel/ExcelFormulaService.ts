import { ExcelWorksheetModel, FormulaEvalStatus } from './types';

export const SUPPORTED_EXCEL_FUNCTIONS = [
  'SUM',
  'AVERAGE',
  'MIN',
  'MAX',
  'COUNT',
  'COUNTA',
  'COUNTIF',
  'SUMIF',
  'SUMIFS',
  'COUNTIFS',
  'IF',
  'IFERROR',
  'AND',
  'OR',
  'NOT',
  'ROUND',
  'ROUNDUP',
  'ROUNDDOWN',
  'ABS',
  'SQRT',
  'POWER',
  'MOD',
  'CONCATENATE',
  'CONCAT',
  'TEXT',
  'LEFT',
  'RIGHT',
  'MID',
  'LEN',
  'TRIM',
  'UPPER',
  'LOWER',
  'INDEX',
  'MATCH',
  'VLOOKUP',
  'HLOOKUP',
  'TODAY',
  'DATE',
  'YEAR',
  'MONTH',
  'DAY',
] as const;

const SUPPORTED_SET = new Set<string>(SUPPORTED_EXCEL_FUNCTIONS);

export function cellKey(r: number, c: number): string {
  return `${r},${c}`;
}

export function colIndexToLetters(colIdx: number): string {
  let n = colIdx + 1;
  let res = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    res = String.fromCharCode(65 + rem) + res;
    n = Math.floor((n - 1) / 26);
  }
  return res;
}

export function colLettersToIndex(letters: string): number {
  const clean = letters.toUpperCase().replace(/\$/g, '');
  let idx = 0;
  for (let i = 0; i < clean.length; i++) {
    idx = idx * 26 + (clean.charCodeAt(i) - 64);
  }
  return idx - 1;
}

export function parseA1Ref(ref: string): { row: number; col: number } | null {
  const m = ref.trim().match(/^\$?([A-Za-z]{1,3})\$?(\d+)$/);
  if (!m) return null;
  const col = colLettersToIndex(m[1]);
  const row = parseInt(m[2], 10) - 1;
  if (row < 0 || col < 0) return null;
  return { row, col };
}

export function toA1Ref(row: number, col: number): string {
  return `${colIndexToLetters(col)}${row + 1}`;
}

export function expandRangeToCoords(rangeRef: string): Array<{ row: number; col: number }> {
  const parts = rangeRef.split(':');
  if (parts.length === 1) {
    const single = parseA1Ref(parts[0]);
    return single ? [single] : [];
  }
  if (parts.length !== 2) return [];
  const p1 = parseA1Ref(parts[0]);
  const p2 = parseA1Ref(parts[1]);
  if (!p1 || !p2) return [];
  const r1 = Math.min(p1.row, p2.row);
  const r2 = Math.max(p1.row, p2.row);
  const c1 = Math.min(p1.col, p2.col);
  const c2 = Math.max(p1.col, p2.col);
  // Guard against gigantic whole-column allocations in formula ranges
  if ((r2 - r1 + 1) * (c2 - c1 + 1) > 100000) return [];
  const out: Array<{ row: number; col: number }> = [];
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      out.push({ row: r, col: c });
    }
  }
  return out;
}

export interface FormulaEvalResult {
  status: FormulaEvalStatus;
  value: string | number | boolean | null;
  message: string;
}

type Token =
  | { type: 'number'; val: number }
  | { type: 'string'; val: string }
  | { type: 'bool'; val: boolean }
  | { type: 'ident'; val: string }
  | { type: 'op'; val: string }
  | { type: 'lparen' }
  | { type: 'rparen' }
  | { type: 'comma' }
  | { type: 'colon' };

function tokenizeFormula(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma' });
      i++;
      continue;
    }
    if (ch === ':') {
      tokens.push({ type: 'colon' });
      i++;
      continue;
    }
    if (ch === '"') {
      let s = '';
      i++;
      while (i < expr.length) {
        if (expr[i] === '"' && expr[i + 1] === '"') {
          s += '"';
          i += 2;
        } else if (expr[i] === '"') {
          i++;
          break;
        } else {
          s += expr[i++];
        }
      }
      tokens.push({ type: 'string', val: s });
      continue;
    }
    // Two-character operators
    const two = expr.slice(i, i + 2);
    if (two === '<>' || two === '<=' || two === '>=' || two === '!=') {
      tokens.push({ type: 'op', val: two });
      i += 2;
      continue;
    }
    if ('+-*/^&=< >'.replace(' ', '').includes(ch)) {
      tokens.push({ type: 'op', val: ch });
      i++;
      continue;
    }
    if (/\d/.test(ch) || (ch === '.' && /\d/.test(expr[i + 1] || ''))) {
      let numStr = '';
      while (i < expr.length && /[\d.eE]/.test(expr[i])) {
        if ((expr[i] === 'e' || expr[i] === 'E') && (expr[i + 1] === '+' || expr[i + 1] === '-')) {
          numStr += expr[i] + expr[i + 1];
          i += 2;
        } else {
          numStr += expr[i++];
        }
      }
      tokens.push({ type: 'number', val: parseFloat(numStr) });
      continue;
    }
    // Identifiers: sheet!ref or $A$1 or FunctionName or TRUE/FALSE
    if (/[A-Za-z_$']/.test(ch)) {
      let id = '';
      if (ch === "'") {
        id += ch;
        i++;
        while (i < expr.length && expr[i] !== "'") {
          id += expr[i++];
        }
        if (expr[i] === "'") id += expr[i++];
      }
      while (i < expr.length && /[A-Za-z0-9_$.!]/.test(expr[i])) {
        id += expr[i++];
      }
      const up = id.toUpperCase();
      if (up === 'TRUE') tokens.push({ type: 'bool', val: true });
      else if (up === 'FALSE') tokens.push({ type: 'bool', val: false });
      else tokens.push({ type: 'ident', val: id });
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in formula`);
  }
  return tokens;
}

class UnsupportedFormulaError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'UnsupportedFormulaError';
  }
}

type EvalArg =
  | { kind: 'scalar'; val: string | number | boolean | null }
  | { kind: 'range'; matrix: Array<Array<string | number | boolean | null>> };

function toNum(v: string | number | boolean | null | undefined): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === null || v === undefined || String(v).trim() === '') return 0;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

function toStrictNum(v: string | number | boolean | null | undefined): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function toStr(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return '';
  return String(v);
}

function matchesCriteria(cellVal: string | number | boolean | null | undefined, criteria: string | number | boolean | null): boolean {
  const critStr = toStr(criteria).trim();
  if (critStr === '') {
    return cellVal === null || cellVal === undefined || String(cellVal).trim() === '';
  }
  const opMatch = critStr.match(/^(<>|<=|>=|<|>|=)(.*)$/);
  if (opMatch) {
    const [, op, rhsRaw] = opMatch;
    const rhsNum = Number(rhsRaw.trim());
    const lhsNum = toStrictNum(cellVal);
    if (lhsNum !== null && rhsRaw.trim() !== '' && Number.isFinite(rhsNum)) {
      if (op === '>') return lhsNum > rhsNum;
      if (op === '<') return lhsNum < rhsNum;
      if (op === '>=') return lhsNum >= rhsNum;
      if (op === '<=') return lhsNum <= rhsNum;
      if (op === '=') return Math.abs(lhsNum - rhsNum) < 1e-12;
      if (op === '<>') return Math.abs(lhsNum - rhsNum) >= 1e-12;
    }
    const a = toStr(cellVal).toLowerCase();
    const b = rhsRaw.trim().toLowerCase();
    if (op === '=') return a === b;
    if (op === '<>') return a !== b;
    return false;
  }
  // Wildcard matching (* and ?)
  if (critStr.includes('*') || critStr.includes('?')) {
    const regexStr = '^' + critStr.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$';
    return new RegExp(regexStr, 'i').test(toStr(cellVal));
  }
  const cNum = Number(critStr);
  const vNum = toStrictNum(cellVal);
  if (vNum !== null && Number.isFinite(cNum)) {
    return Math.abs(vNum - cNum) < 1e-12;
  }
  return toStr(cellVal).toLowerCase() === critStr.toLowerCase();
}

export const ExcelFormulaService = {
  getSupportedFunctions(): readonly string[] {
    return SUPPORTED_EXCEL_FUNCTIONS;
  },

  evaluateFormula(
    rawFormula: string,
    currentSheet: ExcelWorksheetModel,
    allSheets: ExcelWorksheetModel[],
    namedRanges: Array<{ name: string; sheetName: string; ref: string }> = [],
    visited = new Set<string>()
  ): FormulaEvalResult {
    const stripped = rawFormula.startsWith('=') ? rawFormula.slice(1).trim() : rawFormula.trim();
    if (!stripped) {
      return { status: 'error', value: null, message: 'Empty formula' };
    }

    let tokens: Token[];
    try {
      tokens = tokenizeFormula(stripped);
    } catch (err) {
      return {
        status: 'deferred',
        value: null,
        message: err instanceof Error ? err.message : 'Syntax could not be verified locally; deferred to Excel.',
      };
    }

    let pos = 0;
    const peek = () => tokens[pos];
    const consume = () => tokens[pos++];

    const resolveSheetAndRange = (ident: string): { sheet: ExcelWorksheetModel; rangeStr: string } | null => {
      const bangIdx = ident.indexOf('!');
      if (bangIdx > 0) {
        const rawSheetName = ident.slice(0, bangIdx).replace(/^'|'$/g, '');
        const targetSheet = allSheets.find((s) => s.name.toLowerCase() === rawSheetName.toLowerCase());
        if (!targetSheet) return null;
        return { sheet: targetSheet, rangeStr: ident.slice(bangIdx + 1) };
      }
      // Check named range
      const nr = namedRanges.find((n) => n.name.toLowerCase() === ident.toLowerCase());
      if (nr) {
        const nrSheet = allSheets.find((s) => s.name.toLowerCase() === nr.sheetName.toLowerCase()) || currentSheet;
        return { sheet: nrSheet, rangeStr: nr.ref };
      }
      return { sheet: currentSheet, rangeStr: ident };
    };

    const readCellScalar = (sheet: ExcelWorksheetModel, row: number, col: number): string | number | boolean | null => {
      const key = `${sheet.id}:${row},${col}`;
      if (visited.has(key)) throw new Error('#CIRCULAR!');
      const cell = sheet.cells[cellKey(row, col)];
      if (!cell) return null;
      if (cell.formula) {
        const nextVisited = new Set(visited);
        nextVisited.add(key);
        const sub = this.evaluateFormula(cell.formula, sheet, allSheets, namedRanges, nextVisited);
        if (sub.status === 'verified') return sub.value;
        throw new UnsupportedFormulaError(`Depends on ${sub.status} cell ${toA1Ref(row, col)}`);
      }
      return cell.value;
    };

    const readMatrix = (sheet: ExcelWorksheetModel, ref1: string, ref2?: string): Array<Array<string | number | boolean | null>> => {
      const fullRef = ref2 ? `${ref1}:${ref2}` : ref1;
      const parts = fullRef.split(':');
      if (parts.length === 1) {
        const p = parseA1Ref(parts[0]);
        if (!p) throw new UnsupportedFormulaError(`Unsupported reference "${fullRef}"`);
        return [[readCellScalar(sheet, p.row, p.col)]];
      }
      const p1 = parseA1Ref(parts[0]);
      const p2 = parseA1Ref(parts[1]);
      if (!p1 || !p2) throw new UnsupportedFormulaError(`Unsupported range "${fullRef}"`);
      const r1 = Math.min(p1.row, p2.row);
      const r2 = Math.max(p1.row, p2.row);
      const c1 = Math.min(p1.col, p2.col);
      const c2 = Math.max(p1.col, p2.col);
      if ((r2 - r1 + 1) * (c2 - c1 + 1) > 100000) {
        throw new UnsupportedFormulaError('Range exceeds 100,000 cells; deferred to Excel.');
      }
      const mat: Array<Array<string | number | boolean | null>> = [];
      for (let r = r1; r <= r2; r++) {
        const rowArr: Array<string | number | boolean | null> = [];
        for (let c = c1; c <= c2; c++) {
          rowArr.push(readCellScalar(sheet, r, c));
        }
        mat.push(rowArr);
      }
      return mat;
    };

    const flattenNums = (args: EvalArg[]): number[] => {
      const out: number[] = [];
      for (const a of args) {
        if (a.kind === 'scalar') {
          const n = toStrictNum(a.val);
          if (n !== null) out.push(n);
        } else {
          for (const row of a.matrix) {
            for (const v of row) {
              if (typeof v === 'number' && Number.isFinite(v)) out.push(v);
              else if (typeof v === 'string' && v.trim() !== '') {
                const n = Number(v);
                if (Number.isFinite(n)) out.push(n);
              }
            }
          }
        }
      }
      return out;
    };

    const flattenAll = (a: EvalArg): Array<string | number | boolean | null> => {
      if (a.kind === 'scalar') return [a.val];
      return a.matrix.flat();
    };

    const asScalar = (a: EvalArg): string | number | boolean | null => {
      if (a.kind === 'scalar') return a.val;
      return a.matrix[0]?.[0] ?? null;
    };

    const callFunction = (nameRaw: string, args: EvalArg[]): EvalArg => {
      const fn = nameRaw.toUpperCase();
      if (!SUPPORTED_SET.has(fn)) {
        throw new UnsupportedFormulaError(`Function ${fn}() requires desktop Excel evaluation.`);
      }

      switch (fn) {
        case 'SUM':
          return { kind: 'scalar', val: flattenNums(args).reduce((s, n) => s + n, 0) };
        case 'AVERAGE': {
          const nums = flattenNums(args);
          if (nums.length === 0) throw new Error('#DIV/0!');
          return { kind: 'scalar', val: nums.reduce((s, n) => s + n, 0) / nums.length };
        }
        case 'MIN': {
          const nums = flattenNums(args);
          return { kind: 'scalar', val: nums.length ? Math.min(...nums) : 0 };
        }
        case 'MAX': {
          const nums = flattenNums(args);
          return { kind: 'scalar', val: nums.length ? Math.max(...nums) : 0 };
        }
        case 'COUNT':
          return { kind: 'scalar', val: flattenNums(args).length };
        case 'COUNTA': {
          let cnt = 0;
          for (const a of args) {
            for (const v of flattenAll(a)) {
              if (v !== null && v !== undefined && String(v) !== '') cnt++;
            }
          }
          return { kind: 'scalar', val: cnt };
        }
        case 'COUNTIF': {
          if (args.length < 2) throw new Error('#VALUE!');
          const vals = flattenAll(args[0]);
          const crit = asScalar(args[1]);
          return { kind: 'scalar', val: vals.filter((v) => matchesCriteria(v, crit)).length };
        }
        case 'SUMIF': {
          if (args.length < 2) throw new Error('#VALUE!');
          const rangeVals = flattenAll(args[0]);
          const crit = asScalar(args[1]);
          const sumVals = args[2] ? flattenAll(args[2]) : rangeVals;
          let total = 0;
          for (let i = 0; i < rangeVals.length; i++) {
            if (matchesCriteria(rangeVals[i], crit)) {
              const n = toStrictNum(sumVals[i]);
              if (n !== null) total += n;
            }
          }
          return { kind: 'scalar', val: total };
        }
        case 'SUMIFS': {
          if (args.length < 3 || args.length % 2 === 0) throw new Error('#VALUE!');
          const sumVals = flattenAll(args[0]);
          let total = 0;
          for (let i = 0; i < sumVals.length; i++) {
            let pass = true;
            for (let p = 1; p < args.length; p += 2) {
              const critRange = flattenAll(args[p]);
              const critVal = asScalar(args[p + 1]);
              if (!matchesCriteria(critRange[i], critVal)) {
                pass = false;
                break;
              }
            }
            if (pass) {
              const n = toStrictNum(sumVals[i]);
              if (n !== null) total += n;
            }
          }
          return { kind: 'scalar', val: total };
        }
        case 'COUNTIFS': {
          if (args.length < 2 || args.length % 2 !== 0) throw new Error('#VALUE!');
          const firstRange = flattenAll(args[0]);
          let cnt = 0;
          for (let i = 0; i < firstRange.length; i++) {
            let pass = true;
            for (let p = 0; p < args.length; p += 2) {
              const critRange = flattenAll(args[p]);
              const critVal = asScalar(args[p + 1]);
              if (!matchesCriteria(critRange[i], critVal)) {
                pass = false;
                break;
              }
            }
            if (pass) cnt++;
          }
          return { kind: 'scalar', val: cnt };
        }
        case 'IF': {
          const cond = asScalar(args[0]);
          const isTrue = typeof cond === 'boolean' ? cond : toNum(cond) !== 0;
          return isTrue ? (args[1] ?? { kind: 'scalar', val: true }) : (args[2] ?? { kind: 'scalar', val: false });
        }
        case 'AND': {
          const allTrue = args.every((a) => flattenAll(a).every((v) => (typeof v === 'boolean' ? v : toNum(v) !== 0)));
          return { kind: 'scalar', val: allTrue };
        }
        case 'OR': {
          const anyTrue = args.some((a) => flattenAll(a).some((v) => (typeof v === 'boolean' ? v : toNum(v) !== 0)));
          return { kind: 'scalar', val: anyTrue };
        }
        case 'NOT': {
          const v = asScalar(args[0]);
          return { kind: 'scalar', val: !(typeof v === 'boolean' ? v : toNum(v) !== 0) };
        }
        case 'ROUND': {
          const num = toNum(asScalar(args[0]));
          const digits = args[1] ? Math.trunc(toNum(asScalar(args[1]))) : 0;
          const factor = Math.pow(10, digits);
          return { kind: 'scalar', val: Math.round((num + Number.EPSILON) * factor) / factor };
        }
        case 'ROUNDUP': {
          const num = toNum(asScalar(args[0]));
          const digits = args[1] ? Math.trunc(toNum(asScalar(args[1]))) : 0;
          const factor = Math.pow(10, digits);
          return { kind: 'scalar', val: (num >= 0 ? Math.ceil(num * factor) : Math.floor(num * factor)) / factor };
        }
        case 'ROUNDDOWN': {
          const num = toNum(asScalar(args[0]));
          const digits = args[1] ? Math.trunc(toNum(asScalar(args[1]))) : 0;
          const factor = Math.pow(10, digits);
          return { kind: 'scalar', val: Math.trunc(num * factor) / factor };
        }
        case 'ABS':
          return { kind: 'scalar', val: Math.abs(toNum(asScalar(args[0]))) };
        case 'SQRT': {
          const n = toNum(asScalar(args[0]));
          if (n < 0) throw new Error('#NUM!');
          return { kind: 'scalar', val: Math.sqrt(n) };
        }
        case 'POWER':
          return { kind: 'scalar', val: Math.pow(toNum(asScalar(args[0])), toNum(asScalar(args[1]))) };
        case 'MOD': {
          const a = toNum(asScalar(args[0]));
          const b = toNum(asScalar(args[1]));
          if (b === 0) throw new Error('#DIV/0!');
          return { kind: 'scalar', val: ((a % b) + b) % b };
        }
        case 'CONCATENATE':
        case 'CONCAT':
          return {
            kind: 'scalar',
            val: args.map((a) => flattenAll(a).map((v) => toStr(v)).join('')).join(''),
          };
        case 'TEXT': {
          const val = asScalar(args[0]);
          const fmt = toStr(asScalar(args[1]));
          const num = toStrictNum(val);
          if (num !== null) {
            const decMatch = fmt.match(/\.([0#]+)/);
            if (fmt.includes('%')) {
              const d = decMatch ? decMatch[1].length : 0;
              return { kind: 'scalar', val: `${(num * 100).toFixed(d)}%` };
            }
            if (decMatch) return { kind: 'scalar', val: num.toFixed(decMatch[1].length) };
            return { kind: 'scalar', val: String(Math.round(num)) };
          }
          return { kind: 'scalar', val: toStr(val) };
        }
        case 'LEFT': {
          const s = toStr(asScalar(args[0]));
          const n = args[1] ? Math.max(0, Math.trunc(toNum(asScalar(args[1])))) : 1;
          return { kind: 'scalar', val: s.slice(0, n) };
        }
        case 'RIGHT': {
          const s = toStr(asScalar(args[0]));
          const n = args[1] ? Math.max(0, Math.trunc(toNum(asScalar(args[1])))) : 1;
          return { kind: 'scalar', val: n === 0 ? '' : s.slice(-n) };
        }
        case 'MID': {
          const s = toStr(asScalar(args[0]));
          const start = Math.max(1, Math.trunc(toNum(asScalar(args[1]))));
          const len = Math.max(0, Math.trunc(toNum(asScalar(args[2]))));
          return { kind: 'scalar', val: s.substr(start - 1, len) };
        }
        case 'LEN':
          return { kind: 'scalar', val: toStr(asScalar(args[0])).length };
        case 'TRIM':
          return { kind: 'scalar', val: toStr(asScalar(args[0])).trim().replace(/\s+/g, ' ') };
        case 'UPPER':
          return { kind: 'scalar', val: toStr(asScalar(args[0])).toUpperCase() };
        case 'LOWER':
          return { kind: 'scalar', val: toStr(asScalar(args[0])).toLowerCase() };
        case 'INDEX': {
          const arr = args[0];
          const rIdx = Math.trunc(toNum(asScalar(args[1]))) - 1;
          const cIdx = args[2] ? Math.trunc(toNum(asScalar(args[2]))) - 1 : 0;
          if (arr.kind !== 'range') return { kind: 'scalar', val: asScalar(arr) };
          const v = arr.matrix[rIdx]?.[cIdx];
          if (v === undefined) throw new Error('#REF!');
          return { kind: 'scalar', val: v };
        }
        case 'MATCH': {
          const key = asScalar(args[0]);
          const arr = flattenAll(args[1]);
          const matchType = args[2] ? Math.trunc(toNum(asScalar(args[2]))) : 1;
          if (matchType === 0) {
            const idx = arr.findIndex((v) => matchesCriteria(v, key));
            if (idx < 0) throw new Error('#N/A');
            return { kind: 'scalar', val: idx + 1 };
          }
          // Sorted approximate match
          const keyNum = toStrictNum(key);
          let best = -1;
          for (let i = 0; i < arr.length; i++) {
            const curNum = toStrictNum(arr[i]);
            if (keyNum !== null && curNum !== null) {
              if (matchType > 0 && curNum <= keyNum) best = i;
              if (matchType < 0 && curNum >= keyNum) best = i;
            }
          }
          if (best < 0) throw new Error('#N/A');
          return { kind: 'scalar', val: best + 1 };
        }
        case 'VLOOKUP': {
          const key = asScalar(args[0]);
          const table = args[1];
          const colIdx = Math.trunc(toNum(asScalar(args[2]))) - 1;
          const approx = args[3] ? Boolean(asScalar(args[3])) : true;
          if (table.kind !== 'range' || colIdx < 0) throw new Error('#REF!');
          if (!approx) {
            const row = table.matrix.find((r) => matchesCriteria(r[0], key));
            if (!row) throw new Error('#N/A');
            return { kind: 'scalar', val: row[colIdx] ?? null };
          }
          const kNum = toStrictNum(key);
          let matchRow: Array<string | number | boolean | null> | null = null;
          for (const r of table.matrix) {
            const rNum = toStrictNum(r[0]);
            if (kNum !== null && rNum !== null && rNum <= kNum) matchRow = r;
          }
          if (!matchRow) throw new Error('#N/A');
          return { kind: 'scalar', val: matchRow[colIdx] ?? null };
        }
        case 'HLOOKUP': {
          const key = asScalar(args[0]);
          const table = args[1];
          const rowIdx = Math.trunc(toNum(asScalar(args[2]))) - 1;
          if (table.kind !== 'range' || rowIdx < 0 || !table.matrix[0]) throw new Error('#REF!');
          const colIdx = table.matrix[0].findIndex((v) => matchesCriteria(v, key));
          if (colIdx < 0) throw new Error('#N/A');
          return { kind: 'scalar', val: table.matrix[rowIdx]?.[colIdx] ?? null };
        }
        case 'TODAY':
          return { kind: 'scalar', val: new Date().toISOString().slice(0, 10) };
        case 'DATE': {
          const y = Math.trunc(toNum(asScalar(args[0])));
          const m = Math.trunc(toNum(asScalar(args[1]))) - 1;
          const d = Math.trunc(toNum(asScalar(args[2])));
          return { kind: 'scalar', val: new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10) };
        }
        case 'YEAR': {
          const d = new Date(toStr(asScalar(args[0])));
          if (Number.isNaN(d.getTime())) throw new Error('#VALUE!');
          return { kind: 'scalar', val: d.getUTCFullYear() };
        }
        case 'MONTH': {
          const d = new Date(toStr(asScalar(args[0])));
          if (Number.isNaN(d.getTime())) throw new Error('#VALUE!');
          return { kind: 'scalar', val: d.getUTCMonth() + 1 };
        }
        case 'DAY': {
          const d = new Date(toStr(asScalar(args[0])));
          if (Number.isNaN(d.getTime())) throw new Error('#VALUE!');
          return { kind: 'scalar', val: d.getUTCDate() };
        }
        default:
          throw new UnsupportedFormulaError(`Function ${fn}() requires desktop Excel evaluation.`);
      }
    };

    const parsePrimary = (): EvalArg => {
      const tok = peek();
      if (!tok) throw new Error('Unexpected end of formula');
      if (tok.type === 'number') {
        consume();
        return { kind: 'scalar', val: tok.val };
      }
      if (tok.type === 'string') {
        consume();
        return { kind: 'scalar', val: tok.val };
      }
      if (tok.type === 'bool') {
        consume();
        return { kind: 'scalar', val: tok.val };
      }
      if (tok.type === 'lparen') {
        consume();
        const inner = parseComparison();
        if (peek()?.type !== 'rparen') throw new Error('Missing closing )');
        consume();
        return inner;
      }
      if (tok.type === 'ident') {
        consume();
        // Function call
        if (peek()?.type === 'lparen') {
          consume();
          const fnName = tok.val.toUpperCase();
          // Special short-circuit IFERROR handling
          if (fnName === 'IFERROR') {
            try {
              const firstVal = parseComparison();
              if (peek()?.type === 'comma') consume();
              // Skip second arg tokens cleanly or evaluate
              let fallback: EvalArg = { kind: 'scalar', val: '' };
              if (peek() && peek().type !== 'rparen') {
                fallback = parseComparison();
              }
              if (peek()?.type !== 'rparen') throw new Error('Missing ) in IFERROR');
              consume();
              void fallback;
              return firstVal;
            } catch (err) {
              if (err instanceof UnsupportedFormulaError) throw err;
              // Advance past current commas until closing paren of IFERROR
              let depth = 1;
              let hitComma = false;
              while (pos < tokens.length && depth > 0) {
                const t = tokens[pos];
                if (t.type === 'lparen') depth++;
                else if (t.type === 'rparen') depth--;
                else if (t.type === 'comma' && depth === 1 && !hitComma) {
                  pos++;
                  hitComma = true;
                  const fb = parseComparison();
                  if (peek()?.type === 'rparen') consume();
                  return fb;
                }
                pos++;
              }
              return { kind: 'scalar', val: '' };
            }
          }

          const args: EvalArg[] = [];
          if (peek()?.type !== 'rparen') {
            args.push(parseComparison());
            while (peek()?.type === 'comma') {
              consume();
              args.push(parseComparison());
            }
          }
          if (peek()?.type !== 'rparen') throw new Error(`Missing closing ) for ${fnName}`);
          consume();
          return callFunction(fnName, args);
        }

        // Range like A1:B10 or Sheet2!A1:B10
        if (peek()?.type === 'colon') {
          consume();
          const right = peek();
          if (!right || right.type !== 'ident') throw new Error('Expected range endpoint after :');
          consume();
          const resolved = resolveSheetAndRange(tok.val);
          if (!resolved) throw new Error('#REF!');
          const mat = readMatrix(resolved.sheet, resolved.rangeStr, right.val);
          return { kind: 'range', matrix: mat };
        }

        // Single reference or named range
        const resolved = resolveSheetAndRange(tok.val);
        if (!resolved) throw new Error('#REF!');
        if (resolved.rangeStr.includes(':')) {
          return { kind: 'range', matrix: readMatrix(resolved.sheet, resolved.rangeStr) };
        }
        const ref = parseA1Ref(resolved.rangeStr);
        if (!ref) {
          throw new UnsupportedFormulaError(`Unresolved symbol "${tok.val}"`);
        }
        return { kind: 'scalar', val: readCellScalar(resolved.sheet, ref.row, ref.col) };
      }
      throw new Error('Unexpected token in formula');
    };

    const parseUnary = (): EvalArg => {
      const tok = peek();
      if (tok?.type === 'op' && (tok.val === '+' || tok.val === '-')) {
        consume();
        const right = asScalar(parseUnary());
        const n = toNum(right);
        return { kind: 'scalar', val: tok.val === '-' ? -n : n };
      }
      return parsePrimary();
    };

    const parsePow = (): EvalArg => {
      let left = parseUnary();
      while (peek()?.type === 'op' && (peek() as { val: string }).val === '^') {
        consume();
        const right = parseUnary();
        left = { kind: 'scalar', val: Math.pow(toNum(asScalar(left)), toNum(asScalar(right))) };
      }
      return left;
    };

    const parseMulDiv = (): EvalArg => {
      let left = parsePow();
      while (peek()?.type === 'op' && ['*', '/'].includes((peek() as { val: string }).val)) {
        const op = (consume() as { val: string }).val;
        const right = parsePow();
        const a = toNum(asScalar(left));
        const b = toNum(asScalar(right));
        if (op === '/' && b === 0) throw new Error('#DIV/0!');
        left = { kind: 'scalar', val: op === '*' ? a * b : a / b };
      }
      return left;
    };

    const parseAddSub = (): EvalArg => {
      let left = parseMulDiv();
      while (peek()?.type === 'op' && ['+', '-', '&'].includes((peek() as { val: string }).val)) {
        const op = (consume() as { val: string }).val;
        const right = parseMulDiv();
        if (op === '&') {
          left = { kind: 'scalar', val: `${toStr(asScalar(left))}${toStr(asScalar(right))}` };
        } else {
          const a = toNum(asScalar(left));
          const b = toNum(asScalar(right));
          left = { kind: 'scalar', val: op === '+' ? a + b : a - b };
        }
      }
      return left;
    };

    const parseComparison = (): EvalArg => {
      let left = parseAddSub();
      while (peek()?.type === 'op' && ['=', '<>', '!=', '<', '<=', '>', '>='].includes((peek() as { val: string }).val)) {
        const op = (consume() as { val: string }).val;
        const right = parseAddSub();
        const a = asScalar(left);
        const b = asScalar(right);
        const aNum = toStrictNum(a);
        const bNum = toStrictNum(b);
        let res = false;
        if (aNum !== null && bNum !== null) {
          if (op === '=') res = Math.abs(aNum - bNum) < 1e-12;
          else if (op === '<>' || op === '!=') res = Math.abs(aNum - bNum) >= 1e-12;
          else if (op === '<') res = aNum < bNum;
          else if (op === '<=') res = aNum <= bNum;
          else if (op === '>') res = aNum > bNum;
          else if (op === '>=') res = aNum >= bNum;
        } else {
          const sa = toStr(a).toLowerCase();
          const sb = toStr(b).toLowerCase();
          if (op === '=') res = sa === sb;
          else if (op === '<>' || op === '!=') res = sa !== sb;
          else if (op === '<') res = sa < sb;
          else if (op === '<=') res = sa <= sb;
          else if (op === '>') res = sa > sb;
          else if (op === '>=') res = sa >= sb;
        }
        left = { kind: 'scalar', val: res };
      }
      return left;
    };

    try {
      const result = parseComparison();
      const scalar = asScalar(result);
      if (typeof scalar === 'number' && !Number.isFinite(scalar)) {
        return { status: 'error', value: '#NUM!', message: 'Numeric overflow or NaN' };
      }
      return {
        status: 'verified',
        value: typeof scalar === 'number' ? Number(scalar.toFixed(10)) : scalar,
        message: 'Evaluated & verified locally',
      };
    } catch (err) {
      if (err instanceof UnsupportedFormulaError) {
        return {
          status: 'deferred',
          value: null,
          message: err.message,
        };
      }
      return {
        status: 'error',
        value: err instanceof Error ? err.message : '#ERROR!',
        message: err instanceof Error ? err.message : 'Formula evaluation error',
      };
    }
  },
};
